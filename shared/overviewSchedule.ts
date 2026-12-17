import { quotationIssue } from './evidence.js';
import type { Overview, OverviewScheduleItem } from './overview.js';

const monthDay = String.raw`\d{1,2}\s*(?:[./-]|월)\s*\d{1,2}`;
const year = String.raw`(?:[12]\d{3}\s*(?:[./-]|년)\s*)?`;
const dateSuffix = String.raw`(?:\s*일)?\.?\s*(?:\([월화수목금토일](?:요일)?\))?`;
const numericRange = new RegExp(
  String.raw`(?<![\d./])(${year}${monthDay})(?!\d)${dateSuffix}\s*[~～〜–—-]\s*(${year}${monthDay}|\d{1,2})(?!\d)${dateSuffix}`,
  'u',
);
const roundLabel =
  /(?<!\d)(\d{1,2})\s*차\s*(?:모집|접수|신청|지원)(?:\s*기간)?\s*[:：]?/gu;
const trainingLabel =
  /^\s*(?:(?:교육|훈련|연수|수강)\s*(?:기간|일정)|(?:training|course) (?:period|dates|schedule)\b)\s*[:：]?/iu;
const applicationHeading =
  /^\s*(?:\d{1,2}\s*차\s*)?(?:모집|접수|신청|지원)\s*(?:기간|마감|[:：])/u;
const clock = String.raw`(?:[01]?\d|2[0-3]):[0-5]\d`;
const cutoff = new RegExp(String.raw`^\s*(${clock})(?!\d)`, 'u');
const trainingHours = new RegExp(
  String.raw`(?<!\d)(${clock})\s*[~～〜–—-]\s*(${clock})(?!\d)`,
  'u',
);

const monthDayFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const fullDateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

function dateNumbers(value: string) {
  return [...value.matchAll(/\d+/gu)].map(([digits]) => Number(digits));
}

function printedRange(quote: string) {
  const found = quote.match(numericRange);
  if (!found) return null;
  const [match, first, last] = found;
  const start = dateNumbers(first);
  const end = dateNumbers(last);
  const [startMonth, startDay] = start.slice(-2);
  const endMonth = end.length > 1 ? end.at(-2)! : startMonth;
  const endDay = end.at(-1)!;
  const startYear = start.length === 3 ? start[0] : undefined;
  const endYear = end.length === 3 ? end[0] : undefined;
  const crossesYear = Number(endMonth < startMonth);
  const firstYear = startYear ?? (endYear ?? 2000) - crossesYear;
  const lastYear = endYear ?? firstYear + crossesYear;
  const from = new Date(Date.UTC(firstYear, startMonth - 1, startDay));
  const through = new Date(Date.UTC(lastYear, endMonth - 1, endDay));
  if (
    from.getUTCMonth() + 1 !== startMonth ||
    from.getUTCDate() !== startDay ||
    through.getUTCMonth() + 1 !== endMonth ||
    through.getUTCDate() !== endDay ||
    from > through
  )
    return null;

  const date = (startYear || endYear ? fullDateFormat : monthDayFormat)
    .formatRange(from, through)
    .replace(/\s*–\s*/u, '–');
  const startKey = `${startYear ?? (endYear ? firstYear : '')}/${startMonth}/${startDay}`;
  const endKey = `${endYear ?? (startYear ? lastYear : '')}/${endMonth}/${endDay}`;
  return {
    date,
    startKey,
    endKey,
    index: found.index!,
    after: quote.slice(found.index! + match.length),
  };
}

function printedRounds(quote: string) {
  const labels = [...quote.matchAll(roundLabel)];
  return labels.flatMap((label, index) => {
    const text = quote.slice(label.index, labels[index + 1]?.index).trim();
    const dates = text.slice(label[0].length);
    const range = printedRange(dates);
    if (!range || dates.slice(0, range.index).trim()) return [];
    const round = Number(label[1]);
    const item: OverviewScheduleItem = {
      kind: 'application',
      label: `Round ${round} applications`,
      date: range.date,
      time: range.after.match(cutoff)?.[1] ?? null,
      source_quote: text,
    };
    return [{ round, range, item }];
  });
}

