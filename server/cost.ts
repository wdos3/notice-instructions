import type { ModelPricing } from './config.js';

export interface TokenUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  cachedInputTokens: number | null;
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
  return {
    inputTokens,
    outputTokens: count('output_tokens' in data ? data.output_tokens : null),
    cachedInputTokens:
      inputTokens !== null &&
      cachedInputTokens !== null &&
      cachedInputTokens > inputTokens
        ? null
        : cachedInputTokens,
  };
}

export function calculateCost(
  usage: TokenUsage,
  pricing: ModelPricing | undefined,
): number | null {
  const { inputTokens, outputTokens, cachedInputTokens } = usage;
  if (
    !pricing ||
    inputTokens === null ||
    outputTokens === null ||
    cachedInputTokens === null
  )
    return null;
  if (
    cachedInputTokens > inputTokens ||
    (cachedInputTokens > 0 && pricing.cached_input === undefined)
  )
    return null;
  return (
    ((inputTokens - cachedInputTokens) * pricing.input +
      cachedInputTokens * (pricing.cached_input ?? 0) +
      outputTokens * pricing.output) /
    1_000_000
  );
}
