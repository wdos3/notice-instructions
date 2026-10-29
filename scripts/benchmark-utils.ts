import { createHash } from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import { disjointTokenCost } from '../shared/tokenCost.js';

const identifier = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const price = z.number().finite().nonnegative();
export const benchmarkPricingSchema = z.strictObject({
  input: price,
  cached_input: price,
  cache_write: price,
  output: price,
});
export const benchmarkConfigSchema = z
  .strictObject({
    output_directory: z.string().min(1).max(1024),
    retain_results: z.boolean().default(false),
    repetitions: z.number().int().min(1).max(10).default(2),
    concurrency: z.number().int().min(1).max(4).default(1),
    images: z
      .array(
        z.strictObject({ id: identifier, path: z.string().min(1).max(1024) }),
      )
      .min(1)
      .max(20),
    configurations: z
      .array(
        z.strictObject({
          id: identifier,
          model: z.enum(['gpt-5.6-luna', 'gpt-6-luna']),
          reasoning_effort: z.enum(['medium', 'low']),
          pricing: benchmarkPricingSchema,
        }),
      )
      .min(1)
      .max(4),
  })
  .superRefine((config, ctx) => {
    for (const key of ['images', 'configurations'] as const) {
      const ids = config[key].map((item) => item.id);
      if (new Set(ids).size !== ids.length)
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'Identifiers must be unique.',
        });
    }
    const combinations = config.configurations.map(
      (item) => `${item.model}:${item.reasoning_effort}`,
    );
    if (new Set(combinations).size !== combinations.length)
      ctx.addIssue({
        code: 'custom',
        path: ['configurations'],
        message: 'Model and effort combinations must be unique.',
      });
  });
export type BenchmarkConfig = z.infer<typeof benchmarkConfigSchema>;
export type BenchmarkPricing = z.infer<typeof benchmarkPricingSchema>;

export function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Benchmark data must remain in the ignored local evaluation directory. */
export function evaluationOutputPath(root: string, requested: string): string {
  const evaluationRoot = path.resolve(root, '.evaluation');
  const target = path.resolve(root, requested);
  const relative = path.relative(evaluationRoot, target);
  if (
    !relative ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new Error(
      'Output directory must be a child of the project .evaluation directory.',
    );
  }
  return target;
}

export interface ScheduledAttempt {
  id: string;
  order: number;
  image_id: string;
  configuration_id: string;
  repetition: number;
}

