export interface BillingCounts {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface BillingPrices {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

/** The API input count includes cache reads and writes; output includes reasoning. */
export function disjointTokenCost(
  counts: BillingCounts,
  prices: BillingPrices,
): number | null {
  if (
    Object.values(counts).some(
      (value) => !Number.isSafeInteger(value) || value < 0,
    ) ||
    Object.values(prices).some((value) => !Number.isFinite(value) || value < 0)
  )
    return null;
  if (
    counts.cacheRead + counts.cacheWrite > counts.input ||
    (counts.cacheRead > 0 && prices.cacheRead === undefined) ||
    (counts.cacheWrite > 0 && prices.cacheWrite === undefined)
  )
    return null;
  const ordinaryInput = counts.input - counts.cacheRead - counts.cacheWrite;
  const cost =
    (ordinaryInput * prices.input +
      counts.cacheRead * (prices.cacheRead ?? 0) +
      counts.cacheWrite * (prices.cacheWrite ?? 0) +
      counts.output * prices.output) /
    1_000_000;
  return Number.isFinite(cost) ? cost : null;
}
