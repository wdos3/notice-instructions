export type PhotoPoint = { x: number; y: number };
export type PageCorners = [PhotoPoint, PhotoPoint, PhotoPoint, PhotoPoint];
export type PerspectiveTransform = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export function invertPerspective(
  m: PerspectiveTransform,
): PerspectiveTransform {
  const [a, b, c, d, e, f, g, h, i] = m;
  const determinant =
    a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-10)
    throw new Error('Invalid perspective transform.');
  return [
    e * i - f * h,
    c * h - b * i,
    b * f - c * e,
    f * g - d * i,
    a * i - c * g,
    c * d - a * f,
    d * h - e * g,
    b * g - a * h,
    a * e - b * d,
  ].map((value) => value / determinant) as PerspectiveTransform;
}

/** Maps a unit rectangle to the source page, in clockwise corner order. */
export function rectangleToPage([
  p0,
  p1,
  p2,
  p3,
]: PageCorners): PerspectiveTransform {
  const dx1 = p1.x - p2.x,
    dx2 = p3.x - p2.x,
    dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y,
    dy2 = p3.y - p2.y,
    dy3 = p0.y - p1.y + p2.y - p3.y;
  const determinant = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(determinant) < 1e-10) throw new Error('Invalid page corners.');
  const g = (dx3 * dy2 - dx2 * dy3) / determinant,
    h = (dx1 * dy3 - dx3 * dy1) / determinant;
  return [
    p1.x - p0.x + g * p1.x,
    p3.x - p0.x + h * p3.x,
    p0.x,
    p1.y - p0.y + g * p1.y,
    p3.y - p0.y + h * p3.y,
    p0.y,
    g,
    h,
    1,
  ];
}

/** Bilinear resampling changes geometry only; no text reconstruction or sharpening. */
export async function renderPagePerspective(
  source: HTMLCanvasElement,
  corners: PageCorners,
  signal?: AbortSignal,
) {
  const input = source.getContext('2d')!;
  const pixels = input.getImageData(0, 0, source.width, source.height);
  const length = (a: number, b: number) =>
    Math.hypot(
      (corners[a].x - corners[b].x) * source.width,
      (corners[a].y - corners[b].y) * source.height,
    );
  const output = document.createElement('canvas');
  const width = (length(0, 1) + length(2, 3)) / 2,
    height = (length(1, 2) + length(3, 0)) / 2;
  const scale = Math.min(
    1,
    Math.max(source.width, source.height) / Math.max(width, height),
  );
  output.width = Math.max(1, Math.ceil(width * scale - 1e-9));
  output.height = Math.max(1, Math.ceil(height * scale - 1e-9));
  const context = output.getContext('2d');
  if (!context) throw new Error('This browser could not straighten the page.');
  const image = context.createImageData(output.width, output.height),
    m = rectangleToPage(corners);
  for (let y = 0; y < output.height; y++) {
    if (y % 32 === 0) {
      signal?.throwIfAborted();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    const v = (y + 0.5) / output.height;
    for (let x = 0; x < output.width; x++) {
      const u = (x + 0.5) / output.width,
        denominator = m[6] * u + m[7] * v + m[8];
      const sx = Math.max(
        0,
        Math.min(
          source.width - 1,
          ((m[0] * u + m[1] * v + m[2]) / denominator) * source.width - 0.5,
        ),
      );
      const sy = Math.max(
        0,
        Math.min(
          source.height - 1,
          ((m[3] * u + m[4] * v + m[5]) / denominator) * source.height - 0.5,
        ),
      );
      const x0 = Math.floor(sx),
        y0 = Math.floor(sy),
        x1 = Math.min(x0 + 1, source.width - 1),
        y1 = Math.min(y0 + 1, source.height - 1),
        fx = sx - x0,
        fy = sy - y0;
      const target = (y * output.width + x) * 4;
      for (let channel = 0; channel < 3; channel++)
        image.data[target + channel] =
          (1 - fy) *
            ((1 - fx) * pixels.data[(y0 * source.width + x0) * 4 + channel] +
              fx * pixels.data[(y0 * source.width + x1) * 4 + channel]) +
          fy *
            ((1 - fx) * pixels.data[(y1 * source.width + x0) * 4 + channel] +
              fx * pixels.data[(y1 * source.width + x1) * 4 + channel]);
      image.data[target + 3] = 255;
    }
  }
  signal?.throwIfAborted();
  context.putImageData(image, 0, 0);
  return { canvas: output, transform: invertPerspective(m) };
}
