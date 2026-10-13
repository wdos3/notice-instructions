import { describe, expect, it } from 'vitest';
import path from 'node:path';
import example from './luna-benchmark.example.json';
import {
  benchmarkConfigSchema,
  createSchedule,
  distribution,
  estimateBenchmarkCost,
  evaluationOutputPath,
  readBenchmarkUsage,
  safeFailure,
  sha256,
  stableJson,
} from './benchmark-utils';
import { summarizeAttempts } from './benchmark-luna';

const prices = {
  input: 0.2,
  cached_input: 0.02,
  cache_write: 0.25,
  output: 1.2,
};
const rawUsage = {
  input_tokens: 1000,
  output_tokens: 200,
  total_tokens: 1200,
  input_tokens_details: { cached_tokens: 100, cache_write_tokens: 400 },
  output_tokens_details: { reasoning_tokens: 50 },
};

describe('local Luna benchmark configuration and schedule', () => {
  it('schedules all 40 distinct attempts and rotates models/efforts across sources and repetitions', () => {
    const config = benchmarkConfigSchema.parse(example);
    const attempts = createSchedule(config);
    expect(attempts).toHaveLength(40);
    expect(new Set(attempts.map((attempt) => attempt.id)).size).toBe(40);
    expect(
      attempts.slice(0, 4).map((attempt) => attempt.configuration_id),
    ).toEqual(['56-medium', '6-medium', '56-low', '6-low']);
    expect(
      attempts.slice(4, 8).map((attempt) => attempt.configuration_id),
    ).toEqual(['6-medium', '56-low', '6-low', '56-medium']);
    expect(
      attempts.slice(20, 24).map((attempt) => attempt.configuration_id),
    ).toEqual(['6-medium', '56-low', '6-low', '56-medium']);
    for (const configuration of config.configurations)
      expect(
        attempts.filter(
          (attempt) => attempt.configuration_id === configuration.id,
        ),
      ).toHaveLength(10);
  });

  it('rejects unknown models/options, duplicated IDs/combinations, excessive concurrency, and unsafe identifiers', () => {
    const invalid = [
      { ...example, api_key: 'never accepted' },
      { ...example, concurrency: 10 },
      { ...example, images: [example.images[0], example.images[0]] },
      {
        ...example,
        configurations: [{ ...example.configurations[0], id: '../escape' }],
      },
      {
        ...example,
        configurations: [
          { ...example.configurations[0], model: 'unapproved-model' },
        ],
      },
      {
        ...example,
        configurations: [
          example.configurations[0],
          { ...example.configurations[0], id: 'duplicate-combination' },
        ],
      },
    ];
    for (const input of invalid)
      expect(benchmarkConfigSchema.safeParse(input).success).toBe(false);
  });

  it('permits only a child output directory within .evaluation', () => {
    const root = path.resolve('benchmark-project');
    expect(evaluationOutputPath(root, '.evaluation/run-a')).toBe(
      path.join(root, '.evaluation', 'run-a'),
    );
    for (const input of [
      '.evaluation',
      '.evaluation/../public',
      '../other',
      '.evaluation/../../secret',
    ])
      expect(() => evaluationOutputPath(root, input)).toThrow();
  });

  it('produces stable hashes independent of object insertion order', () => {
    expect(sha256(stableJson({ b: 2, a: { z: 3, q: 'ko' } }))).toBe(
      sha256(stableJson({ a: { q: 'ko', z: 3 }, b: 2 })),
    );
    expect(sha256(Buffer.from('photo'))).not.toBe(
      sha256(Buffer.from('changed photo')),
    );
  });
});

