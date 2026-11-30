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

function similarity(left: Set<string>, right: Set<string>) {
  const common = [...left].filter((value) => right.has(value)).length;
  return common / (left.size + right.size - common || 1);
}

function fingerprint(overview: Overview) {
  const quotes = [
    ...new Set(
      overview.points
        .map((point) => normalized(point.source_quote))
        .filter((text) => text.length > 3),
    ),
  ].sort();
  const body = quotes.join('|');
  const title = normalized(overview.title);
  return {
    title,
    body,
    details: overview.points
      .filter((point) => point.section !== 'context')
      .map((point) => normalized(point.text))
      .sort()
      .join('|'),
    quotes: quotes.length,
    grams: trigrams(body),
    titleGrams: trigrams(title),
    numbers: (title.match(/\d+/gu) ?? []).sort().join(','),
  };
}

function related(
  left: ReturnType<typeof fingerprint>,
  right: ReturnType<typeof fingerprint>,
) {
  if (
    left.numbers !== right.numbers ||
    Math.min(left.body.length, right.body.length) < 32 ||
    (Math.min(left.quotes, right.quotes) < 2 &&
      Math.min(left.body.length, right.body.length) < 80)
  )
    return false;
  if (left.body === right.body) return true;
  const content = similarity(left.grams, right.grams);
  return left.title === right.title
    ? content >= 0.78
    : similarity(left.titleGrams, right.titleGrams) >= 0.9 && content >= 0.9;
}

/** Presentation groups only: never merge facts, priority decisions or source records. */
export function groupSimilarNotices<T>(
  items: readonly T[],
  overview: (item: T) => Overview,
) {
  const groups: Array<{
    members: T[];
    fingerprints: ReturnType<typeof fingerprint>[];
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
