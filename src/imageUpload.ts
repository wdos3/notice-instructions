// Leave room for multipart fields under the host's 4.5 MB request limit.
import { posterBoundsSchema, type PosterBounds } from '../shared/posters';

export const MAX_UPLOAD_BYTES = 4_000_000;
const MIN_LONG_EDGE = 2400;
const MAX_PIXELS = 60_000_000;

async function resizedJpeg(
  file: File,
  maxEdge: number,
  quality: number,
  signal?: AbortSignal,
): Promise<Blob> {
  signal?.throwIfAborted();
  const url = URL.createObjectURL(file);
  const photo = new Image();
  try {
    photo.src = url;
    await photo.decode();
    signal?.throwIfAborted();
    if (
      !photo.naturalWidth ||
      !photo.naturalHeight ||
      photo.naturalWidth * photo.naturalHeight > MAX_PIXELS
    )
      throw new Error(
        'This image is too large to open. Choose a smaller photo.',
      );
    const scale = Math.min(
      1,
      maxEdge / Math.max(photo.naturalWidth, photo.naturalHeight),
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context)
      throw new Error('This browser could not prepare a photo preview.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(photo, 0, 0, canvas.width, canvas.height);
    const result = await encodeJpeg(canvas, quality);
    signal?.throwIfAborted();
    return result;
  } finally {
    photo.src = '';
    URL.revokeObjectURL(url);
  }
}

/** Keep a collection's thumbnails small without replacing its original files. */
export function createImagePreview(file: File): Promise<Blob> {
  return resizedJpeg(file, 320, 0.8);
}

export async function preparePosterUpload(
  file: File,
  signal: AbortSignal,
): Promise<File> {
  const blob = await resizedJpeg(file, 2400, 0.9, signal);
  if (blob.size > MAX_UPLOAD_BYTES)
    throw new Error(
      'This photo is too large to separate clearly. Take a closer photo.',
    );
  return new File([blob], 'posters.jpg', { type: 'image/jpeg' });
}

/** HTMLImageElement decodes EXIF orientation; use the same upright axes as detection. */
export async function cropPoster(
  file: File,
  input: PosterBounds,
  index: number,
  signal: AbortSignal,
): Promise<File> {
  const bounds = posterBoundsSchema.parse(input);
  if (bounds.right <= bounds.left || bounds.bottom <= bounds.top)
    throw new Error('Invalid poster boundaries.');
  signal.throwIfAborted();
  if (
    bounds.left === 0 &&
    bounds.top === 0 &&
    bounds.right === 1 &&
    bounds.bottom === 1
  )
    return file;
  const url = URL.createObjectURL(file);
  const photo = new Image();
  try {
    photo.src = url;
    await photo.decode();
    signal.throwIfAborted();
    if (
      !photo.naturalWidth ||
      !photo.naturalHeight ||
      photo.naturalWidth * photo.naturalHeight > MAX_PIXELS
    )
      throw new Error('This photo is too large to crop. Take a closer photo.');
    const left = Math.floor(bounds.left * photo.naturalWidth);
    const top = Math.floor(bounds.top * photo.naturalHeight);
    const width = Math.ceil(bounds.right * photo.naturalWidth) - left;
    const height = Math.ceil(bounds.bottom * photo.naturalHeight) - top;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not crop the poster.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.drawImage(photo, left, top, width, height, 0, 0, width, height);
    const blob = await encodeJpeg(canvas, 0.94);
    signal.throwIfAborted();
    return new File(
      [blob],
      `${file.name.replace(/\.[^.]+$/, '')}-poster-${index + 1}.jpg`,
      { type: 'image/jpeg', lastModified: file.lastModified },
    );
  } finally {
    photo.src = '';
    URL.revokeObjectURL(url);
  }
}

/** Send a small first-pass copy; the full-reading upload remains independent. */
export async function prepareOverviewUpload(
  file: File,
  signal: AbortSignal,
): Promise<File> {
  const blob = await resizedJpeg(file, 1800, 0.85, signal);
  if (blob.size > MAX_UPLOAD_BYTES)
    throw new Error(
      'This overview photo is too large to send. Crop closer to the notice.',
    );
  return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}-overview.jpg`, {
    type: 'image/jpeg',
    lastModified: file.lastModified,
  });
}

function checkCancelled(signal: AbortSignal) {
  signal.throwIfAborted();
}

function encodeJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else
          reject(
            new Error('This photo could not be prepared. Try another image.'),
          );
      },
      'image/jpeg',
      quality,
    );
  });
}

/** Preserve smaller originals; prepare larger phone photos locally before upload. */
export async function prepareImageUpload(
  file: File,
  signal: AbortSignal,
): Promise<File> {
  checkCancelled(signal);
  if (file.size <= MAX_UPLOAD_BYTES) return file;
  const url = URL.createObjectURL(file);
  const photo = new Image();
  try {
    photo.src = url;
    await photo.decode();
    checkCancelled(signal);
    const width = photo.naturalWidth;
    const height = photo.naturalHeight;
    if (!width || !height || width * height > MAX_PIXELS) {
      throw new Error(
        'This photo is too large to open. Choose a smaller image.',
      );
    }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context)
      throw new Error(
        'This browser could not prepare the photo. Try another browser.',
      );
    const originalLongEdge = Math.max(width, height);
    let scale = 1;
    while (true) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(photo, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.94, 0.88, 0.8, 0.72]) {
        checkCancelled(signal);
        const blob = await encodeJpeg(canvas, quality);
        checkCancelled(signal);
        if (blob.size <= MAX_UPLOAD_BYTES) {
          return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}.jpg`, {
            type: 'image/jpeg',
            lastModified: file.lastModified,
          });
        }
      }
      // Avoid destroying small text just to squeeze an image through the host.
      const minScale = Math.min(1, MIN_LONG_EDGE / originalLongEdge);
      if (scale <= minScale) break;
      scale = Math.max(minScale, scale * 0.85);
    }
    throw new Error(
      'This photo is too large to upload clearly. Crop closer to the notice and try again.',
    );
  } catch (error) {
    checkCancelled(signal);
    if (error instanceof DOMException) {
      throw new Error(
        'This photo could not be opened. Try a JPG, PNG, or WEBP image.',
      );
    }
    throw error;
  } finally {
    URL.revokeObjectURL(url);
  }
}
