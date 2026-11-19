import { z } from 'zod';

export const pricingSchema = z.strictObject({
  input: z.number().finite().nonnegative(),
  output: z.number().finite().nonnegative(),
  cached_input: z.number().finite().nonnegative().optional(),
  cache_write: z.number().finite().nonnegative().optional(),
  service_tier: z.string().min(1).optional(),
});
export type ModelPricing = z.infer<typeof pricingSchema>;

const reasoningEffortSchema = z.enum([
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
]);
export type ReasoningEffort = z.infer<typeof reasoningEffortSchema>;

export interface AppConfig {
  apiKey: string | undefined;
  model: string | undefined;
  reasoningEffort: ReasoningEffort | undefined;
  overview: {
    model: string | undefined;
    reasoningEffort: ReasoningEffort | undefined;
    timeoutMs: number;
    maxOutputTokens: number;
  };
  serviceTier: 'auto' | 'default' | 'fast' | 'flex' | 'priority' | undefined;
  debugEnabled: boolean;
  comparisonEnabled: boolean;
  comparisonModels: string[];
  supportedLanguages: string[];
  imageDetail: 'auto' | 'low' | 'high' | 'original';
  maxImageBytes: number;
  maxImagePixels: number;
  timeoutMs: number;
  maxOutputTokens: number;
  rateLimitWindowMs: number;
  rateLimitRequests: number;
  overviewRateLimitRequests: number;
  maxConcurrentAnalyses: number;
  pricing: Record<string, ModelPricing>;
}

function positiveInteger(
  value: string | undefined,
  fallback: number,
  name: string,
): number {
  if (value === undefined || value.trim() === '') return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number <= 0)
    throw new Error(`${name} must be a positive integer.`);
  return number;
}

function enabled(value: string | undefined, name: string): boolean {
  if (value === undefined || value === '' || value === 'false') return false;
  if (value === 'true') return true;
  throw new Error(`${name} must be true or false.`);
}

