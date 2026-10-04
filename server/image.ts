import sharp from 'sharp';
import { AppError } from './errors.js';
import type { AppConfig } from './config.js';

export interface ValidatedImage {
  bytes: Buffer;
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  width: number;
  height: number;
}

function signatureMime(bytes: Buffer): ValidatedImage['mime'] | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  )
    return 'image/jpeg';
  if (
    bytes.length >= 8 &&
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png';
  if (
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  )
    return 'image/webp';
  return null;
}

export async function validateImage(
  file: { buffer: Buffer; mimetype: string } | undefined,
  config: Pick<AppConfig, 'maxImageBytes' | 'maxImagePixels'>,
): Promise<ValidatedImage> {
  if (!file || !file.buffer.length)
    throw new AppError(
      'IMAGE_REQUIRED',
      'Choose a JPG, PNG, or WEBP image first.',
      400,
    );
  if (file.buffer.length > config.maxImageBytes)
    throw new AppError(
      'IMAGE_TOO_LARGE',
      'This image is too large. Choose a smaller file or lower your photo resolution.',
      413,
    );
  const mime = signatureMime(file.buffer);
  if (!mime || mime !== file.mimetype) {
    throw new AppError(
      'UNSUPPORTED_IMAGE',
      'Upload a real JPG, PNG, or WEBP image. The file type and its contents must match.',
      415,
    );
  }
  try {
    const image = sharp(file.buffer, {
      limitInputPixels: config.maxImagePixels,
      failOn: 'warning',
    });
    const metadata = await image.metadata();
    const expectedFormat =
      mime === 'image/jpeg' ? 'jpeg' : mime.slice('image/'.length);
    if (
      metadata.format !== expectedFormat ||
      !metadata.width ||
      !metadata.height ||
      (metadata.pages ?? 1) > 1
    ) {
      throw new AppError(
        'INVALID_IMAGE',
        'This image could not be read. Upload a single, still photograph of the notice.',
        400,
      );
    }
    if (metadata.width * metadata.height > config.maxImagePixels) {
      throw new AppError(
        'IMAGE_TOO_LARGE',
        'This photo has too many pixels. Use a lower-resolution photo.',
        413,
      );
    }
    // Decode the whole image to reject truncated/corrupt data before spending API credits.
    await image.stats();
    return {
      bytes: file.buffer,
      mime,
      width: metadata.width,
      height: metadata.height,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    const pixelLimit =
      error instanceof Error && /pixel limit/i.test(error.message);
    throw new AppError(
      pixelLimit ? 'IMAGE_TOO_LARGE' : 'INVALID_IMAGE',
      pixelLimit
        ? 'This photo has too many pixels. Use a lower-resolution photo.'
        : 'This image is damaged or could not be decoded. Try another JPG, PNG, or WEBP photo.',
      pixelLimit ? 413 : 400,
      { cause: error },
    );
  }
}
