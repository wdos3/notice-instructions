import { describe, expect, it } from 'vitest';
import { normalizePosterScene, type PosterBounds } from './posters';
import { posterFixture } from '../tests/posterFixture';

function scene(bounds: PosterBounds) {
  const value = posterFixture().scene;
  value.posters[0].bounds = bounds;
  return value;
}

describe('qualifying poster regions', () => {
  it('rejects the recorded Microsoft Azure side strip while keeping its neighboring posters', () => {
    const value = posterFixture().scene;
    value.posters.push({
      ...value.posters[0],
      label: 'Partial Microsoft Azure notice at left edge',
      bounds: { left: 0, top: 0.537, right: 0.049, bottom: 0.929 },
      retake_reason: 'Most of this notice is outside the photo.',
    });
    const result = normalizePosterScene(value, { width: 3000, height: 4000 });
    expect(result.posters).toEqual([value.posters[0]]);
    expect(result.photo_retake_reason).toBeNull();
    expect(value.posters).toHaveLength(2);
  });

  it.each([
    { left: 0, top: 0.1, right: 0.06, bottom: 0.9 },
    { left: 0.94, top: 0.1, right: 1, bottom: 0.9 },
    { left: 0.1, top: 0, right: 0.9, bottom: 0.06 },
    { left: 0.1, top: 0.94, right: 0.9, bottom: 1 },
  ])('rejects narrow slivers on each photo edge: %j', (bounds) => {
    expect(
      normalizePosterScene(scene(bounds), { width: 1000, height: 1000 })
        .posters,
    ).toEqual([]);
  });

  it.each([
    { left: 0, top: 0.1, right: 0.4, bottom: 0.9 },
    { left: 0.3, top: 0.1, right: 0.36, bottom: 0.9 },
    { left: 0, top: 0, right: 1, bottom: 1 },
    { left: 0, top: 0.2, right: 0.1, bottom: 0.6 },
  ])(
    'retains mostly visible, interior, full-frame and ordinary partial posters: %j',
    (bounds) => {
      expect(
        normalizePosterScene(scene(bounds), { width: 1000, height: 1000 })
          .posters,
      ).toHaveLength(1);
    },
  );

  it('uses actual image proportions instead of normalized-coordinate aspect ratios', () => {
    const input = scene({ left: 0, top: 0.2, right: 0.08, bottom: 0.6 });
    expect(
      normalizePosterScene(input, { width: 4000, height: 1000 }).posters,
    ).toHaveLength(1);
    expect(
      normalizePosterScene(input, { width: 1000, height: 4000 }).posters,
    ).toHaveLength(0);
  });
});