function optionalRate(
  value: string | undefined,
  name: string,
): number | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate < 0)
    throw new Error(`${name} must be a nonnegative number.`);
  return rate;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const model = env.OPENAI_MODEL?.trim() || undefined;
  const effort = env.OPENAI_REASONING_EFFORT?.trim();
  const reasoningEffort = effort
    ? reasoningEffortSchema.parse(effort)
    : undefined;
  const overviewModel = env.OPENAI_OVERVIEW_MODEL?.trim() || model;
  const tier = env.OPENAI_SERVICE_TIER?.trim();
  const serviceTier = tier
    ? z.enum(['auto', 'default', 'fast', 'flex', 'priority']).parse(tier)
    : undefined;
  const imageDetail = z
    .enum(['auto', 'low', 'high', 'original'])
    .parse(env.OPENAI_IMAGE_DETAIL || 'auto');
  const comparisonModels = [
    ...new Set(
      (env.COMPARISON_MODELS || '')
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ];
  if (comparisonModels.length > 3)
    throw new Error('COMPARISON_MODELS may contain at most three models.');
  const comparisonEnabled = enabled(
    env.MODEL_COMPARISON_ENABLED,
    'MODEL_COMPARISON_ENABLED',
  );
  if (comparisonEnabled && comparisonModels.length < 2)
    throw new Error('Comparison requires two or three COMPARISON_MODELS.');
  const pricing: Record<string, ModelPricing> = {};
  const input = optionalRate(
    env.MODEL_INPUT_PRICE_PER_MILLION,
    'MODEL_INPUT_PRICE_PER_MILLION',
  );
  const output = optionalRate(
    env.MODEL_OUTPUT_PRICE_PER_MILLION,
    'MODEL_OUTPUT_PRICE_PER_MILLION',
  );
  const cachedInput = optionalRate(
    env.MODEL_CACHED_INPUT_PRICE_PER_MILLION,
    'MODEL_CACHED_INPUT_PRICE_PER_MILLION',
  );
  const cacheWrite = optionalRate(
    env.MODEL_CACHE_WRITE_PRICE_PER_MILLION,
    'MODEL_CACHE_WRITE_PRICE_PER_MILLION',
  );
  const priceTier = env.MODEL_PRICE_SERVICE_TIER?.trim() || 'default';
  if (model && input !== undefined && output !== undefined) {
    pricing[model] = {
      input,
      output,
      ...(cachedInput === undefined ? {} : { cached_input: cachedInput }),
      ...(cacheWrite === undefined ? {} : { cache_write: cacheWrite }),
      service_tier: priceTier,
    };
  }
  if (env.MODEL_PRICING_JSON?.trim()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(env.MODEL_PRICING_JSON);
    } catch {
      throw new Error('MODEL_PRICING_JSON must be valid JSON.');
    }
    Object.assign(
      pricing,
      z.record(z.string().min(1), pricingSchema).parse(parsed),
    );
  }
  const supportedLanguages = [
    ...new Set(
      (env.SUPPORTED_DOCUMENT_LANGUAGES || 'ko,en')
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ];
  if (!supportedLanguages.length)
    throw new Error(
      'SUPPORTED_DOCUMENT_LANGUAGES must contain at least one language code.',
    );
  return {
    apiKey: env.OPENAI_API_KEY?.trim() || undefined,
    model,
    reasoningEffort,
    overview: {
      model: overviewModel,
      reasoningEffort: env.OPENAI_OVERVIEW_REASONING_EFFORT?.trim()
        ? reasoningEffortSchema.parse(
            env.OPENAI_OVERVIEW_REASONING_EFFORT.trim(),
          )
        : overviewModel === model
          ? reasoningEffort
          : undefined,
      timeoutMs: positiveInteger(
        env.OPENAI_OVERVIEW_TIMEOUT_MS,
        25000,
        'OPENAI_OVERVIEW_TIMEOUT_MS',
      ),
      maxOutputTokens: positiveInteger(
        env.OPENAI_OVERVIEW_MAX_OUTPUT_TOKENS,
        1600,
        'OPENAI_OVERVIEW_MAX_OUTPUT_TOKENS',
      ),
    },
    serviceTier,
    debugEnabled: enabled(env.DEBUG_PANEL_ENABLED, 'DEBUG_PANEL_ENABLED'),
    comparisonEnabled,
    comparisonModels,
    supportedLanguages,
    imageDetail,
    maxImageBytes: positiveInteger(
      env.MAX_IMAGE_BYTES,
      25 * 1024 * 1024,
      'MAX_IMAGE_BYTES',
    ),
    maxImagePixels: positiveInteger(
      env.MAX_IMAGE_PIXELS,
      60_000_000,
      'MAX_IMAGE_PIXELS',
    ),
    timeoutMs: positiveInteger(
      env.OPENAI_TIMEOUT_MS,
      90_000,
      'OPENAI_TIMEOUT_MS',
    ),
    maxOutputTokens: positiveInteger(
      env.OPENAI_MAX_OUTPUT_TOKENS,
      10_000,
      'OPENAI_MAX_OUTPUT_TOKENS',
    ),
    rateLimitWindowMs: positiveInteger(
      env.RATE_LIMIT_WINDOW_MS,
      60_000,
      'RATE_LIMIT_WINDOW_MS',
    ),
    rateLimitRequests: positiveInteger(
      env.RATE_LIMIT_REQUESTS,
      10,
      'RATE_LIMIT_REQUESTS',
    ),
    // Three photos can require 3 detections plus 36 separate poster readings.
    overviewRateLimitRequests: positiveInteger(
      env.OVERVIEW_RATE_LIMIT_REQUESTS,
      40,
      'OVERVIEW_RATE_LIMIT_REQUESTS',
    ),
    maxConcurrentAnalyses: positiveInteger(
      env.MAX_CONCURRENT_ANALYSES,
      2,
      'MAX_CONCURRENT_ANALYSES',
    ),
    pricing,
  };
}
