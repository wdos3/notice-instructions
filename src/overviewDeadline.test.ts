import { expect, it } from 'vitest';
import { overviewDeadlineDays } from './overviewDeadline';

it.each([
  ['Apply by Jan 4, 2027', undefined, 7],
  ['Submit by January 5, 2027', undefined, null],
  ['Register by 2026-12-29', undefined, 1],
  ['Apply by Dec 28, 2026', undefined, 0],
  ['Apply by Dec 27, 2026', undefined, null],
  ['Apply by Jan 4', 2027, 7],
  ['Apply by Jan 4', undefined, null],
  ['Apply by Jan 4, 2026', 2027, null],
  ['Apply by Feb 30, 2027', undefined, null],
  ['Apply by Jan 4–5, 2027', undefined, null],
  ['Event: Jan 4, 2027', undefined, null],
])(
  'counts calendar days from upload for %s (inferred year %s)',
  (text, inferredYear, expected) => {
    expect(overviewDeadlineDays(text, '2026-12-28', inferredYear)).toBe(
      expected,
    );
  },
);
