// Leave room for multipart fields under the host's 4.5 MB request limit.
export const MAX_UPLOAD_BYTES = 4_000_000;
const MIN_LONG_EDGE = 2400;
const MAX_PIXELS = 60_000_000;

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
