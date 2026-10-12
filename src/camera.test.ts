// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cameraError, captureCameraPhoto, stopCamera } from './camera';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function video(width = 2560, height = 1920) {
  const element = document.createElement('video');
  Object.defineProperties(element, {
    videoWidth: { value: width },
    videoHeight: { value: height },
  });
  return element;
}

describe('camera image fidelity', () => {
  it('uses the original still-photo bytes when supported, rather than a lower-resolution video frame', async () => {
    const photo = new Blob(['sensor photo'], { type: 'image/jpeg' });
    const takePhoto = vi.fn().mockResolvedValue(photo);
    const constructor = vi.fn();
    vi.stubGlobal(
      'ImageCapture',
      class {
        constructor(track: MediaStreamTrack) {
          constructor(track);
        }
        takePhoto = takePhoto;
      },
    );
    const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    const track = {} as MediaStreamTrack;
    const result = await captureCameraPhoto(video(640, 480), track);
    expect(constructor).toHaveBeenCalledWith(track);
    expect(takePhoto).toHaveBeenCalledOnce();
    expect(result.file.size).toBe(photo.size);
    expect(result.file.type).toBe('image/jpeg');
    expect(result.fromVideo).toBe(false);
    expect(canvas).not.toHaveBeenCalled();
  });

  it('preserves every negotiated video pixel and the complete frame in the JPEG fallback', async () => {
    vi.stubGlobal('ImageCapture', undefined);
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    const encode = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation(function (
        this: HTMLCanvasElement,
        callback,
        type,
        quality,
      ) {
        expect(this.width).toBe(4096);
        expect(this.height).toBe(3072);
        expect(type).toBe('image/jpeg');
        expect(quality).toBe(0.95);
        callback(new Blob(['full frame'], { type: 'image/jpeg' }));
      });
    const element = video(4096, 3072);
    const result = await captureCameraPhoto(element, {} as MediaStreamTrack);
    expect(drawImage).toHaveBeenCalledWith(element, 0, 0, 4096, 3072);
    expect(encode).toHaveBeenCalledOnce();
    expect(result.fromVideo).toBe(true);
  });

  it('identifies the fallback when a browser exposes still capture but its driver rejects it', async () => {
    vi.stubGlobal(
      'ImageCapture',
      class {
        takePhoto = vi
          .fn()
          .mockRejectedValue(
            new DOMException('Unsupported', 'NotSupportedError'),
          );
      },
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      (callback) => callback(new Blob(['fallback'], { type: 'image/jpeg' })),
    );
    expect(
      (await captureCameraPhoto(video(), {} as MediaStreamTrack)).fromVideo,
    ).toBe(true);
  });

  it('rejects missing image dimensions and failed image encoding clearly', async () => {
    vi.stubGlobal('ImageCapture', undefined);
    await expect(
      captureCameraPhoto(video(0, 0), {} as MediaStreamTrack),
    ).rejects.toThrow('not ready');
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      (callback) => callback(null),
    );
    await expect(
      captureCameraPhoto(video(), {} as MediaStreamTrack),
    ).rejects.toThrow('could not be captured');
  });

  it('stops all tracks and gives useful permission, device and hardware error messages', () => {
    const stops = [vi.fn(), vi.fn()];
    stopCamera({
      getTracks: () => stops.map((stop) => ({ stop })),
    } as unknown as MediaStream);
    stops.forEach((stop) => expect(stop).toHaveBeenCalledOnce());
    expect(
      cameraError(new DOMException('Denied', 'NotAllowedError')),
    ).toContain('browser settings');
    expect(
      cameraError(new DOMException('No device', 'NotFoundError')),
    ).toContain('No available camera');
    expect(cameraError(new DOMException('Busy', 'NotReadableError'))).toContain(
      'Close other apps',
    );
  });
});
