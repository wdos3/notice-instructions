import type {
  PosterBounds,
  PosterImageSize,
  PosterOutline,
} from '../shared/posters.js';

type GrayscaleImage = PosterImageSize & { data: Uint8Array };
type EdgeLine = { slope: number; intercept: number };
type FittedSide = { bound: number; line?: EdgeLine };

const SAMPLE_COUNT = 40;
const EDGE_CONTRAST = 14;
const EDGE_PROBE = 2;

function intersection(horizontal: EdgeLine, vertical: EdgeLine) {
  const x =
    (vertical.intercept + vertical.slope * horizontal.intercept) /
    (1 - vertical.slope * horizontal.slope);
  return { x, y: horizontal.slope * x + horizontal.intercept };
}

function refineSide(
  image: GrayscaleImage,
  bounds: PosterBounds,
  side: keyof PosterBounds,
  adjacent: FittedSide[] = [],
): FittedSide {
  const horizontal = side === 'top' || side === 'bottom';
  const farSide = side === 'right' || side === 'bottom';
  const limit = horizontal ? image.height : image.width;
  const alongSize = horizontal ? image.width : image.height;
  const start = (horizontal ? bounds.left : bounds.top) * alongSize;
  const end = (horizontal ? bounds.right : bounds.bottom) * alongSize;
  const span = end - start;
  const estimate = bounds[side] * limit;
  // A small search around the estimated edge avoids interior panel borders.
  const depth = horizontal
    ? bounds.bottom - bounds.top
    : bounds.right - bounds.left;
  const radius = depth * limit * 0.11;
  if (span < SAMPLE_COUNT || radius < 4) return { bound: bounds[side] };

  const sample = horizontal
    ? (alongPx: number, acrossPx: number) =>
        image.data[acrossPx * image.width + alongPx]
    : (alongPx: number, acrossPx: number) =>
        image.data[alongPx * image.width + acrossPx];
  const positions = Array.from({ length: SAMPLE_COUNT }, (_, index) => {
    // Skip the corners, where skew, tape and overlapping sheets can hide the edge.
    const fraction = 0.12 + (0.76 * index) / (SAMPLE_COUNT - 1);
    return {
      pixel: Math.floor(start + span * fraction),
      offset: fraction - 0.5,
    };
  });
  const cornerSupport = (line: EdgeLine, guide: EdgeLine) => {
    const corner = horizontal
      ? intersection(line, guide)
      : intersection(guide, line);
    const cornerPx = (horizontal ? corner.y : corner.x) * limit;
    const contrast = (offset: number) => {
      const acrossPx = Math.round(cornerPx + offset);
      const alongPx = Math.round(
        (guide.slope * (acrossPx / limit) + guide.intercept) * alongSize,
      );
      if (
        acrossPx < 0 ||
        acrossPx >= limit ||
        alongPx < EDGE_PROBE ||
        alongPx >= alongSize - EDGE_PROBE
      )
        return 0;
      return Math.min(
        45,
        Math.abs(
          sample(alongPx + EDGE_PROBE, acrossPx) -
            sample(alongPx - EDGE_PROBE, acrossPx),
        ),
      );
    };
    const direction = farSide ? -1 : 1;
    // A paper edge should terminate at the adjacent edge. Long board seams
    // can score highly along a side but lack this corner evidence.
    const support = [4, 8, 12].reduce(
      (sum, offset) =>
        sum + contrast(offset * direction) - contrast(-offset * direction),
      0,
    );
    return Math.max(0, support / 3);
  };

  let best: FittedSide = { bound: bounds[side] };
  let bestScore = 0;
  const maxTilt = Math.floor((span * 0.16) / 3) * 3;
  for (let tilt = -maxTilt; tilt <= maxTilt; tilt += 3) {
    const halfTilt = Math.abs(tilt) / 2;
    // Score lines by their outermost point so the result encloses slanted paper.
    for (
      let outer = Math.ceil(Math.max(0, estimate - radius));
      outer <= Math.min(limit, estimate + radius);
      outer++
    ) {
      const center = outer + (farSide ? -halfTilt : halfTilt);
      let brightens = 0;
      let darkens = 0;
      let brightening = 0;
      let darkening = 0;
      for (const { pixel, offset } of positions) {
        const acrossPx = Math.round(center + offset * tilt);
        if (acrossPx < EDGE_PROBE || acrossPx >= limit - EDGE_PROBE) continue;
        const change =
          sample(pixel, acrossPx + EDGE_PROBE) -
          sample(pixel, acrossPx - EDGE_PROBE);
        if (change >= EDGE_CONTRAST) {
          brightens++;
          brightening += Math.min(change, 45);
        } else if (change <= -EDGE_CONTRAST) {
          darkens++;
          darkening += Math.min(-change, 45);
        }
      }
      // A paper edge can change polarity as it crosses different backgrounds.
      // Require more support for mixed transitions to reject scattered artwork.
      const supported = Math.max(
        brightens >= SAMPLE_COUNT * 0.75 ? brightening : 0,
        darkens >= SAMPLE_COUNT * 0.75 ? darkening : 0,
        brightens + darkens >= SAMPLE_COUNT * 0.8
          ? (brightening + darkening) * 0.8
          : 0,
      );
      if (!supported) continue;
      const slope = (tilt * alongSize) / (span * limit);
      const line = {
        slope,
        intercept: center / limit - slope * ((start + end) / (2 * alongSize)),
      };
      const corners = adjacent.reduce(
        (sum, guide) =>
          sum + (guide.line ? cornerSupport(line, guide.line) : 0),
        0,
      );
      const score =
        supported / SAMPLE_COUNT -
        (Math.abs(outer - estimate) / radius) * 4 +
        corners * 0.24;
      if (score > bestScore) {
        bestScore = score;
        // One preview pixel of padding keeps antialiased paper edges in the crop.
        const padded = farSide
          ? Math.min(limit, outer + 1)
          : Math.max(0, outer - 1);
        best = { bound: padded / limit, line };
      }
    }
  }
  return best;
}

