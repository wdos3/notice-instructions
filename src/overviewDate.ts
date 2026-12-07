import { seoulCalendarDate } from '../shared/seoulDate';
import { calendarDate } from './visualText';

const deadlinePrefix =
  /^(?:(?:apply|register|submit|rsvp|sign up) by\b|(?:(?:application|registration|submission) )?deadline\b|(?:applications?|registration|submissions?) closes?\b|(?:discount|early[- ]bird(?: (?:discount|registration|rate))?|offers?) (?:ends?|through|until|by)\b)\s*:?\s*/iu;
const eventPrefix = /^(?:event(?: dates?)?|dates?|schedule):\s*/iu;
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
  const undecided = { text, deadline, expired: false, daysLeft: null };
  const dateText = text
    .replace(deadline ? deadlinePrefix : eventPrefix, '')
    .replace(/\.$/u, '');
  const single = dateParts(dateText);
  const range = dateText.split(/\s*(?:[–—~]|\s+to\s+|\s+-\s+)\s*/iu);
  const shortRange = /^([a-z]+\.?\s+\d{1,2})\s*-\s*(.+)$/iu.exec(dateText);
  const [first, last] =
    range.length === 2 ? range : (shortRange?.slice(1) ?? []);
  const start = !single && first ? dateParts(first) : null;
  const end = single ?? (start && last ? dateParts(last, start.month) : null);
  if (!end) return undecided;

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
      ? `${text.replace(/(?:,?\s+['’]\d{2})?\.?$/u, '')}, ${year}`
      : text;
  const cutoff = deadline ? cutoffTime(time) : null;
  const expired =
    iso < seoulCalendarDate(now) ||
    Boolean(cutoff && now.getTime() >= Date.parse(`${iso}T${cutoff}:00+09:00`));
  const days = (Date.parse(iso) - Date.parse(uploadedOn)) / 86_400_000;
  return {
    text: displayText,
    deadline,
    expired,
    daysLeft: deadline && !expired && days >= 0 && days <= 7 ? days : null,
  };
}