function printedTraining(quote: string) {
  const label = quote.match(trainingLabel)?.[0];
  const dates = label ? quote.slice(label.length) : quote;
  const range = printedRange(dates);
  if (!range || dates.slice(0, range.index).trim()) return [];
  // Training posters can state the program length after the range without repeating the heading.
  if (!label && !/^\s*[/(·]?\s*총\s*\d[\d,]*\s*시간/u.test(range.after))
    return [];
  const time = range.after.match(trainingHours);
  const item: OverviewScheduleItem = {
    kind: 'event',
    label: 'Training period',
    date: range.date,
    time: time ? `${time[1]}–${time[2]}` : null,
    source_quote: quote,
  };
  return [{ range, item }];
}

/** Recover explicitly printed rounds and training ranges from the notice's quoted evidence. */
export function reconcileOverviewSchedule(
  overview: Overview,
  schedule: readonly OverviewScheduleItem[],
) {
  const corrected = schedule.map((item) =>
    (item.kind === 'application' || item.kind === 'deadline') &&
    trainingLabel.test(item.source_quote)
      ? { ...item, kind: 'event' as const, label: 'Training period' }
      : item,
  );
  const quotes = new Set(
    [
      overview.grouping_identity?.application_window,
      overview.grouping_identity?.event_schedule,
      ...overview.points
        .filter((point) => point.section === 'deadlines')
        .map((point) => point.source_quote),
      ...schedule.map((item) => item.source_quote),
    ].filter(
      (quote): quote is string =>
        typeof quote === 'string' && !quotationIssue({ source_quote: quote }),
    ),
  );
  const roundReadings = [...quotes].flatMap(printedRounds);
  const rounds = [...new Set(roundReadings.map(({ round }) => round))]
    .sort((a, b) => a - b)
    .flatMap((round) => {
      const candidates = roundReadings.filter(
        (reading) => reading.round === round,
      );
      if (new Set(candidates.map(({ item }) => item.date)).size !== 1)
        return [];
      return [candidates.find(({ item }) => item.time) ?? candidates[0]];
    });
  const trainingReadings = [...quotes].flatMap(printedTraining);
  const training = [
    ...new Set(trainingReadings.map(({ item }) => item.date)),
  ].map((date) => {
    const candidates = trainingReadings.filter(
      ({ item }) => item.date === date,
    );
    return candidates.find(({ item }) => item.time) ?? candidates[0];
  });
  if (!rounds.length && !training.length) return corrected;

  const remaining = corrected.filter((item) => {
    if (item.kind === 'discount' || item.kind === 'milestone') return true;
    const range = printedRange(item.source_quote);
    if (!range) return true;
    const matchesRange = (candidate: { range: typeof range }) =>
      candidate.range.startKey === range.startKey &&
      candidate.range.endKey === range.endKey;
    const hasApplicationHeading = applicationHeading.test(item.source_quote);
    const isTraining =
      printedTraining(item.source_quote).length > 0 ||
      (item.kind === 'event' && /\b(?:training|course)\b/iu.test(item.label));
    if (isTraining) return !training.some(matchesRange);
    if (
      (item.kind !== 'event' || hasApplicationHeading) &&
      rounds.some(matchesRange)
    )
      return false;
    if (
      item.kind !== 'event' &&
      !hasApplicationHeading &&
      training.some(matchesRange)
    )
      return false;
    if (rounds.length < 2 || item.kind !== 'application') return true;
    // A summary spanning the first start and last cutoff duplicates the separate rounds.
    return (
      range.startKey !== rounds[0].range.startKey ||
      range.endKey !== rounds.at(-1)!.range.endKey
    );
  });
  return [
    ...rounds.map(({ item }) => item),
    ...training.map(({ item }) => item),
    ...remaining,
  ];
}
