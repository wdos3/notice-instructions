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
const posterPointSchema = z.strictObject({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});
// Clockwise from the top left, in the same upright image coordinates as bounds.
const posterOutlineSchema = z.tuple([
  posterPointSchema,
  posterPointSchema,
  posterPointSchema,
  posterPointSchema,
]);
export type PosterOutline = z.infer<typeof posterOutlineSchema>;
export const posterSceneSchema = z.strictObject({
  posters: z
    .array(
      z.strictObject({
        label: z.string().trim().min(1).max(120),
        bounds: posterBoundsSchema,
        outline: posterOutlineSchema.optional(),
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

export type PosterImageSize = { width: number; height: number };

/** Reject photo-edge slivers, not ordinary clipped posters or narrow interior flyers. */
function isEdgeFragment(bounds: PosterBounds, image: PosterImageSize) {
  const width = bounds.right - bounds.left;
  const height = bounds.bottom - bounds.top;
  const pixelWidth = width * image.width;
  const pixelHeight = height * image.height;
  const verticalEdge = bounds.left <= 0.01 || bounds.right >= 0.99;
  const horizontalEdge = bounds.top <= 0.01 || bounds.bottom >= 0.99;
  return (
    (verticalEdge && width <= 0.1 && pixelHeight / pixelWidth >= 5) ||
    (horizontalEdge && height <= 0.1 && pixelWidth / pixelHeight >= 5)
  );
}

export function normalizePosterScene(input: unknown, image?: PosterImageSize) {
  const scene = posterSceneSchema.parse(input);
  for (const poster of scene.posters) {
    const { left, top, right, bottom } = poster.bounds;
    if (right <= left || bottom <= top)
      throw new Error('A detected poster has invalid boundaries.');
  }
  if (image)
    scene.posters = scene.posters.filter(
      (poster) => !isEdgeFragment(poster.bounds, image),
    );
  if (!scene.posters.length && !scene.photo_retake_reason)
    scene.photo_retake_reason =
      'No separate poster could be identified. Try a closer photo of one notice.';
  return scene;
}
