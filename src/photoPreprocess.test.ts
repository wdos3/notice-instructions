import { describe, expect, it } from 'vitest';
import {
  analyzePhotoEdges,
  preprocessingGeometry,
  type PhotoPreprocessing,
} from './photoPreprocess';

function page(angle = 0, blankTop = 45, mixed = false) {
  const width = 384,
    height = 384;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const radians =
        ((mixed && x > width / 2 ? -angle : angle) * Math.PI) / 180;
      const localX =
        (x - width / 2) * Math.cos(radians) +
        (y - height / 2) * Math.sin(radians) +
        width / 2;
      const localY =
        -(x - width / 2) * Math.sin(radians) +
        (y - height / 2) * Math.cos(radians) +
        height / 2;
      if (
        localX < 22 ||
        localX > width - 22 ||
        localY < blankTop ||
        localY > height - 35
      )
        continue;
      if ((localY - blankTop) % 35 < 3)
        data.fill(15, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  return { data, width, height };
}

describe('conservative local photo preprocessing', () => {
  it.each([-6, -3, 2.5, 6])(
    'corrects a known %s degree tilt without changing the source pixels',
    (angle) => {
      const input = page(angle),
        before = input.data.slice();
      const result = analyzePhotoEdges(input);
      expect(result.applied).toBe(true);
      expect(result.rotation).toBeCloseTo(-angle, 0);
      expect(result.lines).toBeGreaterThanOrEqual(3);
      expect(input.data).toEqual(before);
    },
  );
  it('trims an empty border while keeping all known printed marks', () => {
    const input = page(0, 100),
      plan = analyzePhotoEdges(input);
    expect(plan.applied).toBe(true);
    expect(plan.crop.top).toBeGreaterThan(0.1);
    let removedMarks = 0;
    for (let y = 0; y < input.height; y++)
      for (let x = 0; x < input.width; x++) {
        if (input.data[(y * input.width + x) * 4] > 20) continue;
        if (
          x / input.width < plan.crop.left ||
          x / input.width > plan.crop.right ||
          y / input.height < plan.crop.top ||
          y / input.height > plan.crop.bottom
        )
          removedMarks++;
      }
    expect(removedMarks).toBe(0);
  });
  it.each([0, 245])(
    'retains small and faint marks near the photo boundary (%s)',
    (value) => {
      const input = page(0, 100);
      for (let y = 6; y < 20; y++)
        for (let x = 1; x < 6; x++)
          input.data.fill(
            value,
            (y * input.width + x) * 4,
            (y * input.width + x) * 4 + 3,
          );
      const plan = analyzePhotoEdges(input);
      expect(plan.crop.top).toBe(0);
      expect(plan.crop.left).toBe(0);
    },
  );
  it('keeps the original geometry when poster edges disagree', () => {
    const result = analyzePhotoEdges(page(6, 45, true));
    expect(result.applied).toBe(false);
    expect(result.rotation).toBe(0);
    expect(result.crop).toEqual({ left: 0, top: 0, right: 1, bottom: 1 });
  });
  it('keeps blank and textureless images unchanged', () => {
    const result = analyzePhotoEdges({
      data: new Uint8ClampedArray(128 * 128 * 4).fill(245),
      width: 128,
      height: 128,
    });
    expect(result.applied).toBe(false);
  });
  it('renders a clear empty-border crop at its retained size', () => {
    const plan: PhotoPreprocessing = {
      applied: true,
      crop: { left: 0.1, top: 0.2, right: 0.9, bottom: 0.85 },
      rotation: 0,
      lines: 5,
      agreement: 1,
      reason: 'test',
    };
    const geometry = preprocessingGeometry(1000, 800, 400, plan);
    expect(geometry.width).toBe(400);
    expect(geometry.height).toBe(260);
    const [a, b, c, d, e, f] = geometry.pixels;
    expect(a * 100 + c * 160 + e).toBeCloseTo(0);
    expect(b * 100 + d * 160 + f).toBeCloseTo(0);
    expect(a * 900 + c * 680 + e).toBeCloseTo(400);
    expect(b * 900 + d * 680 + f).toBeCloseTo(260);
  });
  it.each([-6, 6])(
    'expands the output to preserve every corner at %s degrees',
    (rotation) => {
      const plan: PhotoPreprocessing = {
        applied: true,
        crop: { left: 0, top: 0, right: 1, bottom: 1 },
        rotation,
        lines: 5,
        agreement: 1,
        reason: 'test',
      };
      const geometry = preprocessingGeometry(1200, 800, 800, plan);
      const [a, b, c, d, e, f] = geometry.pixels;
      for (const [x, y] of [
        [0, 0],
        [1200, 0],
        [1200, 800],
        [0, 800],
      ]) {
        expect(a * x + c * y + e).toBeGreaterThanOrEqual(-1e-8);
        expect(a * x + c * y + e).toBeLessThanOrEqual(geometry.width + 1e-8);
        expect(b * x + d * y + f).toBeGreaterThanOrEqual(-1e-8);
        expect(b * x + d * y + f).toBeLessThanOrEqual(geometry.height + 1e-8);
      }
    },
  );
});
