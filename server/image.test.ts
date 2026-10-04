import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { loadConfig } from './config';
import { validateImage } from './image';

const config = loadConfig({});
const sample = (format: 'jpeg' | 'png' | 'webp') =>
  sharp({
    create: { width: 32, height: 24, channels: 3, background: '#e5ebf3' },
  })
    .toFormat(format)
    .toBuffer();

describe('image validation', () => {
  it('accepts a 12-megapixel phone JPEG and preserves its original EXIF orientation and bytes', async () => {
    const buffer = await sharp({
      create: { width: 4000, height: 3000, channels: 3, background: '#c9d5df' },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    const result = await validateImage(
      { buffer, mimetype: 'image/jpeg' },
      config,
    );
    expect(result.width).toBe(4000);
    expect(result.height).toBe(3000);
    expect(result.bytes).toBe(buffer);
    expect((await sharp(result.bytes).metadata()).orientation).toBe(6);
  });
  it.each(['jpeg', 'png', 'webp'] as const)(
    'accepts and preserves a real %s image',
    async (format) => {
      const buffer = await sample(format);
      const result = await validateImage(
        { buffer, mimetype: `image/${format}` },
        config,
      );
      expect(result).toEqual({
        bytes: buffer,
        mime: `image/${format}`,
        width: 32,
        height: 24,
      });
      expect(result.bytes).toBe(buffer);
    },
  );
  it('requires an image and bounds original byte length', async () => {
    await expect(validateImage(undefined, config)).rejects.toMatchObject({
      code: 'IMAGE_REQUIRED',
      status: 400,
    });
    await expect(
      validateImage(
        { buffer: await sample('png'), mimetype: 'image/png' },
        { ...config, maxImageBytes: 10 },
      ),
    ).rejects.toMatchObject({ code: 'IMAGE_TOO_LARGE', status: 413 });
  });
  it('rejects spoofed contents, MIME mismatches, and unsupported formats', async () => {
    await expect(
      validateImage(
        {
          buffer: Buffer.from('<svg>not a photo</svg>'),
          mimetype: 'image/png',
        },
        config,
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_IMAGE', status: 415 });
    await expect(
      validateImage(
        { buffer: await sample('png'), mimetype: 'image/jpeg' },
        config,
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_IMAGE', status: 415 });
    await expect(
      validateImage(
        { buffer: await sample('png'), mimetype: 'application/octet-stream' },
        config,
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_IMAGE' });
  });
  it('rejects corruption after a valid signature and oversized decoded images', async () => {
    await expect(
      validateImage(
        {
          buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]),
          mimetype: 'image/jpeg',
        },
        config,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_IMAGE', status: 400 });
    await expect(
      validateImage(
        { buffer: await sample('png'), mimetype: 'image/png' },
        { ...config, maxImagePixels: 100 },
      ),
    ).rejects.toMatchObject({ code: 'IMAGE_TOO_LARGE', status: 413 });
  });
  it('rejects truncated compressed pixel data even when metadata remains readable', async () => {
    const buffer = await sharp({
      create: { width: 200, height: 200, channels: 3, background: 'red' },
    })
      .png()
      .toBuffer();
    await expect(
      validateImage(
        {
          buffer: buffer.subarray(0, Math.floor(buffer.length / 2)),
          mimetype: 'image/png',
        },
        config,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_IMAGE' });
  });
});
