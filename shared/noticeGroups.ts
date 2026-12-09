import {
  readableOverviewPoints,
  type Overview,
  type OverviewSection,
} from './overview';

type PrintedIdentity = NonNullable<Overview['grouping_identity']>;
const sourceYear =
  /\b((?:19|20)\d{2})\b(?!\s*(?:[./-]\s*\d|년\s*\d{1,2}\s*월))/gu;
const sourceCohort = /\b(\d{1,3})\s*기(?=$|[^\p{L}\p{N}]|모집)/gu;
const fullDate =
  /\b((?:19|20)\d{2})\s*[./년-]\s*(1[0-2]|0?[1-9])\s*[./월-]\s*(3[01]|[12]\d|0?[1-9])(?!\d)/gu;
const scheduleFields = ['application_window', 'event_schedule'] as const;

function normalized(text: string) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function trigrams(text: string) {
  return new Set(
    Array.from({ length: Math.max(0, text.length - 2) }, (_, index) =>
      text.slice(index, index + 3),
    ),
  );
}

function sharedStrings(left: Set<string>, right: Set<string>) {
  return [...left].filter((value) => right.has(value)).length;
}

export function posterTextGrams(text: string | undefined) {
  return new Set(
    (text ?? '').split('\n').flatMap((line) => [...trigrams(normalized(line))]),
  );
}

export function possiblePosterTextMatch(left: Set<string>, right: Set<string>) {
  const shared = sharedStrings(left, right);
  return shared >= 16 && shared >= 0.35 * Math.min(left.size, right.size);
}

function capturedNumbers(text: string, pattern: RegExp) {
  return new Set([...text.matchAll(pattern)].map((match) => Number(match[1])));
}

function conflictingNumbers(left: Set<number>, right: Set<number>) {
  return (
    left.size > 0 && right.size > 0 && ![...left].some((n) => right.has(n))
  );
}

function matchesPrintedText(a: string | null, b: string | null) {
  if (!a || !b) return false;
  const left = normalized(a);
  const right = normalized(b);
  return (
    !!left &&
    !!right &&
    (left === right ||
      (Math.min(left.length, right.length) >= 4 &&
        (left.includes(right) || right.includes(left))))
  );
}

function conflictingText(a: string | null, b: string | null) {
  return !!a && !!b && !matchesPrintedText(a, b);
}

function matchesPrintedSchedule(a: string | null, b: string | null) {
  if (matchesPrintedText(a, b)) return true;
  if (!a || !b) return false;
  const timeStart = /(?:오전|오후)\s*\d{1,2}\s*시|\s\d{1,2}:\d{2}\b/u;
  const left = a.normalize('NFKC');
  const right = b.normalize('NFKC');
  const leftTime = left.search(timeStart);
  const rightTime = right.search(timeStart);
  // Compare only the date when exactly one reading includes the hours.
  if (leftTime < 0 === rightTime < 0) return false;
  const leftDate = normalized(leftTime < 0 ? left : left.slice(0, leftTime));
  const rightDate = normalized(
    rightTime < 0 ? right : right.slice(0, rightTime),
  );
  return /\d/u.test(leftDate) && leftDate === rightDate;
}

function conflictingIdentity(left: PrintedIdentity, right: PrintedIdentity) {
  if (conflictingText(left.role, right.role)) return true;
  if (!left.organizer || !right.organizer) return false;
  // A bilingual name can be quoted in Latin letters or Hangul.
  const hasHangul = (value: string) => /\p{Script=Hangul}/u.test(value);
  return (
    hasHangul(left.organizer) === hasHangul(right.organizer) &&
    conflictingText(left.organizer, right.organizer)
  );
}

function matchesIdentity(left: PrintedIdentity, right: PrintedIdentity) {
  if (
    !matchesPrintedText(left.headline, right.headline) ||
    normalized(left.headline ?? '').length < 6 ||
    normalized(right.headline ?? '').length < 6
  )
    return false;
  return (
    scheduleFields.some((field) =>
      matchesPrintedSchedule(left[field], right[field]),
    ) ||
    (matchesPrintedText(left.role, right.role) &&
      (matchesPrintedText(left.organizer, right.organizer) ||
        matchesPrintedText(left.location, right.location)))
  );
}

function ocrFingerprint(text: string | undefined) {
  if (!text || (text.match(/\p{Script=Hangul}/gu)?.length ?? 0) < 32)
    return undefined;
  const printed = text.normalize('NFKC');
  const lines = printed.split('\n').map(normalized);
  return {
    grams: posterTextGrams(printed),
    substantialLines: new Set(
      lines.filter((line) => line.length >= 8 && /\p{L}/u.test(line)),
    ),
    koreanLines: new Set(
      lines.filter(
        (line) => line.length >= 12 && /\p{Script=Hangul}/u.test(line),
      ),
    ),
    years: capturedNumbers(printed, sourceYear),
    cohorts: capturedNumbers(printed, sourceCohort),
    dates: new Set(
      [...printed.matchAll(fullDate)].map(
        ([, year, month, day]) =>
          Number(year) * 10_000 + Number(month) * 100 + Number(day),
      ),
    ),
  };
}

