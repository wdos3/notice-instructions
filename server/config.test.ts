import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';
import { calculateCost, readUsage } from './cost';

describe('server configuration', () => {
  it('sizes overview limits for a full photo batch and supports separate validated overrides', () => {
    const defaults = loadConfig({});
    expect(defaults.overviewRateLimitRequests).toBe(40);
    expect(defaults.rateLimitRequests).toBe(10);
    const custom = loadConfig({
      OVERVIEW_RATE_LIMIT_REQUESTS: '17',
      RATE_LIMIT_REQUESTS: '3',
    });
    expect(custom.overviewRateLimitRequests).toBe(17);
    expect(custom.rateLimitRequests).toBe(3);
    expect(() => loadConfig({ OVERVIEW_RATE_LIMIT_REQUESTS: '0' })).toThrow(
      'OVERVIEW_RATE_LIMIT_REQUESTS',
    );
    expect(() => loadConfig({ OVERVIEW_RATE_LIMIT_REQUESTS: '1.5' })).toThrow(
      'OVERVIEW_RATE_LIMIT_REQUESTS',
    );
  });
  it('inherits the configured model/effort for overviews and supports independent measured overrides', () => {
    const inherited = loadConfig({
      OPENAI_MODEL: 'model-a',
      OPENAI_REASONING_EFFORT: 'low',
    });
    expect(inherited.overview).toEqual({
      model: 'model-a',
      reasoningEffort: 'low',
      timeoutMs: 25000,
      maxOutputTokens: 1600,
    });
    expect(
      loadConfig({
        OPENAI_MODEL: 'model-a',
        OPENAI_REASONING_EFFORT: 'low',
        OPENAI_OVERVIEW_MODEL: 'other-model',
      }).overview.reasoningEffort,
    ).toBeUndefined();
    expect(
      loadConfig({
        OPENAI_MODEL: 'model-a',
        OPENAI_OVERVIEW_MODEL: 'model-b',
        OPENAI_OVERVIEW_REASONING_EFFORT: 'none',
        OPENAI_OVERVIEW_TIMEOUT_MS: '18000',
        OPENAI_OVERVIEW_MAX_OUTPUT_TOKENS: '1200',
      }).overview,
    ).toEqual({
      model: 'model-b',
      reasoningEffort: 'none',
      timeoutMs: 18000,
      maxOutputTokens: 1200,
    });
    expect(() => loadConfig({ OPENAI_OVERVIEW_TIMEOUT_MS: '0' })).toThrow();
    expect(() =>
      loadConfig({ OPENAI_OVERVIEW_REASONING_EFFORT: 'made-up' }),
    ).toThrow();
  });
  it('keeps live models and prices explicit and supports realistic phone resolutions', () => {
    const config = loadConfig({});
    expect(config.apiKey).toBeUndefined();
    expect(config.model).toBeUndefined();
    expect(config.reasoningEffort).toBeUndefined();
    expect(config.pricing).toEqual({});
    expect(config.debugEnabled).toBe(false);
    expect(config.comparisonEnabled).toBe(false);
    expect(config.maxImagePixels).toBeGreaterThanOrEqual(48_000_000);
    expect(config.maxImageBytes).toBe(25 * 1024 * 1024);
  });
  it('applies general pricing only to the main model and accepts per-model overrides', () => {
    const config = loadConfig({
      OPENAI_MODEL: 'model-a',
      MODEL_INPUT_PRICE_PER_MILLION: '2',
      MODEL_OUTPUT_PRICE_PER_MILLION: '8',
      MODEL_CACHED_INPUT_PRICE_PER_MILLION: '0.5',
      MODEL_PRICING_JSON: '{"model-b":{"input":1,"output":3}}',
      MODEL_COMPARISON_ENABLED: 'true',
      COMPARISON_MODELS: 'model-a,model-b,model-a',
      OPENAI_IMAGE_DETAIL: 'original',
    });
    expect(config.pricing).toEqual({
      'model-a': {
        input: 2,
        output: 8,
        cached_input: 0.5,
        service_tier: 'default',
      },
      'model-b': { input: 1, output: 3 },
    });
    expect(config.comparisonModels).toEqual(['model-a', 'model-b']);
    expect(config.imageDetail).toBe('original');
  });
  it.each(['', '   ', '\t\n'])(
    'leaves reasoning effort unconfigured for a blank value %j',
    (value) => {
      expect(
        loadConfig({ OPENAI_REASONING_EFFORT: value }).reasoningEffort,
      ).toBeUndefined();
    },
  );
  it.each(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'])(
    'accepts and trims the reasoning effort %s',
    (effort) => {
      expect(
        loadConfig({ OPENAI_REASONING_EFFORT: ` ${effort} ` }).reasoningEffort,
      ).toBe(effort);
    },
  );
  it.each([
    { MAX_IMAGE_BYTES: '-1' },
    { OPENAI_TIMEOUT_MS: 'NaN' },
    { DEBUG_PANEL_ENABLED: 'yes' },
    { MODEL_INPUT_PRICE_PER_MILLION: '-2' },
    { MODEL_PRICING_JSON: '{' },
    { MODEL_PRICING_JSON: '{"model-a":{"input":-1,"output":2}}' },
    { MODEL_COMPARISON_ENABLED: 'true', COMPARISON_MODELS: 'model-a' },
    { COMPARISON_MODELS: 'a,b,c,d' },
    { OPENAI_IMAGE_DETAIL: 'unsupported' },
    { OPENAI_REASONING_EFFORT: 'fast' },
    { OPENAI_REASONING_EFFORT: 'gpt-6-luna-low' },
    { OPENAI_REASONING_EFFORT: 'LOW' },
    { SUPPORTED_DOCUMENT_LANGUAGES: ',,' },
  ])('rejects invalid configuration %j', (env) => {
    expect(() => loadConfig(env)).toThrow();
  });
});

