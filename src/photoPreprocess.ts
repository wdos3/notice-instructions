import type { PosterBounds } from '../shared/posters';
import { findPageOutline } from './pageOutline';
import {
  invertPerspective,
  type PageCorners,
  type PerspectiveTransform,
} from './perspective';

export const EDGE_ANALYSIS_SIZE = 768;
export type AffineTransform = [number, number, number, number, number, number];
export type PhotoTransform = AffineTransform | PerspectiveTransform;
export type PhotoPreprocessing = {
  applied: boolean;
  crop: PosterBounds;
  rotation: number;
  lines: number;
  agreement: number;
  reason: string;
  corners?: PageCorners;
};
const fullFrame = { left: 0, top: 0, right: 1, bottom: 1 };
type Line = { angle: number; center: number; votes: number };

/** Analyze a bounded preview, never OCR or reconstruct image content. */
export function analyzePhotoEdges({
  data,
  width,
  height,
}: {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}): PhotoPreprocessing {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 3 ||
    height < 3 ||
    Math.max(width, height) > EDGE_ANALYSIS_SIZE ||
    data.length !== width * height * 4
  )
    throw new Error('Invalid photo edge preview.');
  const corners = findPageOutline(data, width, height);
  if (corners)
    return {
      applied: true,
      corners,
      crop: {
        left: Math.min(...corners.map((p) => p.x)),
        top: Math.min(...corners.map((p) => p.y)),
        right: Math.max(...corners.map((p) => p.x)),
        bottom: Math.max(...corners.map((p) => p.y)),
      },
      rotation: 0,
      lines: 4,
      agreement: 1,
      reason: 'Cropped and corrected a clear four-corner page.',
    };
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++)
    gray[i] =
      (77 * data[i * 4] + 150 * data[i * 4 + 1] + 29 * data[i * 4 + 2]) >> 8;
  const horizontal: Array<[number, number]> = [];
  const rowEdges = new Uint16Array(height),
    columnEdges = new Uint16Array(width);
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx =
        -gray[i - width - 1] +
        gray[i - width + 1] -
        2 * gray[i - 1] +
        2 * gray[i + 1] -
        gray[i + width - 1] +
        gray[i + width + 1];
      const gy =
        -gray[i - width - 1] -
        2 * gray[i - width] -
        gray[i - width + 1] +
        gray[i + width - 1] +
        2 * gray[i + width] +
        gray[i + width + 1];
      if (Math.abs(gx) + Math.abs(gy) < 100) continue;
      rowEdges[y]++;
      columnEdges[x]++;
      if (Math.abs(gy) > 2 * Math.abs(gx)) horizontal.push([x, y]);
    }
  const unchanged = (
    reason: string,
    lines = 0,
    agreement = 0,
  ): PhotoPreprocessing => ({
    applied: false,
    crop: { ...fullFrame },
    rotation: 0,
    lines,
    agreement,
    reason,
  });
  if (horizontal.length < width) return unchanged('Too few clear page edges.');

  const candidates: Line[] = [];
  const radius = Math.ceil(Math.hypot(width, height));
  // A bounded Hough search covers ordinary phone tilt without loading a CV runtime.
  const sampleStep = Math.max(1, Math.ceil(horizontal.length / 40_000));
  const minimumVotes = Math.max(24, (width * 0.3) / sampleStep);
  for (let angle = -10; angle <= 10; angle += 0.25) {
    const radians = (angle * Math.PI) / 180,
      sine = Math.sin(radians),
      cosine = Math.cos(radians);
    const votes = new Uint16Array(radius * 2 + 1);
    for (let i = 0; i < horizontal.length; i += sampleStep) {
      const [x, y] = horizontal[i];
      votes[Math.round(y * cosine - x * sine) + radius]++;
    }
    for (let r = 2; r < votes.length - 2; r++) {
      if (
        votes[r] < minimumVotes ||
        votes[r] < votes[r - 1] ||
        votes[r] <= votes[r + 1] ||
        votes[r] < votes[r - 2] ||
        votes[r] < votes[r + 2]
      )
        continue;
      candidates.push({
        angle,
        center: (r - radius + (width / 2) * sine) / cosine,
        votes: votes[r] * sampleStep,
      });
    }
  }
  candidates.sort((a, b) => b.votes - a.votes);
  const lines: Line[] = [];
  for (const line of candidates) {
    if (
      line.center < 0 ||
      line.center > height ||
      lines.some(
        (other) =>
          Math.abs(other.center - line.center) < Math.max(8, height * 0.015) &&
          (Math.abs(other.angle - line.angle) < 1.5 ||
            line.votes < other.votes * 0.85),
      )
    )
      continue;
    lines.push(line);
    if (lines.length === 24) break;
  }
  if (lines.length < 3)
    return unchanged('Too few independent long edges.', lines.length);
  let group: Line[] = [];
  for (const line of lines) {
    const aligned = lines.filter(
      (other) => Math.abs(other.angle - line.angle) <= 0.75,
    );
    if (
      aligned.reduce((sum, item) => sum + item.votes, 0) >
      group.reduce((sum, item) => sum + item.votes, 0)
    )
      group = aligned;
  }
  const weight = group.reduce((sum, line) => sum + line.votes, 0);
  const agreement = weight / lines.reduce((sum, line) => sum + line.votes, 0);
  const span =
    Math.max(...group.map((line) => line.center)) -
    Math.min(...group.map((line) => line.center));
  if (group.length < 3 || span < height * 0.35 || agreement < 0.8)
    return unchanged(
      'Page edges do not agree across the photo.',
      lines.length,
      agreement,
    );
  const angle =
    group.reduce((sum, line) => sum + line.angle * line.votes, 0) / weight;
  if (Math.abs(angle) > 8)
    return unchanged(
      'The tilt is outside the conservative correction range.',
      lines.length,
      agreement,
    );

  // A border is removable only when it is both quiet and nearly uniform.
  // Keep a safety margin, and never crop more than a quarter of any side.
  const quiet = (index: number, vertical: boolean) => {
    const length = vertical ? height : width;
    if (
      (vertical ? columnEdges[index] : rowEdges[index]) >=
      Math.max(3, length * 0.008)
    )
      return false;
    let minimum = 255,
      maximum = 0;
    for (let j = 0; j < length; j++) {
      const value = gray[vertical ? j * width + index : index * width + j];
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
      if (maximum - minimum >= 8) return false;
    }
    return true;
  };
  const trim = (vertical: boolean, reverse: boolean) => {
    const length = vertical ? width : height;
    let count = 0;
    while (
      count < length * 0.25 &&
      quiet(reverse ? length - 1 - count : count, vertical)
    )
      count++;
    return count >= length * 0.05
      ? Math.max(0, count - Math.ceil(length * 0.03)) / length
      : 0;
  };
  const crop = {
    left: trim(true, false),
    top: trim(false, false),
    right: 1 - trim(true, true),
    bottom: 1 - trim(false, true),
  };
  if ((crop.right - crop.left) * (crop.bottom - crop.top) < 0.5)
    Object.assign(crop, fullFrame);
  const rotation = Math.abs(angle) >= 0.4 ? -angle : 0;
  const cropped = Boolean(
    crop.left || crop.top || crop.right !== 1 || crop.bottom !== 1,
  );
  const applied = Boolean(rotation || cropped);
  return {
    applied,
    crop,
    rotation,
    lines: lines.length,
    agreement,
    reason: applied
      ? `${rotation ? 'Straightened consistent page edges. ' : ''}${cropped ? 'Trimmed a clearly empty border.' : ''}`.trim()
      : 'Already upright; no clear empty border to crop.',
  };
}

