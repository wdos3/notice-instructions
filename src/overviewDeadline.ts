import { calendarDate } from './visualText';

const deadlinePrefix =
  /^(?:(?:apply|register|submit|rsvp|sign up) by\b|(?:(?:application|registration|submission) )?deadline\b|(?:applications?|registration|submissions?) closes?\b)\s*:?\s*/iu;
const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function isOverviewDeadline(text: string): boolean {
  return deadlinePrefix.test(text);
}

export function overviewDeadlineDays(
  text: string,
  uploadedOn: string,
  inferredYear?: number,
): number | null {
  const prefix = text.match(deadlinePrefix);
  if (!prefix) return null;

  const dateText = text.slice(prefix[0].length).replace(/\.$/u, '');
  let date = calendarDate(dateText);
  if (!date) {
    const match = /^([a-z]+)\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/iu.exec(dateText);
    if (!match) return null;
    const [, name, day, printedYear] = match;
    const month = months.findIndex(
      (month) =>
        month.toLowerCase() === name.toLowerCase() ||
        month.slice(0, 3).toLowerCase() === name.toLowerCase(),
    );
    const year = printedYear ?? inferredYear;
    if (!year || month < 0) return null;
    date = calendarDate(
      `${year}-${String(month + 1).padStart(2, '0')}-${day.padStart(2, '0')}`,
    );
  }
  if (!date) return null;

  // ISO dates represent UTC midnight here, so the subtraction counts calendar days.
  const days = (Date.parse(date.iso) - Date.parse(uploadedOn)) / 86_400_000;
  return days >= 0 && days <= 7 ? days : null;
}
