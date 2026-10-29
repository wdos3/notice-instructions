export function samePresentationText(first: string, second: string): boolean {
  const normalize = (text: string) =>
    text
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[.!?]+$/, '')
      .toLowerCase();
  return normalize(first) === normalize(second);
}

export type TextSegment = { text: string; numeric: boolean };

export function numericSegments(text: string): TextSegment[] {
  // Emphasis preserves the source expression; it never converts or summarizes it.
  const expression =
    /(?<![\p{L}\p{N}])(?:(?:KRW|USD|EUR|GBP|JPY|CNY|AUD|CAD)\s*|[₩$€£¥]\s*)?\d+(?:,\d{3})*(?:\.\d+)?(?:\s*[–−-]\s*\d+(?:,\d{3})*(?:\.\d+)?)?(?:\s*%|\s+(?:students?|people|participants?|members?|teams?|days?|hours?|months?|years?|documents?|pages?|credits?|KRW|USD|EUR|GBP|JPY|CNY|AUD|CAD)\b)?(?![\p{L}\p{N}])/giu;
  const segments: TextSegment[] = [];
  let end = 0;
  for (const match of text.matchAll(expression)) {
    if (match.index > end)
      segments.push({ text: text.slice(end, match.index), numeric: false });
    segments.push({ text: match[0], numeric: true });
    end = match.index + match[0].length;
  }
  if (end < text.length)
    segments.push({ text: text.slice(end), numeric: false });
  return segments;
}

const months = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function calendarDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return null;
  return { iso: value, year: value.slice(0, 4), month: months[month - 1], day };
}

/** Format validated date parts without adding an unprinted year or day. */
export function calendarToken(value: {
  year: number | null;
  month: number;
  day: number | null;
}) {
  const year = value.year === null ? null : String(value.year).padStart(4, '0');
  const monthNumber = String(value.month).padStart(2, '0');
  const dayNumber =
    value.day === null ? null : String(value.day).padStart(2, '0');
  const key = `${year ? `${year}-` : ''}${monthNumber}${dayNumber ? `-${dayNumber}` : ''}`;
  return {
    key,
    iso: year ? key : null,
    year,
    month: months[value.month - 1],
    day: value.day,
    label: `${months[value.month - 1]}${value.day === null ? '' : ` ${value.day}`}${year === null ? '' : `, ${year}`}`,
  };
}
