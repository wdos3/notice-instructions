import { seoulCalendarDate } from '../shared/seoulDate';
import {
  readableOverviewPoints,
  type OverviewResult,
} from '../shared/overview';
import { calendarDate } from './visualText';

const deadlinePrefix =
  /^(?:(?:apply|register|submit|rsvp|sign up)(?: by| from| through| until)?\b|(?:(?:application|registration|submission) )?deadline\b|(?:applications?|registration|submissions?) closes?\b|(?:discount|early[- ]bird(?: (?:discount|registration|rate))?|offers?) (?:ends?|through|until|by)\b)\s*:?\s*/iu;
const discountPrefix = /^(?:discount|early[- ]bird)\b/iu;
const openingPrefix = /^(?:apply|register|submit|rsvp|sign up) from\b/iu;
const eventPrefix = /^(?:event(?: dates?)?|dates?|schedule):\s*/iu;
const rangeSeparator = /\s*(?:[–—~]|\s+to\s+|\s+-\s+)\s*/iu;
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

export function overviewDate(
  text: string,
  uploadedOn: string,
  now: Date,
  inferredYear?: number,
  time?: string,
) {
  const deadline = deadlinePrefix.test(text);
  const undecided = {
    text,
    deadline,
    expired: false,
    daysLeft: null,
    endDate: null,
  };
  const schedule = text
    .replace(deadline ? deadlinePrefix : eventPrefix, '')
    .replace(/\.$/u, '');
  const [dateText, inlineTime] = schedule.split(/\s+at\s+/iu);
  const single = dateParts(dateText);
  const range = dateText.split(rangeSeparator);
  const shortRange = /^([a-z]+\.?\s+\d{1,2})\s*-\s*(.+)$/iu.exec(dateText);
  const [first, last] =
    range.length === 2 ? range : (shortRange?.slice(1) ?? []);
  const start = !single && first ? dateParts(first) : null;
  const end = single ?? (start && last ? dateParts(last, start.month) : null);
  if (!end || (single && openingPrefix.test(text))) return undecided;

  const abbreviatedYear = 'abbreviatedYear' in end ? end.abbreviatedYear : null;
  const usableInferredYear =
    inferredYear !== undefined &&
    (abbreviatedYear == null || abbreviatedYear === inferredYear % 100)
      ? inferredYear
      : null;
  const startYear = start?.year && start.year + Number(end.month < start.month);
  const year = end.year ?? startYear ?? usableInferredYear;
  if (!year) return undecided;
  const iso = `${year}-${String(end.month).padStart(2, '0')}-${String(end.day).padStart(2, '0')}`;
  if (!calendarDate(iso)) return undecided;

  const displayText =
    !end.year && !startYear
      ? text.replace(
          dateText,
          `${dateText.replace(/,?\s+['’]\d{2}$/u, '')}, ${year}`,
        )
      : text;
  const hours = (time ?? inlineTime)?.split(/\s*(?:[–—~-]|\bto\b)\s*/iu);
  const cutoff =
    hours?.length === 2
      ? cutoffTime(hours[1])
      : deadline
        ? cutoffTime(hours?.[0])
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
  };
}

export function overviewTiming(
  reading: OverviewResult,
  uploadedOn: string,
  now: Date,
) {
  const { overview, inferences } = reading;
  const facts = overview.compact_facts ?? [];
  const compact = facts.find((fact) => fact.kind === 'date');
  const dates = readableOverviewPoints(overview).filter(
    (point) => point.section === 'deadlines',
  );
  const readDate = (text: string, index: number) =>
    overviewDate(
      text,
      uploadedOn,
      now,
      inferences?.find((item) => item.date_year?.point === index)?.date_year
        ?.year,
      facts.find((fact) => fact.kind === 'time' && fact.point === index)?.text,
    );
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
  return { date, expired, hasEndDate: knownDates.length > 0 };
}
