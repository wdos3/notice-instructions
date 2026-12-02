import type { PosterBounds } from '../shared/posters';

const edge = 256;
const tile = 16;

export type PhotoSignature = {
  aspect: number;
  pixels: Uint8ClampedArray;
};

function drawSquare(image: CanvasImageSource, size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d', {
    willReadFrequently: size === edge,
  });
  if (!context) return;
  context.fillStyle = '#fff';
  context.fillRect(0, 0, size, size);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, size, size);
  return { canvas, context };
}

export function samplePhoto(
  image: HTMLImageElement,
): PhotoSignature | undefined {
  const shortEdge = Math.min(image.naturalWidth, image.naturalHeight);
  if (shortEdge < 64) return;
  // A large one-step reduction can sample sharp text differently after a tiny
  // resize. Averaging successive smaller images preserves the same structure.
  let source: CanvasImageSource = image;
  for (const size of [edge * 4, edge * 2]) {
    if (shortEdge < size) continue;
    const preview = drawSquare(source, size);
    if (!preview) return;
    source = preview.canvas;
  }
  const sample = drawSquare(source, edge);
  if (!sample) return;
  const pixels = sample.context.getImageData(0, 0, edge, edge).data;
  let lightest = 0;
  let darkest = 255;
  for (let i = 0; i < pixels.length; i += 4) {
    const brightness = (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
    lightest = Math.max(lightest, brightness);
    darkest = Math.min(darkest, brightness);
  }
  if (lightest - darkest < 24) return;
  return { aspect: image.naturalWidth / image.naturalHeight, pixels };
}

export function nearIdenticalPhotos(
  left: PhotoSignature,
  right: PhotoSignature,
) {
  if (
    Math.max(left.aspect, right.aspect) / Math.min(left.aspect, right.aspect) >
    1.03
  )
    return false;
  const a = left.pixels;
  const b = right.pixels;
  let total = 0;
  for (let top = 0; top < edge; top += tile) {
    for (let start = 0; start < edge; start += tile) {
      let difference = 0;
      for (let y = top; y < top + tile; y++) {
        let i = (y * edge + start) * 4;
        for (let x = 0; x < tile; x++, i += 4) {
          difference +=
            Math.abs(a[i] - b[i]) +
            Math.abs(a[i + 1] - b[i + 1]) +
            Math.abs(a[i + 2] - b[i + 2]);
        }
      }
      // Inspect each area so a large static background cannot hide a changed poster.
      if (difference > 9 * tile * tile * 3) return false;
      total += difference;
    }
  }
  return total <= 2.5 * edge * edge * 3;
}

/** Confirm the two detections cover the same region of a matched source photo. */
export function samePosterRegion(a: PosterBounds, b: PosterBounds) {
  const intersection =
    Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
    Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  const union =
    (a.right - a.left) * (a.bottom - a.top) +
    (b.right - b.left) * (b.bottom - b.top) -
    intersection;
  return union > 0 && intersection >= 0.8 * union;
}
