import type { PosterSceneResult } from '../shared/posters';

/** Synthetic single-poster scene for existing single-notice regressions. */
export const posterFixture = (): PosterSceneResult => ({
  scene: {
    posters: [
      {
        label: 'Notice',
        bounds: { left: 0, top: 0, right: 1, bottom: 1 },
        confidence: 0.99,
        retake_reason: null,
      },
    ],
    photo_retake_reason: null,
    more_posters: false,
  },
  timing_ms: 10,
});