function fingerprint(overview: Overview, ocrText?: string) {
  const points = overview.points
    .map((point) => ({ ...point, quote: normalized(point.source_quote) }))
    .filter((point) => point.quote.length > 3);
  const quotes = [...new Set(points.map(({ quote }) => quote))].sort();
  const context = points.filter((point) => point.section === 'context');
  const contextText = context
    .map((point) => point.source_quote)
    .join('\n')
    .normalize('NFKC');
  const cohortText = points
    .filter(
      (point) => point.section === 'context' || point.section === 'deadlines',
    )
    .map((point) => point.source_quote)
    .join('\n')
    .normalize('NFKC');
  const identity = overview.grouping_identity ?? null;
  const edition = [identity?.headline, identity?.edition]
    .join('\n')
    .normalize('NFKC');
  const editionYears = capturedNumbers(edition, sourceYear);
  const editionCohorts = capturedNumbers(edition, sourceCohort);
  return {
    ocr: ocrFingerprint(ocrText),
    identity,
    body: quotes.join('|'),
    details: overview.points
      .filter((point) => point.section !== 'context')
      .map((point) => normalized(point.text))
      .sort()
      .join('|'),
    quotes,
    context: context.map(({ quote }) => ({ quote, grams: trigrams(quote) })),
    keyQuotes: points
      .filter(
        (point) => point.section !== 'context' && point.section !== 'warnings',
      )
      .map(({ quote }) => quote)
      .filter((quote) => quote.length >= 8),
    // Keep quote boundaries out of the similarity score. The same line can
    // be attached to a different field or included in a longer excerpt.
    grams: new Set(quotes.flatMap((quote) => [...trigrams(quote)])),
    years: editionYears.size
      ? editionYears
      : capturedNumbers(contextText, sourceYear),
    cohorts: editionCohorts.size
      ? editionCohorts
      : capturedNumbers(cohortText, sourceCohort),
  };
}

type Fingerprint = ReturnType<typeof fingerprint>;

function compareOcr(a: Fingerprint['ocr'], b: Fingerprint['ocr']) {
  if (!a || !b) return 'unconfirmed';
  if (
    conflictingNumbers(a.years, b.years) ||
    conflictingNumbers(a.cohorts, b.cohorts) ||
    conflictingNumbers(a.dates, b.dates)
  )
    return 'conflict';

  const shared = sharedStrings(a.grams, b.grams);
  if (shared < 45) return 'unconfirmed';
  const shorter = Math.min(a.grams.size, b.grams.size);
  const union = a.grams.size + b.grams.size - shared;
  const broadAgreement = shared >= 0.82 * shorter && shared >= 0.7 * union;
  // Adjacent print and missed columns can reduce overall overlap.
  const corroborated =
    shared >= 0.78 * shorter &&
    shared >= 0.6 * union &&
    sharedStrings(a.koreanLines, b.koreanLines) >= 3;
  if (broadAgreement || corroborated) return 'match';

  // A blurred copy can preserve the headline and cohort while garbling much
  // of the body. Use this evidence only between fallback OCR readings.
  if (
    shared >= 65 &&
    shared >= 0.4 * shorter &&
    [...a.cohorts].some((cohort) => b.cohorts.has(cohort))
  ) {
    const matchingLines = [...a.substantialLines].filter((line) =>
      b.substantialLines.has(line),
    );
    if (
      matchingLines.length >= 2 &&
      matchingLines.some((line) => line.length >= 12)
    )
      return 'partial-match';
  }
  return 'unconfirmed';
}

function related(left: Fingerprint, right: Fingerprint) {
  const ocr = compareOcr(left.ocr, right.ocr);
  if (ocr === 'match') return true;
  if (
    conflictingNumbers(left.years, right.years) ||
    conflictingNumbers(left.cohorts, right.cohorts)
  )
    return false;
  const a = left.identity;
  const b = right.identity;
  if (a && b) {
    if (conflictingIdentity(a, b)) return false;
    const scheduleConflict = scheduleFields.some(
      (field) =>
        a[field] && b[field] && !matchesPrintedSchedule(a[field], b[field]),
    );
    // A disagreement in OCR digits needs stronger evidence than a shared headline.
    const confirmedEdition =
      ocr === 'conflict' &&
      a.edition &&
      b.edition &&
      /\d/u.test(a.edition) &&
      normalized(a.edition) === normalized(b.edition) &&
      scheduleFields.some((field) =>
        matchesPrintedSchedule(a[field], b[field]),
      );
    if (
      !scheduleConflict &&
      (ocr !== 'conflict' || confirmedEdition) &&
      matchesIdentity(a, b)
    )
      return true;
  }
  if (
    ocr === 'conflict' ||
    Math.min(left.body.length, right.body.length) < 32 ||
    (Math.min(left.quotes.length, right.quotes.length) < 2 &&
      Math.min(left.body.length, right.body.length) < 80)
  )
    return false;
  if (left.body === right.body) return true;

  const shared = sharedStrings(left.grams, right.grams);
  // Require strong coverage of the shorter reading as well as overall overlap,
  // so that a short block of boilerplate does not match a much longer notice.
  if (
    shared < 0.88 * Math.min(left.grams.size, right.grams.size) ||
    shared < 0.7 * (left.grams.size + right.grams.size - shared)
  )
    return false;

  const sameContext = left.context.some((a) =>
    right.context.some(
      (b) =>
        a.quote === b.quote ||
        sharedStrings(a.grams, b.grams) >=
          Math.max(8, 0.45 * Math.min(a.grams.size, b.grams.size)),
    ),
  );
  return (
    sameContext &&
    (left.keyQuotes.some((key) =>
      right.quotes.some((quote) => quote.includes(key)),
    ) ||
      right.keyQuotes.some((key) =>
        left.quotes.some((quote) => quote.includes(key)),
      ))
  );
}

