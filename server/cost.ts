import type { ModelPricing } from './config.js';
import { disjointTokenCost } from '../shared/tokenCost.js';

export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
  cacheWriteTokens: number | null;
  reasoningTokens: number | null;
  totalTokens: number | null;
  valid: boolean;
}

export function readUsage(usage: unknown): TokenUsage {
  const data = usage && typeof usage === 'object' ? usage : {};
  const count = (value: unknown): number | null =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
      ? value
      : null;
  const details =
    'input_tokens_details' in data &&
    data.input_tokens_details &&
    typeof data.input_tokens_details === 'object'
      ? data.input_tokens_details
      : {};
  const inputTokens = count('input_tokens' in data ? data.input_tokens : null);
  const cachedInputTokens = count(
    'cached_tokens' in details ? details.cached_tokens : null,
  );
  const cacheWriteTokens = count(
    'cache_write_tokens' in details ? details.cache_write_tokens : null,
  );
  const output =
    'output_tokens_details' in data &&
    data.output_tokens_details &&
    typeof data.output_tokens_details === 'object'
      ? data.output_tokens_details
      : {};
  const result = {
    inputTokens,
    outputTokens: count('output_tokens' in data ? data.output_tokens : null),
    cachedInputTokens,
    cacheWriteTokens,
    reasoningTokens: count(
      'reasoning_tokens' in output ? output.reasoning_tokens : null,
    ),
    totalTokens: count('total_tokens' in data ? data.total_tokens : null),
    valid: true,
  };
  result.valid =
    !(
      inputTokens !== null &&
      cachedInputTokens !== null &&
      cacheWriteTokens !== null &&
      cachedInputTokens + cacheWriteTokens > inputTokens
    ) &&
    !(
      result.outputTokens !== null &&
      result.reasoningTokens !== null &&
      result.reasoningTokens > result.outputTokens
    ) &&
    !(
      inputTokens !== null &&
      result.outputTokens !== null &&
      result.totalTokens !== null &&
      inputTokens + result.outputTokens !== result.totalTokens
    );
  return result;
}

export function calculateCost(
  usage: TokenUsage,
  pricing: ModelPricing | undefined,
  returnedTier: string | null = null,
): number | null {
  const { inputTokens, outputTokens, cachedInputTokens, cacheWriteTokens } =
    usage;
  if (
    !pricing ||
    inputTokens === null ||
    outputTokens === null ||
    cachedInputTokens === null ||
    cacheWriteTokens === null ||
    !usage.valid ||
    returnedTier === null ||
    returnedTier !== (pricing.service_tier ?? 'default')
  )
    return null;
  return disjointTokenCost(
    {
      input: inputTokens,
      output: outputTokens,
      cacheRead: cachedInputTokens,
      cacheWrite: cacheWriteTokens,
    },
    {
      input: pricing.input,
      output: pricing.output,
      ...(pricing.cached_input === undefined
        ? {}
        : { cacheRead: pricing.cached_input }),
      ...(pricing.cache_write === undefined
        ? {}
        : { cacheWrite: pricing.cache_write }),
    },
  );
}
