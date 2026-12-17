import { expect, it } from 'vitest';
import { demos } from '../shared/fixtures';
import {
  normalizeOverview,
  type OverviewScheduleItem,
} from '../shared/overview';
import { overviewFixture } from '../tests/overviewFixture';
import { detailDateStatus, overviewDate, overviewTiming } from './overviewDate';

const uploadedOn = '2026-12-28';
const now = new Date('2026-12-28T01:00:00Z');

it.each([
  'merged rounds',
  'training labeled as a deadline',
  'schedule omitted',
] as const)(
  'gets the separate rounds and training period from the source after %s',
  (failure) => {
    const input = overviewFixture();
    const application =
      '1차 모집: 2026. 11. 2 (월) ~ 11. 29(일) 23:59 까지\n2차 모집: 2026. 11. 30 (월) ~ 12. 6(일) 23:59 까지';
    const trainingDates = '2026. 12. 21.(월)~2027. 3. 26.(금) / 총 455시간';
    input.grouping_identity = {
      headline: null,
      organizer: null,
      edition: null,
      role: null,
      location: null,
      application_window: application,
      event_schedule: `${trainingDates}\n월/화/수/목/금 : 오프라인, 09:30~17:30`,
    };
    const merged: OverviewScheduleItem = {
      kind: 'application',
      label: 'Application period',
      date: 'Nov 2–Dec 6, 2026',
      time: null,
      source_quote: '모집기간 2026. 11. 2 ~ 12. 6 23:59 까지',
    };
    input.schedule =
      failure === 'schedule omitted'
        ? undefined
        : failure === 'merged rounds'
          ? [merged]
          : [
              {
                kind: 'deadline',
                label: 'Application deadline',
                date: 'Dec 21, 2026–Mar 26, 2027',
                time: null,
                source_quote: trainingDates,
              },
            ];

    const overview = normalizeOverview(input);
    expect(normalizeOverview(overview)).toEqual(overview);
    expect(
      overview.schedule?.map(({ label, date, time }) => [label, date, time]),
    ).toEqual([
      ['Round 1 applications', 'Nov 2–29, 2026', '23:59'],
      ['Round 2 applications', 'Nov 30–Dec 6, 2026', '23:59'],
      ['Training period', 'Dec 21, 2026–Mar 26, 2027', '09:30–17:30'],
    ]);
    const reading = { overview, timing_ms: 1 };
    const beforeCutoff = new Date('2026-12-06T23:58:00+09:00');
    const afterCutoff = new Date('2026-12-06T23:59:00+09:00');
    expect(overviewTiming(reading, '2026-12-06', beforeCutoff).expired).toBe(
      false,
    );
    const timing = overviewTiming(reading, '2026-12-06', afterCutoff);
    expect(timing.expired).toBe(true);
    expect(
      timing.schedule.map(({ date, pastDateLabel }) => [
        date.deadline,
        pastDateLabel,
      ]),
    ).toEqual([
      [true, 'Expired'],
      [true, 'Expired'],
      [false, null],
    ]);
  },
);

it.each([
  ['2026-08-23T23:59:00+09:00', 'upcoming'],
  ['2026-08-24T00:00:00+09:00', 'open'],
  ['2026-09-20T16:59:00+09:00', 'open'],
  ['2026-09-20T17:00:00+09:00', 'past'],
])(
  'uses the printed application window and Seoul cutoff at %s',
  (time, state) => {
    expect(
      detailDateStatus(demos[0].analysis.deadlines[0], new Date(time)),
    ).toEqual({ application: true, state });
  },
);

it('keeps the deadline status undecided when the end year is missing', () => {
  const date = structuredClone(demos[0].analysis.deadlines[0]);
  date.calendar.dates[1].year = null;
  expect(detailDateStatus(date, now).state).toBeNull();
});

