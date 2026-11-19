import { expect, it } from 'vitest';
import { noticeDateContext } from './noticeDateContext';

it('uses Seoul midnight and carries the two-month posting window across the year boundary', () => {
  const result = noticeDateContext(new Date('2026-12-31T15:01:00Z'));
  expect(result.date).toBe('2027-01-01');
  expect(result.year).toBe(2027);
  expect(result.prompt).toContain('2026-11-01 through 2027-01-01');
  expect(result.prompt).toContain('not a limit on when applications');
});

it('clamps the posting window to the actual final day of the target month', () => {
  expect(noticeDateContext(new Date('2027-04-30T16:00:00Z')).prompt).toContain(
    '2027-03-01 through 2027-05-01',
  );
  expect(noticeDateContext(new Date('2027-04-30T12:00:00Z')).prompt).toContain(
    '2027-02-28 through 2027-04-30',
  );
});
