import { createHmac, randomUUID } from 'node:crypto';
import { AppError } from './errors.js';
import type { AppConfig } from './config.js';

export interface OperationsConfig {
  redisUrl?: string;
  redisToken?: string;
  requireShared: boolean;
  namespace: string;
  dailyCalls: number;
  budgetMicros: number | null;
  reservationMicros: number;
  telemetryEnabled: boolean;
}

export function loadOperationsConfig(
  env: NodeJS.ProcessEnv = process.env,
): OperationsConfig {
  const upstashUrl = env.UPSTASH_REDIS_REST_URL?.trim() || undefined;
  const upstashToken = env.UPSTASH_REDIS_REST_TOKEN?.trim() || undefined;
  // Vercel's Redis integration injects KV_REST_API_* for the linked environments.
  const [redisUrl, redisToken] =
    upstashUrl || upstashToken
      ? [upstashUrl, upstashToken]
      : [
          env.KV_REST_API_URL?.trim() || undefined,
          env.KV_REST_API_TOKEN?.trim() || undefined,
        ];
  if (Boolean(redisUrl) !== Boolean(redisToken))
    throw new Error('Configure both shared limit Redis variables.');
  if (
    redisUrl &&
    (new URL(redisUrl).protocol !== 'https:' ||
      new URL(redisUrl).username ||
      new URL(redisUrl).password)
  )
    throw new Error(
      'Shared limit Redis requires an HTTPS URL without embedded credentials.',
    );
  const flag = (value: string | undefined, name: string) => {
    if (!value || value === 'false') return false;
    if (value === 'true') return true;
    throw new Error(`${name} must be true or false.`);
  };
  const dailyCalls = Number(env.DAILY_ANALYSIS_CALL_LIMIT || 100);
  if (!Number.isSafeInteger(dailyCalls) || dailyCalls < 1)
    throw new Error('DAILY_ANALYSIS_CALL_LIMIT must be a positive integer.');
  const micros = (value: string | undefined, name: string): number | null => {
    if (!value?.trim()) return null;
    const result = Math.ceil(Number(value) * 1_000_000);
    if (!Number.isSafeInteger(result) || result < 1)
      throw new Error(`${name} must be a positive USD amount.`);
    return result;
  };
  const budgetMicros = micros(
    env.DAILY_ANALYSIS_BUDGET_USD,
    'DAILY_ANALYSIS_BUDGET_USD',
  );
  const reservationMicros = micros(
    env.ANALYSIS_BUDGET_RESERVATION_USD,
    'ANALYSIS_BUDGET_RESERVATION_USD',
  );
  if (budgetMicros !== null && reservationMicros === null)
    throw new Error(
      'A daily estimated budget requires ANALYSIS_BUDGET_RESERVATION_USD.',
    );
  const namespace = env.NOTICE_LIMIT_NAMESPACE || 'visnotice';
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(namespace))
    throw new Error('NOTICE_LIMIT_NAMESPACE must be a short identifier.');
  return {
    redisUrl,
    redisToken,
    requireShared: flag(env.SHARED_LIMITS_REQUIRED, 'SHARED_LIMITS_REQUIRED'),
    namespace,
    dailyCalls,
    budgetMicros,
    reservationMicros: reservationMicros ?? 0,
    telemetryEnabled: flag(
      env.OPERATIONS_TELEMETRY_ENABLED,
      'OPERATIONS_TELEMETRY_ENABLED',
    ),
  };
}

export interface AnalysisLease {
  finish(actualCostUsd: number | null): Promise<void>;
}
export interface AnalysisGuard {
  acquire(
    client: string,
    stage?: 'overview' | 'detail',
  ): Promise<AnalysisLease>;
}

function denied(code: number): never {
  const errors: Record<number, [string, string, number]> = {
    1: [
      'RATE_LIMIT',
      'You have analyzed several notices recently. Wait a moment before trying again.',
      429,
    ],
    2: [
      'SERVER_BUSY',
      'The server is analyzing other notices. Please try again shortly.',
      503,
    ],
    3: [
      'DAILY_LIMIT',
      'The analysis limit for today has been reached. You can still open saved notices.',
      429,
    ],
    4: [
      'DAILY_BUDGET',
      'The analysis budget for today has been reached. You can still open saved notices.',
      429,
    ],
  };
  const [name, message, status] = errors[code] || [
    'LIMIT_SERVICE_UNAVAILABLE',
    'The analysis limit service is unavailable. Please try again shortly.',
    503,
  ];
  throw new AppError(name, message, status);
}

function actualMicros(cost: number | null, reservation: number) {
  return cost !== null &&
    Number.isFinite(cost) &&
    cost >= 0 &&
    Number.isSafeInteger(Math.ceil(cost * 1_000_000))
    ? Math.ceil(cost * 1_000_000)
    : reservation;
}

