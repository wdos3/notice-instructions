import { expect, it } from 'vitest';
import { overviewDate } from './overviewDate';

const uploadedOn = '2026-12-28';
const now = new Date('2026-12-28T01:00:00Z');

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
    expect(overviewDate(text, uploadedOn, now, inferredYear).daysLeft).toBe(
      expected,
    );
  },
);

it.each([
  ['Discount through Nov 30', 2026, 'Discount through Nov 30, 2026', true],
  ['Event: Nov 28', 2026, 'Event: Nov 28, 2026', true],
  ['Event: Dec 24–30', 2026, 'Event: Dec 24–30, 2026', false],
  ['Event: Dec 24–27, 2026', undefined, 'Event: Dec 24–27, 2026', true],
  ['Event: Nov 28', undefined, 'Event: Nov 28', false],
  ["Apply by Dec 27, '26", 2026, 'Apply by Dec 27, 2026', true],
])(
  'shows %s with its calendar year and expiry',
  (text, inferred, label, expired) => {
    expect(overviewDate(text, uploadedOn, now, inferred)).toMatchObject({
      text: label,
      expired,
    });
  },
);

it('uses the Seoul closing hour on the due date and preserves the upload-based day count', () => {
  const text = 'Apply by Dec 28, 2026';
  expect(
    overviewDate(text, '2026-12-25', now, undefined, '18:00'),
  ).toMatchObject({
    expired: false,
    daysLeft: 3,
  });
  expect(
    overviewDate(
      text,
      '2026-12-25',
      new Date('2026-12-28T09:00:00Z'),
      undefined,
      '6 p.m.',
    ),
  ).toMatchObject({
    expired: true,
    daysLeft: null,
  });
  expect(
    overviewDate(
      'Event: Dec 28, 2026',
      uploadedOn,
      new Date('2026-12-28T13:00:00Z'),
      undefined,
      '10:00',
    ),
  ).toMatchObject({
    expired: false,
    daysLeft: null,
  });
});
