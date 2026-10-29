import { describe, expect, it } from 'vitest';
import { disjointTokenCost } from './tokenCost';

describe('shared disjoint token billing', () => {
  const counts = { input: 1000, output: 250, cacheRead: 100, cacheWrite: 200 };
  const prices = { input: 2, output: 8, cacheRead: 0.5, cacheWrite: 2.5 };
  it('charges each reported category once', () =>
    expect(disjointTokenCost(counts, prices)).toBeCloseTo(0.00395));
  it('does not require unused cache categories to have prices', () =>
    expect(
      disjointTokenCost(
        { input: 1000, output: 250, cacheRead: 0, cacheWrite: 0 },
        { input: 2, output: 8 },
      ),
    ).toBeCloseTo(0.004));
  it('keeps missing nonzero cache-write price unavailable', () =>
    expect(
      disjointTokenCost(counts, { input: 2, output: 8, cacheRead: 0.5 }),
    ).toBeNull());
  it.each([
    { ...counts, cacheRead: 1001 },
    { ...counts, cacheWrite: 901 },
    { ...counts, output: -1 },
    { ...counts, input: 0.5 },
  ])('rejects impossible counts %j', (usage) =>
    expect(disjointTokenCost(usage, prices)).toBeNull(),
  );
  it('rejects invalid prices and overflow instead of reporting fabricated costs', () => {
    expect(disjointTokenCost(counts, { ...prices, input: -1 })).toBeNull();
    expect(
      disjointTokenCost(counts, { ...prices, input: Infinity }),
    ).toBeNull();
    expect(
      disjointTokenCost(counts, { ...prices, input: Number.MAX_VALUE }),
    ).toBeNull();
  });
});