/** Rotate configurations to distribute order/cache effects rather than run one model first. */
export function createSchedule(config: BenchmarkConfig): ScheduledAttempt[] {
  const attempts: ScheduledAttempt[] = [];
  for (let repetition = 1; repetition <= config.repetitions; repetition++) {
    for (let imageIndex = 0; imageIndex < config.images.length; imageIndex++) {
      const image = config.images[imageIndex];
      const offset =
        (imageIndex + repetition - 1) % config.configurations.length;
      for (let index = 0; index < config.configurations.length; index++) {
        const configuration =
          config.configurations[
            (offset + index) % config.configurations.length
          ];
        attempts.push({
          id: `${image.id}--${configuration.id}--r${repetition}`,
          order: attempts.length + 1,
          image_id: image.id,
          configuration_id: configuration.id,
          repetition,
        });
      }
    }
  }
  return attempts;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function tokenCount(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}
export interface BenchmarkUsage {
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  cached_input_tokens: number | null;
  cache_write_tokens: number | null;
  reasoning_tokens: number | null;
  validation_issues: string[];
}

/** Missing categories stay unknown: absent cache-write reporting is not evidence of zero writes. */
export function readBenchmarkUsage(usage: unknown): BenchmarkUsage {
  const source = object(usage);
  const input = object(source.input_tokens_details);
  const output = object(source.output_tokens_details);
  const result: BenchmarkUsage = {
    input_tokens: tokenCount(source.input_tokens),
    output_tokens: tokenCount(source.output_tokens),
    total_tokens: tokenCount(source.total_tokens),
    cached_input_tokens: tokenCount(input.cached_tokens),
    cache_write_tokens: tokenCount(input.cache_write_tokens),
    reasoning_tokens: tokenCount(output.reasoning_tokens),
    validation_issues: [],
  };
  for (const [key, value] of Object.entries(result)) {
    if (value === null)
      result.validation_issues.push(`missing_or_invalid_${key}`);
  }
  if (
    result.input_tokens !== null &&
    result.cached_input_tokens !== null &&
    result.cache_write_tokens !== null &&
    result.cached_input_tokens + result.cache_write_tokens > result.input_tokens
  )
    result.validation_issues.push('cache_categories_exceed_input');
  if (
    result.output_tokens !== null &&
    result.reasoning_tokens !== null &&
    result.reasoning_tokens > result.output_tokens
  )
    result.validation_issues.push('reasoning_exceeds_output');
  if (
    result.input_tokens !== null &&
    result.output_tokens !== null &&
    result.total_tokens !== null &&
    result.input_tokens + result.output_tokens !== result.total_tokens
  )
    result.validation_issues.push('total_tokens_mismatch');
  return result;
}

export interface CostEstimate {
  estimated_cost_usd: number | null;
  uncached_input_tokens: number | null;
  unavailable_reason: string | null;
}
export function estimateBenchmarkCost(
  usage: BenchmarkUsage,
  pricing: BenchmarkPricing,
  returnedTier: string | null,
): CostEstimate {
  const unavailable = (reason: string): CostEstimate => ({
    estimated_cost_usd: null,
    uncached_input_tokens: null,
    unavailable_reason: reason,
  });
  if (returnedTier !== 'default')
    return unavailable('unconfirmed_standard_tier');
  if (usage.validation_issues.length)
    return unavailable('missing_or_inconsistent_reported_usage');
  const {
    input_tokens: input,
    output_tokens: output,
    cached_input_tokens: read,
    cache_write_tokens: write,
  } = usage;
  if (input === null || output === null || read === null || write === null)
    return unavailable('missing_reported_cost_categories');
  if (input > 272_000)
    return unavailable('long_context_pricing_not_configured');
  const uncached = input - read - write;
  const cost = disjointTokenCost(
    { input, output, cacheRead: read, cacheWrite: write },
    {
      input: pricing.input,
      output: pricing.output,
      cacheRead: pricing.cached_input,
      cacheWrite: pricing.cache_write,
    },
  );
  if (cost === null) return unavailable('configured_cost_not_finite_or_valid');
  return {
    estimated_cost_usd: cost,
    uncached_input_tokens: uncached,
    unavailable_reason: null,
  };
}

export interface SafeFailure {
  category: string;
  http_status: number | null;
  provider_code: string | null;
  stop_run: boolean;
}
const knownProviderCodes = new Set([
  'invalid_api_key',
  'insufficient_quota',
  'billing_hard_limit_reached',
  'quota_exceeded',
  'rate_limit_exceeded',
  'model_not_found',
  'insufficient_permissions',
]);
const knownCategories = new Set([
  'API_INVALID_KEY',
  'API_MODEL_ACCESS',
  'API_PERMISSION_DENIED',
  'API_AUTHENTICATION',
  'API_ACCESS_DENIED',
  'API_RATE_LIMIT',
  'API_TIMEOUT',
  'API_NETWORK',
  'API_SERVER_ERROR',
  'MODEL_CONFIGURATION',
  'MALFORMED_RESPONSE',
  'INCOMPLETE_RESPONSE',
  'MODEL_REFUSAL',
  'NO_DOCUMENT',
  'UNSUPPORTED_LANGUAGE',
  'LOW_QUALITY_IMAGE',
  'UNREADABLE_DOCUMENT',
  'INSTRUCTIONS_CONFIGURATION',
  'BENCHMARK_REQUEST_CHANGED',
]);

/** Never copy provider messages, request objects, URLs, keys, or document strings into diagnostics. */
export function safeFailure(
  error: unknown,
  providerError?: unknown,
): SafeFailure {
  const info = object(providerError ?? error);
  const details = object(info.error);
  const code = typeof info.code === 'string' ? info.code : details.code;
  const errorCode = object(error).code;
  const status = tokenCount(info.status);
  const providerCode =
    typeof code === 'string' && knownProviderCodes.has(code) ? code : null;
  return {
    category:
      typeof errorCode === 'string' && knownCategories.has(errorCode)
        ? errorCode
        : 'BENCHMARK_FAILURE',
    http_status:
      status !== null && status >= 100 && status <= 599 ? status : null,
    provider_code: providerCode,
    stop_run:
      status === 401 ||
      status === 403 ||
      [
        'invalid_api_key',
        'insufficient_quota',
        'billing_hard_limit_reached',
        'quota_exceeded',
      ].includes(providerCode ?? '') ||
      errorCode === 'BENCHMARK_REQUEST_CHANGED' ||
      errorCode === 'INSTRUCTIONS_CONFIGURATION',
  };
}

export function distribution(values: number[]) {
  if (!values.length)
    return {
      count: 0,
      min: null,
      median: null,
      p90: null,
      max: null,
      mean: null,
    };
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = (fraction: number) => {
    const location = (sorted.length - 1) * fraction;
    const lower = Math.floor(location);
    return (
      sorted[lower] +
      (sorted[Math.ceil(location)] - sorted[lower]) * (location - lower)
    );
  };
  return {
    count: values.length,
    min: sorted[0],
    median: quantile(0.5),
    p90: quantile(0.9),
    max: sorted.at(-1)!,
    mean: values.reduce((sum, value) => sum + value, 0) / values.length,
  };
}
