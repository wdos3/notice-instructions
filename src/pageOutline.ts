import {
  rectangleToPage,
  type PhotoPoint,
  type PageCorners,
} from './perspective';

function inside(point: PhotoPoint, corners: PageCorners) {
  return corners.every((corner, index) => {
    const next = corners[(index + 1) % 4];
    return (
      (next.x - corner.x) * (point.y - corner.y) -
        (next.y - corner.y) * (point.x - corner.x) >=
      0
    );
  });
}

/** A dominant light page on a uniform surround; ambiguous boards are deliberately excluded. */
export function findPageOutline(
  data: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): PageCorners | null {
  const eligible = new Uint8Array(width * height),
    visited = new Uint8Array(width * height);
  let eligibleCount = 0;
  for (let i = 0; i < eligible.length; i++) {
    const r = data[i * 4],
      g = data[i * 4 + 1],
      b = data[i * 4 + 2];
    eligible[i] =
      Math.min(r, g, b) >= 160 && Math.max(r, g, b) - Math.min(r, g, b) <= 55
        ? 1
        : 0;
    eligibleCount += eligible[i];
  }
  if (eligibleCount < width * height * 0.55 || eligibleCount === width * height)
    return null;
  const queue = new Uint32Array(width * height);
  let largest: Uint32Array = new Uint32Array(0);
  for (let start = 0; start < eligible.length; start++) {
    if (!eligible[start] || visited[start]) continue;
    let head = 0,
      tail = 1;
    queue[0] = start;
    visited[start] = 1;
    while (head < tail) {
      const index = queue[head++],
        x = index % width,
        y = Math.floor(index / width);
      for (const next of [
        x > 0 ? index - 1 : -1,
        x < width - 1 ? index + 1 : -1,
        y > 0 ? index - width : -1,
        y < height - 1 ? index + width : -1,
      ]) {
        if (next < 0 || !eligible[next] || visited[next]) continue;
        visited[next] = 1;
        queue[tail++] = next;
      }
    }
    if (tail > largest.length) largest = queue.slice(0, tail);
  }
  if (largest.length < width * height * 0.55) return null;
  const rowLeft = new Int32Array(height).fill(width),
    rowRight = new Int32Array(height).fill(-1);
  for (const index of largest) {
    const x = index % width,
      y = Math.floor(index / width);
    rowLeft[y] = Math.min(rowLeft[y], x);
    rowRight[y] = Math.max(rowRight[y], x);
  }
  const boundary: PhotoPoint[] = [];
  for (let y = 0; y < height; y++)
    if (rowRight[y] >= 0)
      boundary.push({ x: rowLeft[y], y }, { x: rowRight[y], y });
  if (
    boundary.some(
      (p) =>
        p.x < width * 0.025 ||
        p.x > width * 0.975 ||
        p.y < height * 0.025 ||
        p.y > height * 0.975,
    )
  )
    return null;
  const extreme = (score: (point: PhotoPoint) => number) =>
    boundary.reduce((best, p) => (score(p) < score(best) ? p : best));
  const corners: PageCorners = [
    extreme((p) => p.x + p.y),
    extreme((p) => p.y - p.x),
    extreme((p) => -p.x - p.y),
    extreme((p) => p.x - p.y),
  ];
  if (new Set(corners.map((p) => `${p.x},${p.y}`)).size !== 4) return null;
  const tolerance = Math.max(2, Math.hypot(width, height) * 0.008);
  const distance = (p: PhotoPoint, a: PhotoPoint, b: PhotoPoint) => {
    const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const t = Math.max(
      0,
      Math.min(
        1,
        ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length,
      ),
    );
    return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
  };
  if (
    boundary.some(
      (p) =>
        Math.min(
          ...corners.map((a, i) => distance(p, a, corners[(i + 1) % 4])),
        ) > tolerance,
    )
  )
    return null;
  if (
    !corners.every(
      (p, i) =>
        inside(p, corners) &&
        distance(p, corners[(i + 1) % 4], corners[(i + 2) % 4]) >
          Math.min(width, height) * 0.3,
    )
  )
    return null;
  const matrix = rectangleToPage(corners);
  const padded = [
    [-0.02, -0.02],
    [1.02, -0.02],
    [1.02, 1.02],
    [-0.02, 1.02],
  ].map(([u, v]) => {
    const denominator = matrix[6] * u + matrix[7] * v + matrix[8];
    return {
      x: Math.max(
        0,
        Math.min(
          width - 1,
          (matrix[0] * u + matrix[1] * v + matrix[2]) / denominator,
        ),
      ),
      y: Math.max(
        0,
        Math.min(
          height - 1,
          (matrix[3] * u + matrix[4] * v + matrix[5]) / denominator,
        ),
      ),
    };
  }) as PageCorners;
  if (corners.some((point) => !inside(point, padded))) return null;
  // Any contrasting mark outside the page could be another notice or caption.
  // Do not discard it simply because the page is the largest component.
  const minimum = [255, 255, 255],
    maximum = [0, 0, 0];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (inside({ x, y }, padded)) continue;
      for (let channel = 0; channel < 3; channel++) {
        const value = data[(y * width + x) * 4 + channel];
        minimum[channel] = Math.min(minimum[channel], value);
        maximum[channel] = Math.max(maximum[channel], value);
        if (maximum[channel] - minimum[channel] >= 8) return null;
      }
    }
  return padded.map((p) => ({
    x: p.x / width,
    y: p.y / height,
  })) as PageCorners;
}