// Keys share a hash tag. One atomic script checks capacity and reserves one
// provider call, not one upload; comparisons therefore count each model call.
const acquireScript = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
if tonumber(redis.call('GET', KEYS[2]) or '0') >= tonumber(ARGV[3]) then return 1 end
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[4]) then return 2 end
if tonumber(redis.call('GET', KEYS[3]) or '0') >= tonumber(ARGV[5]) then return 3 end
if tonumber(ARGV[6]) > 0 and tonumber(redis.call('GET', KEYS[4]) or '0') + tonumber(ARGV[7]) > tonumber(ARGV[6]) then return 4 end
redis.call('INCR', KEYS[2]); redis.call('PEXPIRE', KEYS[2], ARGV[8])
redis.call('INCR', KEYS[3]); redis.call('EXPIRE', KEYS[3], 172800)
redis.call('INCRBY', KEYS[4], ARGV[7]); redis.call('EXPIRE', KEYS[4], 172800)
redis.call('ZADD', KEYS[1], ARGV[9], ARGV[2]); redis.call('PEXPIRE', KEYS[1], ARGV[10])
return 0`;
const finishScript = `
if redis.call('SET', KEYS[3], '1', 'NX', 'EX', 172800) then
  redis.call('ZREM', KEYS[1], ARGV[1])
  redis.call('INCRBY', KEYS[2], tonumber(ARGV[2]) - tonumber(ARGV[3]))
  redis.call('EXPIRE', KEYS[2], 172800)
end
return 0`;

export function createAnalysisGuard(
  app: AppConfig,
  config: OperationsConfig,
  options: { fetch?: typeof fetch; now?: () => number } = {},
): AnalysisGuard {
  const now = options.now ?? Date.now;
  const send = options.fetch ?? fetch;
  const secret = config.redisToken ?? randomUUID();
  const prefix = `{${config.namespace}}`;
  const keyForClient = (client: string) =>
    createHmac('sha256', secret).update(client).digest('hex');
  const leases = new Set<string>();
  const windows = new Map<string, { count: number; ends: number }>();
  const days = new Map<string, { calls: number; micros: number }>();
  async function execute(
    script: string,
    keys: string[],
    args: Array<string | number>,
  ): Promise<number> {
    try {
      const response = await send(config.redisUrl!, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.redisToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(['EVAL', script, keys.length, ...keys, ...args]),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return denied(5);
      const data: unknown = await response.json();
      if (
        !data ||
        typeof data !== 'object' ||
        !('result' in data) ||
        typeof data.result !== 'number' ||
        !Number.isInteger(data.result)
      )
        return denied(5);
      return data.result;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        'LIMIT_SERVICE_UNAVAILABLE',
        'The analysis limit service is unavailable. Please try again shortly.',
        503,
      );
    }
  }
  return {
    acquire: async (client, stage = 'detail') => {
      if (config.requireShared && !config.redisUrl) return denied(5);
      const time = now();
      const day = new Date(time).toISOString().slice(0, 10);
      const bucket = Math.floor(time / app.rateLimitWindowMs);
      const clientKey = keyForClient(client);
      const rateKey = `${clientKey}:${stage}`;
      const rateLimit =
        stage === 'overview'
          ? app.overviewRateLimitRequests
          : app.rateLimitRequests;
      const lease = randomUUID();
      const concurrentKey = `${prefix}:active`;
      const budgetKey = `${prefix}:budget:${day}`;
      if (config.redisUrl) {
        const ttl = Math.max(app.timeoutMs, app.overview.timeoutMs) + 30_000;
        const outcome = await execute(
          acquireScript,
          [
            concurrentKey,
            `${prefix}:rate:${rateKey}:${bucket}`,
            `${prefix}:calls:${day}`,
            budgetKey,
          ],
          [
            time,
            lease,
            rateLimit,
            app.maxConcurrentAnalyses,
            config.dailyCalls,
            config.budgetMicros ?? 0,
            config.reservationMicros,
            app.rateLimitWindowMs * 2,
            time + ttl,
            ttl,
          ],
        );
        if (outcome !== 0) return denied(outcome);
        let finished = false;
        return {
          finish: async (cost) => {
            if (finished) return;
            finished = true;
            await execute(
              finishScript,
              [concurrentKey, budgetKey, `${prefix}:finished:${lease}`],
              [
                lease,
                actualMicros(cost, config.reservationMicros),
                config.reservationMicros,
              ],
            );
          },
        };
      }
      for (const [key, value] of windows)
        if (value.ends <= time) windows.delete(key);
      for (const key of days.keys()) if (key !== day) days.delete(key);
      const rate = windows.get(rateKey) ?? {
        count: 0,
        ends: (bucket + 1) * app.rateLimitWindowMs,
      };
      const ledger = days.get(day) ?? { calls: 0, micros: 0 };
      if (rate.count >= rateLimit) return denied(1);
      if (leases.size >= app.maxConcurrentAnalyses) return denied(2);
      if (ledger.calls >= config.dailyCalls) return denied(3);
      if (
        config.budgetMicros !== null &&
        ledger.micros + config.reservationMicros > config.budgetMicros
      )
        return denied(4);
      rate.count += 1;
      ledger.calls += 1;
      ledger.micros += config.reservationMicros;
      windows.set(rateKey, rate);
      days.set(day, ledger);
      leases.add(lease);
      let finished = false;
      return {
        finish: async (cost) => {
          if (finished) return;
          finished = true;
          leases.delete(lease);
          ledger.micros +=
            actualMicros(cost, config.reservationMicros) -
            config.reservationMicros;
        },
      };
    },
  };
}

export interface OperationEvent {
  request_id: string;
  code: string;
  status: number;
  duration_ms: number;
  cancelled: boolean;
}
export type TelemetrySink = (event: OperationEvent) => void;

export const writeOperationEvent: TelemetrySink = (event) => {
  // Construct a fixed envelope; never spread errors, request data, or model output.
  console.info(
    JSON.stringify({
      request_id: event.request_id,
      code: event.code,
      status: event.status,
      duration_ms: event.duration_ms,
      cancelled: event.cancelled,
    }),
  );
};
