import { z } from 'zod';

export const MAX_PHOTOS = 3;
export const MAX_POSTERS_PER_PHOTO = 12;
// Fractions of the upright image, not the encoded file's EXIF dimensions.
export const posterBoundsSchema = z.strictObject({
  left: z.number().min(0).max(1),
  top: z.number().min(0).max(1),
  right: z.number().min(0).max(1),
  bottom: z.number().min(0).max(1),
});
export type PosterBounds = z.infer<typeof posterBoundsSchema>;
export const posterSceneSchema = z.strictObject({
  posters: z
    .array(
      z.strictObject({
        label: z.string().trim().min(1).max(120),
        bounds: posterBoundsSchema,
        confidence: z.number().min(0).max(1),
        retake_reason: z.string().trim().min(1).max(240).nullable(),
      }),
    )
    .max(MAX_POSTERS_PER_PHOTO),
  photo_retake_reason: z.string().trim().min(1).max(240).nullable(),
  more_posters: z.boolean(),
});
export const posterSceneResultSchema = z.strictObject({
  scene: posterSceneSchema,
  timing_ms: z.number().nonnegative(),
});
export type PosterSceneResult = z.infer<typeof posterSceneResultSchema>;

export function normalizePosterScene(input: unknown) {
  const scene = posterSceneSchema.parse(input);
  for (const poster of scene.posters) {
    const { left, top, right, bottom } = poster.bounds;
    if (right <= left || bottom <= top)
      throw new Error('A detected poster has invalid boundaries.');
    if (poster.confidence <= 0.95 && !poster.retake_reason)
      poster.retake_reason =
        'The poster boundaries could not be identified confidently. Take a closer photo of this poster.';
  }
  if (!scene.posters.length && !scene.photo_retake_reason)
    scene.photo_retake_reason =
      'No separate poster could be identified. Take a closer photo with all poster edges visible.';
  return scene;
}
