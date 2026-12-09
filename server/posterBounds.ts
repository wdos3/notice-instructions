import type { PosterBounds, PosterImageSize } from '../shared/posters.js';

type GrayscaleImage = PosterImageSize & { data: Uint8Array };

const SAMPLE_COUNT = 40;
const EDGE_CONTRAST = 14;
const EDGE_PROBE = 2;

function refineSide(
  image: GrayscaleImage,
  bounds: PosterBounds,
  side: keyof PosterBounds,
) {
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
  if (span < SAMPLE_COUNT || radius < 4) return bounds[side];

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

  let best: number | undefined;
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
      // Require a coherent transition across most of the edge, not scattered text.
      const supported = Math.max(
        brightens >= SAMPLE_COUNT * 0.75 ? brightening : 0,
        darkens >= SAMPLE_COUNT * 0.75 ? darkening : 0,
      );
      const score =
        supported / SAMPLE_COUNT - (Math.abs(outer - estimate) / radius) * 4;
      if (score > bestScore) {
        bestScore = score;
        // One preview pixel of padding keeps antialiased paper edges in the crop.
        best = farSide ? Math.min(limit, outer + 1) : Math.max(0, outer - 1);
      }
    }
  }
  return best === undefined ? bounds[side] : best / limit;
}

/** Tighten the visible paper rectangle only where the photo supports a long edge. */
export function refinePosterBounds(
  bounds: PosterBounds,
  image: GrayscaleImage,
): PosterBounds {
  return {
    left: refineSide(image, bounds, 'left'),
    top: refineSide(image, bounds, 'top'),
    right: refineSide(image, bounds, 'right'),
    bottom: refineSide(image, bounds, 'bottom'),
  };
}