/** One rendering transform avoids a second resize/rotation interpolation. */
export function preprocessingGeometry(
  width: number,
  height: number,
  maxEdge: number,
  plan: PhotoPreprocessing,
) {
  const cropWidth = width * (plan.crop.right - plan.crop.left),
    cropHeight = height * (plan.crop.bottom - plan.crop.top);
  const radians = (plan.rotation * Math.PI) / 180,
    cosine = Math.cos(radians),
    sine = Math.sin(radians);
  const rotatedWidth =
    Math.abs(cosine) * cropWidth + Math.abs(sine) * cropHeight;
  const rotatedHeight =
    Math.abs(sine) * cropWidth + Math.abs(cosine) * cropHeight;
  const scale = Math.min(1, maxEdge / Math.max(rotatedWidth, rotatedHeight));
  const outputWidth = Math.max(1, Math.ceil(rotatedWidth * scale - 1e-9)),
    outputHeight = Math.max(1, Math.ceil(rotatedHeight * scale - 1e-9));
  const cx = (width * (plan.crop.left + plan.crop.right)) / 2,
    cy = (height * (plan.crop.top + plan.crop.bottom)) / 2;
  const pixels: AffineTransform = [
    scale * cosine,
    scale * sine,
    -scale * sine,
    scale * cosine,
    outputWidth / 2 - scale * (cosine * cx - sine * cy),
    outputHeight / 2 - scale * (sine * cx + cosine * cy),
  ];
  const normalized: AffineTransform = [
    (pixels[0] * width) / outputWidth,
    (pixels[1] * width) / outputHeight,
    (pixels[2] * height) / outputWidth,
    (pixels[3] * height) / outputHeight,
    pixels[4] / outputWidth,
    pixels[5] / outputHeight,
  ];
  return { width: outputWidth, height: outputHeight, pixels, normalized };
}

/** Detector bounds belong to the upload; crops must still use original upright pixels. */
export function boundsToOriginal(
  bounds: PosterBounds,
  transform: PhotoTransform,
): PosterBounds {
  const inverse = invertPerspective(
    transform.length === 6
      ? [
          transform[0],
          transform[2],
          transform[4],
          transform[1],
          transform[3],
          transform[5],
          0,
          0,
          1,
        ]
      : transform,
  );
  const corners = [
    [bounds.left, bounds.top],
    [bounds.right, bounds.top],
    [bounds.right, bounds.bottom],
    [bounds.left, bounds.bottom],
  ].map(([x, y]) => {
    const denominator = inverse[6] * x + inverse[7] * y + inverse[8];
    if (Math.abs(denominator) < 1e-10)
      throw new Error('Invalid photo transform.');
    return {
      x: (inverse[0] * x + inverse[1] * y + inverse[2]) / denominator,
      y: (inverse[3] * x + inverse[4] * y + inverse[5]) / denominator,
    };
  });
  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  const result = {
    left: clamp(Math.min(...corners.map((p) => p.x))),
    top: clamp(Math.min(...corners.map((p) => p.y))),
    right: clamp(Math.max(...corners.map((p) => p.x))),
    bottom: clamp(Math.max(...corners.map((p) => p.y))),
  };
  if (result.right <= result.left || result.bottom <= result.top)
    throw new Error('A detected poster lies outside the source photo.');
  return result;
}
