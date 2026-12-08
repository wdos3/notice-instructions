import {
  groupSimilarNotices,
  possiblePosterTextMatch,
  posterTextGrams,
} from '../shared/noticeGroups';
import { nearIdenticalPhotos, samePosterRegion } from './duplicatePhotos';
import type { InboxEntry } from './useNoticeInbox';

export function groupInboxPosters(
  entries: readonly InboxEntry[],
  includeFallback = true,
) {
  const sources = entries.filter((entry) => !entry.sourceId);
  const matchingSources = new Map<string, Set<string>>();
  for (const [index, source] of sources.entries()) {
    if (!source.photoSignature || source.adjusted) continue;
    const matches = new Set<string>();
    for (const other of sources.slice(index + 1)) {
      if (
        other.photoSignature &&
        !other.adjusted &&
        nearIdenticalPhotos(source.photoSignature, other.photoSignature)
      )
        matches.add(other.id);
    }
    if (matches.size) matchingSources.set(source.id, matches);
  }
  return groupSimilarNotices(
    entries.filter((entry) => entry.overview),
    (entry) => entry.overview!.overview,
    {
      sameCapture: (a, b) =>
        !!a.sourceId &&
        !!b.sourceId &&
        !!a.bounds &&
        !!b.bounds &&
        // Replacement photos retain a slot for navigation and have new pixels.
        !a.hash &&
        !b.hash &&
        !a.adjusted &&
        !b.adjusted &&
        (matchingSources.get(a.sourceId)?.has(b.sourceId) === true ||
          matchingSources.get(b.sourceId)?.has(a.sourceId) === true) &&
        samePosterRegion(a.bounds, b.bounds),
      ocrText: (entry) => entry.ocrText,
      fallbackOcrText: includeFallback
        ? (entry) => entry.paddleOcrText
        : undefined,
    },
  );
}

const gridSize = 8;
type Layout = { aspect: number; pixels: Uint8ClampedArray };

async function posterLayout(file: File): Promise<Layout | undefined> {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = gridSize;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return undefined;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, gridSize, gridSize);
    const pixels = context.getImageData(0, 0, gridSize, gridSize).data;
    const brightness = Array.from({ length: gridSize ** 2 }, (_, index) => {
      const offset = index * 4;
      return (pixels[offset] + pixels[offset + 1] + pixels[offset + 2]) / 3;
    });
    if (Math.max(...brightness) - Math.min(...brightness) < 24)
      return undefined;
    return {
      aspect: image.width / image.height,
      pixels,
    };
  } finally {
    image.close();
  }
}

function similarLayout(a: Layout | undefined, b: Layout | undefined) {
  if (
    !a ||
    !b ||
    Math.max(a.aspect, b.aspect) / Math.min(a.aspect, b.aspect) > 1.5
  )
    return false;
  let squaredDifference = 0;
  for (let i = 0; i < a.pixels.length; i += 4) {
    for (let channel = 0; channel < 3; channel++)
      squaredDifference += (a.pixels[i + channel] - b.pixels[i + channel]) ** 2;
  }
  return Math.sqrt(squaredDifference / (gridSize ** 2 * 3)) <= 35;
}

export async function candidatePosterFiles(
  groups: ReturnType<typeof groupInboxPosters>,
  attempted: WeakSet<File>,
  signal: AbortSignal,
) {
  const readings = groups.map(({ members }) =>
    members.map((entry) => ({
      file: entry.adjusted?.file ?? entry.file,
      grams: posterTextGrams(entry.ocrText),
      hangul: entry.ocrText?.match(/\p{Script=Hangul}/gu)?.length ?? 0,
    })),
  );
  const representatives = readings.map(
    (members) => [...members].sort((a, b) => b.hangul - a.hangul)[0].file,
  );
  if (representatives.every((file) => attempted.has(file))) return [];
  const layouts = new Map<File, Layout | undefined>();
  // Decode sequentially to limit temporary image memory on phones.
  for (const group of readings) {
    for (const { file } of group) {
      signal.throwIfAborted();
      try {
        layouts.set(file, await posterLayout(file));
      } catch (error) {
        console.warn('A poster preview could not be compared.', error);
      }
    }
  }
  const candidates = new Set<File>();
  for (const [index, group] of readings.entries()) {
    for (const [otherIndex, other] of readings.entries()) {
      if (otherIndex <= index) continue;
      if (
        group.some((a) =>
          other.some(
            (b) =>
              possiblePosterTextMatch(a.grams, b.grams) ||
              similarLayout(layouts.get(a.file), layouts.get(b.file)),
          ),
        )
      ) {
        candidates.add(representatives[index]);
        candidates.add(representatives[otherIndex]);
      }
    }
  }
  return [...candidates].filter((file) => !attempted.has(file));
}
