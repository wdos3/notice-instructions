import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';
import { calculateCost, readUsage } from './cost';

describe('server configuration', () => {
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
      'model-a': { input: 2, output: 8, cached_input: 0.5 },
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
  it('accounts for cached and uncached input separately', () => {
    const usage = readUsage({
      input_tokens: 1000,
      output_tokens: 250,
      input_tokens_details: { cached_tokens: 100 },
    });
    expect(
      calculateCost(usage, { input: 2, output: 8, cached_input: 0.5 }),
    ).toBeCloseTo(0.00385);
  });
  it('preserves unavailable cost when prices, actual usage, or cache prices are missing', () => {
    const usage = {
      inputTokens: 1000,
      outputTokens: 250,
      cachedInputTokens: 100,
    };
    expect(calculateCost(usage, undefined)).toBeNull();
    expect(calculateCost(usage, { input: 2, output: 8 })).toBeNull();
    expect(
      calculateCost(
        { ...usage, cachedInputTokens: null },
        { input: 2, output: 8 },
      ),
    ).toBeNull();
    expect(
      calculateCost(
        { ...usage, outputTokens: null },
        { input: 2, output: 8, cached_input: 0.5 },
      ),
    ).toBeNull();
  });
  it('permits zero-priced or zero-use models without inventing usage', () => {
    expect(
      calculateCost(
        { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0 },
        { input: 0, output: 0 },
      ),
    ).toBe(0);
    expect(readUsage(undefined)).toEqual({
      inputTokens: null,
      outputTokens: null,
      cachedInputTokens: null,
    });
  });
  it('rejects impossible or malformed usage counters', () => {
    expect(
      readUsage({
        input_tokens: 5,
        output_tokens: -1,
        input_tokens_details: { cached_tokens: 10 },
      }),
    ).toEqual({ inputTokens: 5, outputTokens: null, cachedInputTokens: null });
    expect(readUsage({ input_tokens: '100', output_tokens: 1.2 })).toEqual({
      inputTokens: null,
      outputTokens: null,
      cachedInputTokens: null,
    });
  });
});
