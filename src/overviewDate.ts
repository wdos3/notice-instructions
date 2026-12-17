import { seoulCalendarDate } from '../shared/seoulDate';
import type { Deadline } from '../shared/schema';
import {
  readableOverviewPoints,
  type OverviewResult,
  type OverviewScheduleItem,
} from '../shared/overview';
import { calendarDate } from './visualText';

const deadlinePrefix =
  /^(?:(?:apply|register|submit|rsvp|sign up)(?: by| from| through| until)?\b|(?:(?:application|registration|submission) )?deadline\b|(?:applications?|registration|submissions?) closes?\b|(?:discount|early[- ]bird(?: (?:discount|registration|rate))?|offers?) (?:ends?|through|until|by)\b)\s*:?\s*/iu;
const discountPrefix = /^(?:discount|early[- ]bird)\b/iu;
const openingPrefix = /^(?:apply|register|submit|rsvp|sign up) from\b/iu;
const eventPrefix = /^(?:event(?: dates?)?|dates?|schedule):\s*/iu;
const rangeSeparator = /\s*(?:[–—~−]|\s+(?:to|through)\s+|\s+-\s+)\s*/iu;
const weekdayName =
  /\s*\((?:[월화수목금토일](?:요일)?|Mon(?:day)?|Tue(?:sday)?|Wed(?:nesday)?|Thu(?:rsday)?|Fri(?:day)?|Sat(?:urday)?|Sun(?:day)?)[.]?\)/giu;
const weekdayNames = ['일', '월', '화', '수', '목', '금', '토'];
const recentDateWindowMs = 62 * 86_400_000;
const months = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