describe('API-reported usage and configured cost', () => {
  const completeUsage = {
    input_tokens: 1000,
    output_tokens: 250,
    total_tokens: 1250,
    input_tokens_details: { cached_tokens: 100, cache_write_tokens: 200 },
    output_tokens_details: { reasoning_tokens: 50 },
  };
  it('accounts for disjoint ordinary input, cache reads, cache writes, and output', () => {
    const usage = readUsage(completeUsage);
    expect(
      calculateCost(
        usage,
        { input: 2, output: 8, cached_input: 0.5, cache_write: 2.5 },
        'default',
      ),
    ).toBeCloseTo(0.00395);
    expect(usage.reasoningTokens).toBe(50);
    // Reasoning belongs to the reported output count, never a second charge.
    expect(
      calculateCost(
        { ...usage, reasoningTokens: 0 },
        { input: 2, output: 8, cached_input: 0.5, cache_write: 2.5 },
        'default',
      ),
    ).toBeCloseTo(0.00395);
  });
  it('keeps missing categories and missing prices unavailable rather than treating writes as ordinary input', () => {
    expect(
      calculateCost(
        readUsage({
          ...completeUsage,
          input_tokens_details: { cached_tokens: 100 },
        }),
        { input: 2, output: 8, cached_input: 0.5 },
        'default',
      ),
    ).toBeNull();
    expect(
      calculateCost(
        readUsage(completeUsage),
        { input: 2, output: 8, cached_input: 0.5 },
        'default',
      ),
    ).toBeNull();
    expect(
      calculateCost(readUsage(completeUsage), undefined, 'default'),
    ).toBeNull();
    expect(
      calculateCost(readUsage(undefined), { input: 2, output: 8 }, 'default'),
    ).toBeNull();
  });
  it('requires the actual returned tier to match configured price scope', () => {
    const usage = readUsage(completeUsage);
    const pricing = {
      input: 2,
      output: 8,
      cached_input: 0.5,
      cache_write: 2.5,
    };
    expect(calculateCost(usage, pricing, 'fast')).toBeNull();
    expect(calculateCost(usage, pricing)).toBeNull();
    expect(
      calculateCost(usage, { ...pricing, service_tier: 'fast' }, 'fast'),
    ).toBeCloseTo(0.00395);
  });
  it.each([
    {
      ...completeUsage,
      input_tokens_details: { cached_tokens: 900, cache_write_tokens: 200 },
    },
    { ...completeUsage, output_tokens_details: { reasoning_tokens: 251 } },
    { ...completeUsage, total_tokens: 999 },
  ])('rejects inconsistent reported usage %j', (usage) => {
    expect(readUsage(usage).valid).toBe(false);
    expect(
      calculateCost(
        readUsage(usage),
        { input: 0, output: 0, cached_input: 0, cache_write: 0 },
        'default',
      ),
    ).toBeNull();
  });
  it('permits zero prices and zero reported usage without inventing absent counters', () => {
    const usage = readUsage({
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
      output_tokens_details: { reasoning_tokens: 0 },
    });
    expect(calculateCost(usage, { input: 0, output: 0 }, 'default')).toBe(0);
    expect(readUsage(undefined)).toMatchObject({
      inputTokens: null,
      outputTokens: null,
      cachedInputTokens: null,
      cacheWriteTokens: null,
      reasoningTokens: null,
      totalTokens: null,
    });
  });
  it('rejects negative, fractional, or string usage counters', () => {
    expect(
      readUsage({
        input_tokens: '100',
        output_tokens: 1.2,
        input_tokens_details: { cached_tokens: -1, cache_write_tokens: -1 },
      }),
    ).toMatchObject({
      inputTokens: null,
      outputTokens: null,
      cachedInputTokens: null,
      cacheWriteTokens: null,
    });
  });
  it('reads optional request tier and cache-write pricing configuration', () => {
    const config = loadConfig({
      OPENAI_MODEL: 'test-model',
      OPENAI_SERVICE_TIER: ' default ',
      MODEL_PRICE_SERVICE_TIER: 'default',
      MODEL_INPUT_PRICE_PER_MILLION: '2',
      MODEL_OUTPUT_PRICE_PER_MILLION: '8',
      MODEL_CACHE_WRITE_PRICE_PER_MILLION: '2.5',
    });
    expect(config.serviceTier).toBe('default');
    expect(config.pricing['test-model']).toMatchObject({
      cache_write: 2.5,
      service_tier: 'default',
    });
    expect(() => loadConfig({ OPENAI_SERVICE_TIER: 'invented' })).toThrow();
    expect(() =>
      loadConfig({ MODEL_CACHE_WRITE_PRICE_PER_MILLION: '-1' }),
    ).toThrow();
  });
});