function conflictingPrintedEvidence(left: Fingerprint, right: Fingerprint) {
  if (
    conflictingNumbers(left.years, right.years) ||
    conflictingNumbers(left.cohorts, right.cohorts)
  )
    return true;
  const a = left.identity;
  const b = right.identity;
  return Boolean(
    a &&
    b &&
    (conflictingIdentity(a, b) ||
      scheduleFields.some(
        (field) =>
          a[field] && b[field] && !matchesPrintedSchedule(a[field], b[field]),
      )),
  );
}

function groupByAgreement<T>(
  items: readonly T[],
  agrees: (left: T, right: T) => boolean,
) {
  const groups: T[][] = [];
  for (const item of items) {
    // Pairwise agreement prevents a chain of increasingly different posters merging.
    const group = groups.find((members) =>
      members.every((other) => agrees(item, other)),
    );
    if (group) group.push(item);
    else groups.push([item]);
  }
  return groups;
}

/** Identify related readings without changing their individual source records. */
export function groupSimilarNotices<T>(
  items: readonly T[],
  overview: (item: T) => Overview,
  evidence: {
    ocrText?: (item: T) => string | undefined;
    fallbackOcrText?: (item: T) => string | undefined;
  } = {},
) {
  const readings = items.map((item) => ({
    item,
    identity: fingerprint(overview(item), evidence.ocrText?.(item)),
  }));
  const firstPass = groupByAgreement(readings, (a, b) =>
    related(a.identity, b.identity),
  );
  const groups = evidence.fallbackOcrText
    ? groupByAgreement(
        firstPass.map((members) => ({
          members,
          fallback: members
            .map(({ item }) => ocrFingerprint(evidence.fallbackOcrText?.(item)))
            .filter((reading) => reading !== undefined),
        })),
        (a, b) =>
          a.fallback.length > 0 &&
          b.fallback.length > 0 &&
          a.fallback.every((left) =>
            b.fallback.every((right) => {
              const match = compareOcr(left, right);
              return match === 'match' || match === 'partial-match';
            }),
          ) &&
          a.members.every((left) =>
            b.members.every(
              (right) =>
                !conflictingPrintedEvidence(left.identity, right.identity),
            ),
          ),
      ).map((group) => group.flatMap(({ members }) => members))
    : firstPass;
  return groups.map((group) => ({
    members: group.map(({ item }) => item),
    readingsDiffer: group.some(
      ({ identity }) =>
        identity.body !== group[0].identity.body ||
        identity.details !== group[0].identity.details,
    ),
  }));
}

const supplementalSections: readonly OverviewSection[] = [
  'deadlines',
  'locations',
  'eligibility',
  'benefits',
  'action_flow',
  'contact',
];

export function supplementalOverviewPoints<T>(
  primary: T,
  related: readonly T[],
  overview: (item: T) => Overview,
) {
  if (!related.length) return [];
  const primaryPoints = readableOverviewPoints(overview(primary));
  const occupied = new Set(primaryPoints.map((point) => point.section));
  const versions = related.map((item) => ({
    item,
    points: readableOverviewPoints(overview(item)),
  }));
  const evidence = (points: typeof primaryPoints) =>
    [
      ...new Set(
        points.map((point) =>
          JSON.stringify([
            normalized(point.source_quote),
            normalized(point.text),
          ]),
        ),
      ),
    ]
      .sort()
      .join('|');

  return supplementalSections.flatMap((section) => {
    if (occupied.has(section)) return [];
    const readings = versions
      .map(({ item, points }) => ({
        item,
        points: points.filter((point) => point.section === section),
      }))
      .filter(({ points }) => points.length > 0);
    const [first, ...others] = readings;
    // A missing section can borrow from a related reading. Competing readings
    // stay in their individual cards, including conflicting dates or terms.
    if (
      !first ||
      others.some(({ points }) => evidence(points) !== evidence(first.points))
    )
      return [];
    return first.points
      .filter(
        (point) =>
          !primaryPoints.some(
            (existing) => normalized(existing.text) === normalized(point.text),
          ),
      )
      .map((point) => ({ item: first.item, point }));
  });
}
