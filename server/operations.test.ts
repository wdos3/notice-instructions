import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from './config';
import { createAnalysisGuard, loadOperationsConfig } from './operations';
import { MAX_PHOTOS, MAX_POSTERS_PER_PHOTO } from '../shared/posters';

const app = loadConfig({
  RATE_LIMIT_REQUESTS: '100',
  MAX_CONCURRENT_ANALYSES: '2',
});

describe('provider-call limits', () => {
  it('allows one supported overview batch, enforces both stage limits and resets the minute window', async () => {
    const config = loadConfig({});
    let time = Date.parse('2026-11-19T00:00:00Z');
    const guard = createAnalysisGuard(config, loadOperationsConfig({}), {
      now: () => time,
    });
    const batchCalls = MAX_PHOTOS * (MAX_POSTERS_PER_PHOTO + 1);
    for (let index = 0; index < batchCalls; index++)
      await (await guard.acquire('client', 'overview')).finish(0);
    for (
      let index = batchCalls;
      index < config.overviewRateLimitRequests;
      index++
    )
      await (await guard.acquire('client', 'overview')).finish(0);
    await expect(guard.acquire('client', 'overview')).rejects.toMatchObject({
      code: 'RATE_LIMIT',
    });
    for (let index = 0; index < config.rateLimitRequests; index++)
      await (await guard.acquire('client', 'detail')).finish(0);
    await expect(guard.acquire('client', 'detail')).rejects.toMatchObject({
      code: 'RATE_LIMIT',
    });
    time += config.rateLimitWindowMs;
    await (await guard.acquire('client', 'overview')).finish(0);
    await (await guard.acquire('client', 'detail')).finish(0);
  });
  it('shares Redis concurrency and budget across separate stage rate limits', async () => {
    const send = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(JSON.stringify({ result: 0 }), {
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    const guard = createAnalysisGuard(
      app,
      loadOperationsConfig({
        UPSTASH_REDIS_REST_URL: 'https://limits.example',
        UPSTASH_REDIS_REST_TOKEN: 'test-token',
      }),
      { fetch: send },
    );
    await guard.acquire('client', 'overview');
    await guard.acquire('client', 'detail');
    const commands = send.mock.calls.map(
      (call) => JSON.parse(call[1]!.body as string) as unknown[],
    );
    expect(commands[0][3]).toBe(commands[1][3]);
    expect(commands[0][4]).not.toBe(commands[1][4]);
    expect(commands[0][5]).toBe(commands[1][5]);
    expect(commands[0][8]).toBe(app.overviewRateLimitRequests);
    expect(commands[1][8]).toBe(app.rateLimitRequests);
  });
  it('admits more than 100 analyses in one day even with the retired cap configured', async () => {
    const guard = createAnalysisGuard(
      app,
      loadOperationsConfig({ DAILY_ANALYSIS_CALL_LIMIT: '100' }),
      { now: () => Date.parse('2026-11-19T12:00:00Z') },
    );
    for (let index = 0; index < 100; index++)
      await (await guard.acquire('client', 'detail')).finish(0);
    await (await guard.acquire('other-client', 'overview')).finish(0);
  });
  it('limits concurrent analyses across clients and both stages', async () => {
    const guard = createAnalysisGuard(app, loadOperationsConfig({}));
    const a = await guard.acquire('client', 'overview');
    const b = await guard.acquire('client', 'detail');
    await expect(guard.acquire('another-client')).rejects.toMatchObject({
      code: 'SERVER_BUSY',
    });
    await a.finish(0);
    await (await guard.acquire('another-client')).finish(0);
    await b.finish(0);
  });
  it('settles known cost once and opens a new budget at UTC midnight', async () => {
    let time = Date.parse('2026-10-13T23:59:00Z');
    const guard = createAnalysisGuard(
      app,
      loadOperationsConfig({
        DAILY_ANALYSIS_BUDGET_USD: '0.1',
        ANALYSIS_BUDGET_RESERVATION_USD: '0.1',
      }),
      { now: () => time },
    );
    const lease = await guard.acquire('client');
    await lease.finish(0.01);
    await lease.finish(0);
    await expect(guard.acquire('client')).rejects.toMatchObject({
      code: 'DAILY_BUDGET',
    });
    time += 120_000;
    await (await guard.acquire('client')).finish(0);
  });
  it('never refunds an unknown bill as zero', async () => {
    const guard = createAnalysisGuard(
      app,
      loadOperationsConfig({
        DAILY_ANALYSIS_BUDGET_USD: '0.1',
        ANALYSIS_BUDGET_RESERVATION_USD: '0.06',
      }),
    );
    await (await guard.acquire('client')).finish(null);
    await expect(guard.acquire('client')).rejects.toMatchObject({
      code: 'DAILY_BUDGET',
    });
  });
  it('fails closed when shared storage is required but not configured', async () => {
    const guard = createAnalysisGuard(
      app,
      loadOperationsConfig({ SHARED_LIMITS_REQUIRED: 'true' }),
    );
    await expect(guard.acquire('client')).rejects.toMatchObject({
      code: 'LIMIT_SERVICE_UNAVAILABLE',
    });
  });
  it.each([
    { UPSTASH_REDIS_REST_URL: 'https://limits.example' },
    { KV_REST_API_URL: 'https://limits.example' },
    {
      UPSTASH_REDIS_REST_URL: 'https://limits.example',
      KV_REST_API_TOKEN: 'integration-token',
    },
    { DAILY_ANALYSIS_BUDGET_USD: '1' },
    { OPERATIONS_TELEMETRY_ENABLED: 'yes' },
    {
      UPSTASH_REDIS_REST_URL: 'http://limits.example',
      UPSTASH_REDIS_REST_TOKEN: 'secret',
    },
  ])('rejects incomplete or unsafe configuration', (env) =>
    expect(() => loadOperationsConfig(env)).toThrow(),
  );
  it('uses the Vercel integration pair while respecting explicit Upstash settings', () => {
    const integration = {
      KV_REST_API_URL: 'https://integration.example',
      KV_REST_API_TOKEN: 'integration-token',
    };
    expect(loadOperationsConfig(integration)).toMatchObject({
      redisUrl: integration.KV_REST_API_URL,
      redisToken: integration.KV_REST_API_TOKEN,
    });
    expect(
      loadOperationsConfig({
        ...integration,
        UPSTASH_REDIS_REST_URL: 'https://explicit.example',
        UPSTASH_REDIS_REST_TOKEN: 'explicit-token',
      }),
    ).toMatchObject({
      redisUrl: 'https://explicit.example',
      redisToken: 'explicit-token',
    });
  });
  it('uses atomic shared reservations, hashed client keys, and bounded settlement', async () => {
    const send = vi.fn<typeof fetch>().mockImplementation(
      async () =>
        new Response(JSON.stringify({ result: 0 }), {
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    const guard = createAnalysisGuard(
      app,
      loadOperationsConfig({
        UPSTASH_REDIS_REST_URL: 'https://limits.example',
        UPSTASH_REDIS_REST_TOKEN: 'server-only-token',
        DAILY_ANALYSIS_BUDGET_USD: '1',
        ANALYSIS_BUDGET_RESERVATION_USD: '0.05',
      }),
      { fetch: send },
    );
    const lease = await guard.acquire('private-client-ip');
    const command = JSON.parse(
      send.mock.calls[0][1]!.body as string,
    ) as unknown[];
    expect(command[0]).toBe('EVAL');
    expect(command[2]).toBe(3);
    expect(command[1]).toContain('ZCARD');
    expect(JSON.stringify(command)).not.toContain('private-client-ip');
    expect(JSON.stringify(command)).not.toContain('server-only-token');
    await lease.finish(0.02);
    await lease.finish(0.03);
    expect(send).toHaveBeenCalledTimes(2);
    const settled = JSON.parse(
      send.mock.calls[1][1]!.body as string,
    ) as unknown[];
    expect(settled.slice(-2)).toEqual([20_000, 50_000]);
  });
  it('does not fall back to memory after a configured shared store fails', async () => {
    const guard = createAnalysisGuard(
      app,
      loadOperationsConfig({
        UPSTASH_REDIS_REST_URL: 'https://limits.example',
        UPSTASH_REDIS_REST_TOKEN: 'secret',
      }),
      {
        fetch: vi
          .fn()
          .mockRejectedValue(new Error('private token/request information')),
      },
    );
    await expect(guard.acquire('client')).rejects.toMatchObject({
      code: 'LIMIT_SERVICE_UNAVAILABLE',
    });
  });
});