describe('reported tokens and conservative Standard pricing', () => {
  it('charges disjoint uncached/read/write categories and bills reasoning within output once', () => {
    const usage = readBenchmarkUsage(rawUsage);
    expect(usage.validation_issues).toEqual([]);
    expect(estimateBenchmarkCost(usage, prices, 'default')).toEqual({
      estimated_cost_usd:
        (500 * 0.2 + 100 * 0.02 + 400 * 0.25 + 200 * 1.2) / 1_000_000,
      uncached_input_tokens: 500,
      unavailable_reason: null,
    });
  });

  it('distinguishes explicit zero writes from missing writes', () => {
    const zero = readBenchmarkUsage({
      ...rawUsage,
      input_tokens_details: { cached_tokens: 100, cache_write_tokens: 0 },
    });
    expect(
      estimateBenchmarkCost(zero, prices, 'default').uncached_input_tokens,
    ).toBe(900);
    const missing = readBenchmarkUsage({
      ...rawUsage,
      input_tokens_details: { cached_tokens: 100 },
    });
    expect(missing.cache_write_tokens).toBeNull();
    expect(
      estimateBenchmarkCost(missing, prices, 'default').estimated_cost_usd,
    ).toBeNull();
  });

  it('rejects overlapping caches, impossible reasoning, inconsistent totals, and malformed counts', () => {
    const invalid = [
      {
        ...rawUsage,
        input_tokens_details: { cached_tokens: 900, cache_write_tokens: 200 },
      },
      { ...rawUsage, output_tokens_details: { reasoning_tokens: 201 } },
      { ...rawUsage, total_tokens: 999 },
      { ...rawUsage, output_tokens: -1 },
      { ...rawUsage, input_tokens: '1000' },
      null,
    ];
    for (const input of invalid)
      expect(
        estimateBenchmarkCost(readBenchmarkUsage(input), prices, 'default')
          .estimated_cost_usd,
      ).toBeNull();
  });

  it('does not apply Standard prices to unreported or different tiers', () => {
    for (const tier of [null, 'auto', 'priority', 'flex', 'fast'])
      expect(
        estimateBenchmarkCost(readBenchmarkUsage(rawUsage), prices, tier)
          .estimated_cost_usd,
      ).toBeNull();
  });
});

describe('safe failure and honest aggregation', () => {
  it('stops authentication/quota errors and never retains provider text', () => {
    const error = {
      status: 429,
      code: 'insufficient_quota',
      message: 'private-key-and-image-content',
      request: { image: 'private' },
    };
    const diagnostic = safeFailure({ code: 'API_RATE_LIMIT' }, error);
    expect(diagnostic).toEqual({
      category: 'API_RATE_LIMIT',
      http_status: 429,
      provider_code: 'insufficient_quota',
      stop_run: true,
    });
    expect(JSON.stringify(diagnostic)).not.toContain('private');
    expect(safeFailure({ status: 401, message: 'secret' }).stop_run).toBe(true);
    expect(safeFailure({ status: 403 }).stop_run).toBe(true);
    expect(
      safeFailure({ status: 429, code: 'rate_limit_exceeded' }).stop_run,
    ).toBe(false);
  });

  it('keeps failed attempts in totals and labels unknown cost without assuming it was free', () => {
    const config = benchmarkConfigSchema.parse(example);
    const attempt = createSchedule(config)[0];
    const summary = summarizeAttempts(
      [
        { event: 'started', attempt, at: 'test' },
        {
          event: 'finished',
          attempt,
          at: 'test',
          outcome: 'success',
          eligible_for_comparison: true,
          analyzer_duration_ms: 100,
          provider_duration_ms: 90,
          wall_duration_ms: 110,
          cost: { estimated_cost_usd: 0.01 },
        },
        {
          event: 'finished',
          attempt: { ...attempt, id: 'second' },
          at: 'test',
          outcome: 'failed',
          wall_duration_ms: 900,
          cost: { estimated_cost_usd: null },
        },
      ],
      config,
    );
    expect(summary.success).toBe(1);
    expect(summary.failed).toBe(1);
    expect(summary.configurations[0].finished).toBe(2);
    expect(summary.configurations[0].cost_unknown_attempts).toBe(1);
    expect(summary.configurations[0].successful_provider_ms.mean).toBe(90);
    expect(summary.configurations[0].all_finished_wall_ms.mean).toBe(505);
  });

  it('reports interpolated distributions and missing samples as unavailable', () => {
    expect(distribution([]).median).toBeNull();
    expect(distribution([30, 10, 20]).median).toBe(20);
    expect(distribution([30, 10, 20]).p90).toBe(28);
  });
});