function boundedCorner(horizontal: FittedSide, vertical: FittedSide) {
  const { x, y } = intersection(
    horizontal.line ?? { slope: 0, intercept: horizontal.bound },
    vertical.line ?? { slope: 0, intercept: vertical.bound },
  );
  return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
}

/** Keep the crop rectangle and intersect the fitted sides for the photo overlay. */
export function refinePosterGeometry(
  bounds: PosterBounds,
  image: GrayscaleImage,
): { bounds: PosterBounds; outline?: PosterOutline } {
  const horizontal = [
    refineSide(image, bounds, 'top'),
    refineSide(image, bounds, 'bottom'),
  ];
  const left = refineSide(image, bounds, 'left', horizontal);
  const right = refineSide(image, bounds, 'right', horizontal);
  const top = refineSide(image, bounds, 'top', [left, right]);
  const bottom = refineSide(image, bounds, 'bottom', [left, right]);
  const refined = {
    left: left.bound,
    top: top.bound,
    right: right.bound,
    bottom: bottom.bound,
  };
  if (![left, top, right, bottom].some(({ line }) => line))
    return { bounds: refined };

  const outline: PosterOutline = [
    boundedCorner(top, left),
    boundedCorner(top, right),
    boundedCorner(bottom, right),
    boundedCorner(bottom, left),
  ];
  // Clamping off-image corners can collapse a side. Keep the rectangle in that case.
  const convex = outline.every((point, index) => {
    const next = outline[(index + 1) % 4];
    const following = outline[(index + 2) % 4];
    return (
      (next.x - point.x) * (following.y - next.y) -
        (next.y - point.y) * (following.x - next.x) >
      0
    );
  });
  return convex ? { bounds: refined, outline } : { bounds: refined };
}
