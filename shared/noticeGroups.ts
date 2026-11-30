import type { Overview } from './overview';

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

function sharedTrigrams(left: Set<string>, right: Set<string>) {
  return [...left].filter((value) => right.has(value)).length;
}

function capturedNumbers(text: string, pattern: RegExp) {
  return new Set([...text.matchAll(pattern)].map((match) => Number(match[1])));
}

function conflictingNumbers(left: Set<number>, right: Set<number>) {
  return (
    left.size > 0 && right.size > 0 && ![...left].some((n) => right.has(n))
  );
}

function fingerprint(overview: Overview) {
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
  return {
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
    years: capturedNumbers(
      contextText,
      /\b((?:19|20)\d{2})\b(?!\s*(?:[./-]\s*\d|년\s*\d{1,2}\s*월))/gu,
    ),
    cohorts: capturedNumbers(
      cohortText,
      /\b(\d{1,3})\s*기(?=$|[^\p{L}\p{N}]|모집)/gu,
    ),
  };
}

type Fingerprint = ReturnType<typeof fingerprint>;

function related(left: Fingerprint, right: Fingerprint) {
  if (
    conflictingNumbers(left.years, right.years) ||
    conflictingNumbers(left.cohorts, right.cohorts) ||
    Math.min(left.body.length, right.body.length) < 32 ||
    (Math.min(left.quotes.length, right.quotes.length) < 2 &&
      Math.min(left.body.length, right.body.length) < 80)
  )
    return false;
  if (left.body === right.body) return true;

  const shared = sharedTrigrams(left.grams, right.grams);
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
        sharedTrigrams(a.grams, b.grams) >=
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

/** Presentation groups only: never merge facts, priority decisions or source records. */
export function groupSimilarNotices<T>(
  items: readonly T[],
  overview: (item: T) => Overview,
) {
  const groups: Array<{
    members: T[];
    fingerprints: Fingerprint[];
  }> = [];
  for (const item of items) {
    const identity = fingerprint(overview(item));
    // Pairwise agreement prevents a chain of increasingly different posters merging.
    const group = groups.find((candidate) =>
      candidate.fingerprints.every((other) => related(identity, other)),
    );
    if (group) {
      group.members.push(item);
      group.fingerprints.push(identity);
    } else groups.push({ members: [item], fingerprints: [identity] });
  }
  return groups.map((group) => ({
    members: group.members,
    readingsDiffer: group.fingerprints.some(
      (identity) =>
        identity.body !== group.fingerprints[0].body ||
        identity.details !== group.fingerprints[0].details,
    ),
  }));
}
