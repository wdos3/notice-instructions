import type { Deadline, VisualFact } from './schema.js';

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

/** Never use the current date or a neighboring field to supply a calendar year. */
export function removeUnquotedYears(deadline: Deadline) {
  const removed = [
    ...new Set(
      deadline.calendar.dates.flatMap((date) =>
        date.year !== null &&
        !new RegExp(`(?<!\\d)${date.year}(?!\\d)`, 'u').test(
          deadline.source_quote,
        )
          ? [date.year]
          : [],
      ),
    ),
  ];
  if (!removed.length) return { deadline, removed };

  const calendar = {
    ...deadline.calendar,
    dates: deadline.calendar.dates.map((date) => ({
      ...date,
      year:
        date.year !== null && removed.includes(date.year) ? null : date.year,
    })),
  };
  let wording = deadline.display_text;
  for (const year of removed) {
    // Format year-prefixed ISO-like dates before removing standalone year tokens;
    // this avoids leaving dangling “-11-19” while retaining the known month/day.
    wording = wording
      .replace(
        new RegExp(
          `\\b${year}[-/.](0?[1-9]|1[0-2])(?:[-/.](0?[1-9]|[12]\\d|3[01]))?\\b`,
          'gu',
        ),
        (_match, month: string, day: string | undefined) =>
          `${months[Number(month) - 1]}${day ? ` ${Number(day)}` : ''}`,
      )
      .replace(new RegExp(`(?<!\\d)${year}(?!\\d)`, 'gu'), '');
  }
  wording = wording
    .replace(/,\s*,/g, ',')
    .replace(/,\s*(?=[.;]|$)/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(wording)) {
    wording = calendar.dates
      .map(
        (date) =>
          `${months[date.month - 1]}${date.day !== null ? ` ${date.day}` : ''}`,
      )
      .join(calendar.kind === 'alternatives' ? ' or ' : '–');
    if (calendar.time_text) wording += ` · ${calendar.time_text}`;
  }
  return {
    deadline: { ...deadline, calendar, display_text: wording },
    removed,
  };
}

const compact = (value: string) =>
  value
    .normalize('NFKC')
    .toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{N}]/gu, '');

/** Structural evidence checks cannot prove that a quotation matches image pixels. */
export function quotationIssue(item: {
  source_quote?: string;
  source_quotes?: string[];
  visual?: VisualFact | null;
  text?: string;
  instruction?: string;
}): string | null {
  const quotes = item.source_quotes ?? [item.source_quote ?? ''];
  if (quotes.some((quote) => /\.{3}|…/u.test(quote)))
    return 'The source quotation contains ellipses and may omit wording. Compare the complete passage with the original before relying on this reading.';
  const wording = item.text ?? item.instruction ?? '';
  const dateYears = [
    ...wording.matchAll(
      /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s*(?:\d{1,2}(?:[–-]\d{1,2})?,?\s+)?([12]\d{3})\b/gi,
    ),
    ...wording.matchAll(/\b([12]\d{3})[-/.]\d{1,2}[-/.]\d{1,2}\b/g),
  ].map((match) => match[1]);
  if (
    dateYears.some(
      (year) =>
        !new RegExp(`(?<!\\d)${year}(?!\\d)`, 'u').test(quotes.join('\n')),
    )
  )
    return 'An English date includes a year absent from its source quotation. Check the original before relying on that year.';
  if (item.visual?.kind === 'thresholds') {
    const source = compact(quotes.join('\n'));
    if (
      item.visual.items.some(
        (row) =>
          !source.includes(compact(row.label)) ||
          !source.includes(compact(String(row.value))),
      )
    )
      return 'The source quotation does not include every score-table label and value. Check the complete table in the original.';
  }
  return null;
}