function dateParts(text: string, startMonth?: number) {
  if (calendarDate(text)) {
    const [year, month, day] = text.split('-').map(Number);
    return { year, month, day };
  }
  const match =
    /^(?:([a-z]+)\.?\s+)?(\d{1,2})(?:,?\s+(\d{4}|['’]\d{2}))?$/iu.exec(text);
  if (!match) return null;
  const name = match[1]?.toLowerCase().replace(/^sept$/u, 'sep');
  const month = name
    ? months.findIndex(
        (value) => value === name || value.slice(0, 3) === name,
      ) + 1
    : startMonth;
  if (!month) return null;
  const printed = match[3];
  return {
    year: printed?.length === 4 ? Number(printed) : null,
    abbreviatedYear: printed?.length === 3 ? Number(printed.slice(1)) : null,
    month,
    day: Number(match[2]),
  };
}

function cutoffTime(time: string | undefined) {
  const match =
    /^(\d{1,2})(?::([0-5]\d))?\s*(?:([ap])\.?m\.?)?(?:\s*KST)?$/iu.exec(
      time?.trim() ?? '',
    );
  if (!match || (!match[2] && !match[3])) return null;
  const hour = Number(match[1]);
  const meridiem = match[3]?.toLowerCase();
  if (meridiem ? hour < 1 || hour > 12 : hour > 23) return null;
  const hour24 = meridiem ? (hour % 12) + (meridiem === 'p' ? 12 : 0) : hour;
  return `${String(hour24).padStart(2, '0')}:${match[2] ?? '00'}`;
}

function isoDate(year: number, month: number, day: number) {
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return calendarDate(iso) ? iso : null;
}

export function detailDateStatus(item: Deadline, now: Date) {
  const application =
    /\b(?:application|registration|submission|recruitment) (?:deadline|period|window|closing date)\b|^(?:apply|register|submit) by\b/iu.test(
      item.label,
    ) && !/\b(?:discount|early[- ]bird)\b/iu.test(item.label);
  const { kind, dates, tentative, time_text } = item.calendar;
  if (
    item.certainty !== 'confirmed' ||
    item.reason !== null ||
    !item.source_quote.trim() ||
    tentative ||
    (kind !== 'single' && kind !== 'range') ||
    dates.length !== (kind === 'range' ? 2 : 1)
  )
    return { application, state: null };

  const iso = dates.map(({ year, month, day }) =>
    year && day ? isoDate(year, month, day) : null,
  );
  const start = kind === 'range' ? iso[0] : null;
  const end = iso[iso.length - 1];
  if (!end || (start && start > end)) return { application, state: null };

  const today = seoulCalendarDate(now);
  // A single event time could be its start. Only a closing time establishes
  // that a deadline has passed on the day itself.
  const cutoff =
    application || /deadline|discount/iu.test(item.label)
      ? cutoffTime(time_text?.replace(/^(?:closes? at|by|until)\s+/iu, ''))
      : null;
  if (
    end < today ||
    (cutoff && now.getTime() >= Date.parse(`${end}T${cutoff}:00+09:00`))
  )
    return { application, state: 'past' as const };
  if (application && start)
    return {
      application,
      state: start > today ? ('upcoming' as const) : ('open' as const),
    };
  return { application, state: null };
}

export function detailDateLabel(
  item: Deadline,
  timing: ReturnType<typeof detailDateStatus>,
  allApplicationsClosed: boolean,
) {
  if (timing.state === 'past') {
    if (allApplicationsClosed) return 'Applications closed';
    if (timing.application) return 'Deadline passed';
    if (discountPrefix.test(item.label)) return 'Discount ended';
    if (/\bdeadline\b/iu.test(item.label)) return 'Deadline passed';
    if (/\bevent\b/iu.test(item.label)) return 'Event ended';
    return 'Date passed';
  }
  if (timing.state === 'upcoming') return 'Applications not yet open';
  if (timing.state === 'open') return 'Applications open';
  return null;
}

function printedDateEvidence(source: string, month: number, day: number) {
  const years = new Set<number>();
  const weekdays = new Set<number>();
  const printedText = source.normalize('NFKC');
  let previous: { year: number | null; month: number; end: number } | undefined;
  // A range may print the year once, before its first endpoint.
  const dates =
    /(?<![\d./])(?:(\d{4})\s*(?:[./-]|년)\s*)?(1[0-2]|0?[1-9])\s*(?:[./-]|월)\s*(3[01]|[12]\d|0?[1-9])(?!\d)(?:\s*일)?(?:\.?\s*\(([월화수목금토일])(?:요일)?\))?/gu;
  for (const match of printedText.matchAll(dates)) {
    const [, printed, monthText, dayText, weekday] = match;
    const currentMonth = Number(monthText);
    const bridge = previous && printedText.slice(previous.end, match.index);
    const year = printed
      ? Number(printed)
      : previous?.year && /^\s*(?:[–—~−-]|to|through)\s*$/iu.test(bridge ?? '')
        ? previous.year + Number(currentMonth < previous.month)
        : null;
    if (month === currentMonth && day === Number(dayText)) {
      if (year && isoDate(year, month, day)) years.add(year);
      if (weekday) weekdays.add(weekdayNames.indexOf(weekday));
    }
    previous = {
      year,
      month: currentMonth,
      end: match.index + match[0].length,
    };
  }
  const name = months[month - 1];
  const english = new RegExp(
    `\\b(?:${name}|${name.slice(0, 3)}${month === 9 ? 't?' : ''})\\.?\\s+(?:\\d{1,2}\\s*[–—~-]\\s*)?0?${day}(?:st|nd|rd|th)?,?\\s+([12]\\d{3})\\b`,
    'giu',
  );
  for (const [, printed] of printedText.matchAll(english)) {
    const year = Number(printed);
    if (isoDate(year, month, day)) years.add(year);
  }
  return { years, weekdays };
}

function recentDateYear(
  uploadedOn: string,
  month: number,
  day: number,
  abbreviated: number | null | undefined,
  weekdays: Set<number>,
) {
  const uploadYear = Number(uploadedOn.slice(0, 4));
  const uploaded = Date.parse(uploadedOn);
  if (!calendarDate(uploadedOn)) return null;
  const candidates = [uploadYear - 1, uploadYear, uploadYear + 1].filter(
    (year) => {
      if (abbreviated != null && abbreviated !== year % 100) return false;
      const iso = isoDate(year, month, day);
      if (!iso) return false;
      const date = new Date(iso);
      return (
        Math.abs(date.getTime() - uploaded) <= recentDateWindowMs &&
        (!weekdays.size ||
          (weekdays.size === 1 && weekdays.has(date.getUTCDay())))
      );
    },
  );
  return candidates.length === 1 ? candidates[0] : null;
}

export function overviewDate(
  text: string,
  uploadedOn: string,
  now: Date,
  inferredYear?: number,
  time?: string,
  source = '',
) {
  const deadline = deadlinePrefix.test(text);
  return readOverviewDate({
    text,
    uploadedOn,
    now,
    inferredYear,
    time,
    source,
    deadline,
  });
}

function readOverviewDate({
  text,
  uploadedOn,
  now,
  inferredYear,
  time,
  source,
  deadline,
  kind,
}: {
  text: string;
  uploadedOn: string;
  now: Date;
  inferredYear?: number;
  time?: string;
  source: string;
  deadline: boolean;
  kind?: OverviewScheduleItem['kind'];
}) {
  const undecided = {
    text,
    deadline,
    expired: false,
    daysLeft: null,
    endDate: null,
    assumedYear: false,
  };
  const cleaned = text.replace(weekdayName, '');
  const schedule = (
    kind
      ? cleaned
      : cleaned.replace(deadline ? deadlinePrefix : eventPrefix, '')
  )
    .replace(/\.$/u, '')
    .replace(/\s+\((?:first|second|third|final|round \d+)(?: round)?\)$/iu, '');
  const [dateText, inlineTime] = schedule.split(
    /\s+at\s+|,\s*(?=\d{1,2}(?::[0-5]\d|\s*[ap]\.?m)\b)/iu,
    2,
  );
  const single = dateParts(dateText);
  const range = dateText.split(rangeSeparator);
  const shortRange = /^([a-z]+\.?\s+\d{1,2})\s*-\s*(.+)$/iu.exec(dateText);
  const [first, last] =
    range.length === 2 ? range : (shortRange?.slice(1) ?? []);
  const start = !single && first ? dateParts(first) : null;
  const end = single ?? (start && last ? dateParts(last, start.month) : null);
  if (!end || (!kind && single && openingPrefix.test(text))) return undecided;

  const abbreviatedYear = 'abbreviatedYear' in end ? end.abbreviatedYear : null;
  const usableInferredYear =
    inferredYear !== undefined &&
    (abbreviatedYear == null || abbreviatedYear === inferredYear % 100)
      ? inferredYear
      : null;
  const startYear = start?.year && start.year + Number(end.month < start.month);
  const { years, weekdays } = printedDateEvidence(source, end.month, end.day);
  const printedYear = years.size === 1 ? [...years][0] : null;
  const supportedYear =
    end.year ??
    startYear ??
    printedYear ??
    (years.size > 1 ? null : usableInferredYear);
  const year =
    supportedYear ??
    (years.size > 1
      ? null
      : recentDateYear(
          uploadedOn,
          end.month,
          end.day,
          abbreviatedYear,
          weekdays,
        ));
  if (!year || (abbreviatedYear != null && year % 100 !== abbreviatedYear))
    return undecided;
  const iso = isoDate(year, end.month, end.day);
  if (!iso) return undecided;

  const displayText =
    !end.year && !startYear
      ? cleaned.replace(
          dateText,
          `${dateText.replace(/,?\s+['’]\d{2}$/u, '')}, ${year}`,
        )
      : text;
  const hours = (time ?? inlineTime)?.split(/\s*(?:[–—~-]|\bto\b)\s*/iu);
  const cutoff = deadline
    ? cutoffTime(time ?? inlineTime)
    : (!kind || kind === 'event') && hours?.length === 2
      ? cutoffTime(hours[1])
      : null;
  const expired =
    iso < seoulCalendarDate(now) ||
    Boolean(cutoff && now.getTime() >= Date.parse(`${iso}T${cutoff}:00+09:00`));
  const days = (Date.parse(iso) - Date.parse(uploadedOn)) / 86_400_000;
  return {
    text: displayText,
    deadline,
    expired,
    daysLeft: deadline && !expired && days >= 0 && days <= 7 ? days : null,
    endDate: iso,
    assumedYear: supportedYear === null,
  };
}

export function overviewTiming(
  reading: OverviewResult,
  uploadedOn: string,
  now: Date,
) {
  const { overview, inferences } = reading;
  if (overview.schedule?.length) {
    const schedule = overview.schedule.map((item) => ({
      item,
      date: readOverviewDate({
        text: item.date,
        uploadedOn,
        now,
        time: item.time ?? undefined,
        source: item.source_quote,
        deadline:
          item.kind === 'application' ||
          item.kind === 'deadline' ||
          item.kind === 'discount',
        kind: item.kind,
      }),
    }));
    const applicationDates = schedule.filter(
      ({ item }) => item.kind === 'application' || item.kind === 'deadline',
    );
    const eventDates = schedule.filter(({ item }) => item.kind === 'event');
    const expired = [applicationDates, eventDates].some(
      (dates) => dates.length > 0 && dates.every(({ date }) => date.expired),
    );
    const pastLabels = {
      application: 'Deadline passed',
      deadline: 'Deadline passed',
      event: 'Event ended',
      discount: 'Discount ended',
      milestone: 'Date passed',
    };
    return {
      schedule: schedule.map(({ item, date }) => ({
        item,
        date,
        pastDateLabel: !date.expired
          ? null
          : item.kind === 'discount' || item.kind === 'milestone' || !expired
            ? pastLabels[item.kind]
            : 'Expired',
      })),
      date: null,
      pastDateLabel: null,
      expired,
      hasEndDate: [...applicationDates, ...eventDates].some(
        ({ date }) => date.endDate !== null,
      ),
    };
  }
  const facts = overview.compact_facts ?? [];
  const compact = facts.find((fact) => fact.kind === 'date');
  const dates = readableOverviewPoints(overview).filter(
    (point) => point.section === 'deadlines',
  );
  const readDate = (text: string, index: number) => {
    const printed = deadlinePrefix.test(text)
      ? overview.grouping_identity?.application_window
      : overview.grouping_identity?.event_schedule;
    const source = [overview.points[index]?.source_quote, printed]
      .filter(Boolean)
      .join('\n');
    return overviewDate(
      text,
      uploadedOn,
      now,
      inferences?.find((item) => item.date_year?.point === index)?.date_year
        ?.year,
      facts.find((fact) => fact.kind === 'time' && fact.point === index)?.text,
      source,
    );
  };
  const fallback = facts.length === 0 ? dates[0] : undefined;
  const primary = compact
    ? { text: compact.text, index: compact.point }
    : fallback
      ? {
          index: fallback.index,
          text: /[.!?]$/u.test(fallback.text)
            ? fallback.text
            : `${fallback.text}.`,
        }
      : undefined;
  const date = primary ? readDate(primary.text, primary.index) : null;
  const otherDates = dates
    .filter((point) => point.index !== primary?.index)
    .map((point) => readDate(point.text, point.index));
  // An early-bird discount can end while registration or the event is still open.
  const knownDates = [date, ...otherDates].flatMap((item) =>
    item?.endDate && !discountPrefix.test(item.text) ? [item] : [],
  );
  // Later application rounds or event sessions can still be open.
  const expired = [true, false].some((deadline) => {
    const datesOfKind = knownDates.filter((item) => item.deadline === deadline);
    return datesOfKind.length > 0 && datesOfKind.every((item) => item.expired);
  });
  const pastDateLabel = date?.expired
    ? expired
      ? 'Expired'
      : discountPrefix.test(date.text)
        ? 'Discount ended'
        : date.deadline
          ? 'Deadline passed'
          : 'Event ended'
    : null;
  return {
    schedule: [],
    date,
    expired,
    pastDateLabel,
    hasEndDate: knownDates.length > 0,
  };
}