it.each([
  ['Apply by Jan 4, 2027', undefined, 7],
  ['Submit by January 5, 2027', undefined, null],
  ['Register by 2026-12-29', undefined, 1],
  ['Apply by Dec 28, 2026', undefined, 0],
  ['Apply by Dec 27, 2026', undefined, null],
  ['Apply by Jan 4', 2027, 7],
  ['Apply by Jan 4', undefined, 7],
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
  ['Event: Nov 28', undefined, 'Event: Nov 28, 2026', true],
  ['Event: Apr 28', undefined, 'Event: Apr 28', false],
  ['Apply Nov 25-Dec 20, 2025', undefined, 'Apply Nov 25-Dec 20, 2025', true],
  ['Apply from Dec 27, 2026', undefined, 'Apply from Dec 27, 2026', false],
  ['Apply from Dec 25–27, 2026', undefined, 'Apply from Dec 25–27, 2026', true],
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

it.each([
  [
    'Apply by Nov 30',
    '서류 모집 기간 | 2026.11.11(수)~11.30(월)',
    '2026-11-30',
  ],
  ['Apply Nov 9–30', '5기 모집 — 11.09(월)~11.30(월)', '2026-11-30'],
  [
    'Apply by Dec 6',
    '2차 모집: 2026. 11. 30 (월) ~ 12. 6 (일) 23:59 까지',
    '2026-12-06',
  ],
  ['Apply by Nov 30', 'Application window November 11–30, 2025.', '2025-11-30'],
  ['Apply by Nov 30(월)', '5기 모집 11.09(월)~11.30(월)', '2026-11-30'],
  ['Apply by Dec 6, 2026, 23:59 (second round)', '', '2026-12-06'],
  ['Apply by Nov 30', '11.30(화)', null],
  ['Event: Jan 2', '2026.12.31~1.2', '2027-01-02'],
])(
  'resolves %s from its source and the upload date',
  (text, source, endDate) => {
    expect(
      overviewDate(
        text,
        '2026-12-08',
        new Date('2026-12-08T03:00:00Z'),
        undefined,
        undefined,
        source,
      ),
    ).toMatchObject({
      endDate,
      expired: Boolean(endDate && endDate < '2026-12-08'),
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

it('uses the event end time on the last day of its duration', () => {
  const text = 'Event: Dec 27–28, 2026';
  const time = '10 a.m.–6 p.m.';
  expect(overviewDate(text, uploadedOn, now, undefined, time).expired).toBe(
    false,
  );
  expect(
    overviewDate(
      text,
      uploadedOn,
      new Date('2026-12-28T09:00:00Z'),
      undefined,
      time,
    ).expired,
  ).toBe(true);
});

it('finds a past application deadline alongside a future event', () => {
  const overview = overviewFixture();
  overview.points[1] = {
    section: 'deadlines',
    text: 'Apply by December 27, 2026 at 18:00',
    source_quote: '2026년 12월 27일 18:00까지 신청',
  };
  const eventIndex =
    overview.points.push({
      section: 'deadlines',
      text: 'Event: Dec 30, 2026',
      source_quote: '행사 2026년 12월 30일',
    }) - 1;
  overview.compact_facts = [
    { kind: 'date', text: 'Event: Dec 30, 2026', point: eventIndex },
  ];
  const reading = { overview, timing_ms: 1 };
  expect(overviewTiming(reading, uploadedOn, now)).toMatchObject({
    date: { expired: false },
    expired: true,
  });
  overview.points[1].text = 'Discount through Dec 27, 2026';
  expect(overviewTiming(reading, uploadedOn, now).expired).toBe(false);
  overview.points[1].text = 'Apply by Dec 27, 2026';
  overview.points.push({
    section: 'deadlines',
    text: 'Apply by Dec 29, 2026',
    source_quote: '2차 신청 2026년 12월 29일까지',
  });
  expect(overviewTiming(reading, uploadedOn, now).expired).toBe(false);
  overview.compact_facts = [
    { kind: 'date', text: 'Apply by Dec 27, 2026', point: 1 },
  ];
  expect(overviewTiming(reading, uploadedOn, now)).toMatchObject({
    expired: false,
    pastDateLabel: 'Deadline passed',
  });
});

it('tracks an application cutoff, independent trip dates and an expired discount on separate rows', () => {
  const overview = overviewFixture();
  overview.schedule = [
    {
      kind: 'discount',
      label: 'First discount',
      date: 'Dec 15',
      time: null,
      source_quote: '12월15일까지 349만원',
    },
    {
      kind: 'application',
      label: 'Round 1 applications',
      date: 'Dec 20–27, 2026',
      time: '23:59',
      source_quote: '1차 모집 2026.12.20~12.27 23:59',
    },
    {
      kind: 'application',
      label: 'Round 2 applications',
      date: 'Dec 28, 2026–Jan 2, 2027',
      time: '18:00',
      source_quote: '2차 모집 2026.12.28~2027.1.2 18:00',
    },
    {
      kind: 'event',
      label: 'Team A',
      date: 'Jul 13–30, 2027',
      time: null,
      source_quote: 'A팀 2027.7.13~7.30',
    },
    {
      kind: 'event',
      label: 'Team B',
      date: 'Aug 3–20, 2027',
      time: null,
      source_quote: 'B팀 2027.8.3~8.20',
    },
  ];
  const reading = { overview, timing_ms: 1 };
  const timing = overviewTiming(reading, uploadedOn, now);
  expect(timing.expired).toBe(false);
  expect(
    timing.schedule.map(({ date, pastDateLabel }) => [
      date.endDate,
      date.daysLeft,
      pastDateLabel,
    ]),
  ).toEqual([
    ['2026-12-15', null, 'Discount ended'],
    ['2026-12-27', null, 'Deadline passed'],
    ['2027-01-02', 5, null],
    ['2027-07-30', null, null],
    ['2027-08-20', null, null],
  ]);
  expect(
    overviewTiming(reading, uploadedOn, new Date('2027-01-02T08:59Z')).expired,
  ).toBe(false);
  expect(
    overviewTiming(reading, uploadedOn, new Date('2027-01-02T09:00Z')).expired,
  ).toBe(true);
  overview.schedule = overview.schedule.filter(
    ({ kind }) => kind !== 'application',
  );
  const betweenTrips = overviewTiming(
    reading,
    uploadedOn,
    new Date('2027-08-01T00:00Z'),
  );
  expect(betweenTrips.expired).toBe(false);
  expect(
    betweenTrips.schedule.map(({ pastDateLabel }) => pastDateLabel),
  ).toEqual(['Discount ended', 'Event ended', null]);
});
