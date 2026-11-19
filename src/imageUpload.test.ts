// @vitest-environment jsdom
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from 'vitest';
import {
  MAX_UPLOAD_BYTES,
  prepareImageUpload,
  prepareOverviewUpload,
  createImagePreview,
  cropPoster,
  preparePosterUpload,
} from './imageUpload';

const largePhoto = () =>
  new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], 'phone.png', {
    type: 'image/png',
  });
let width: number;
let height: number;
let encode: Mock<HTMLCanvasElement['toBlob']>;

beforeEach(() => {
  width = 4000;
  height = 3000;
  vi.stubGlobal(
    'Image',
    class {
      src = '';
      naturalWidth = width;
      naturalHeight = height;
      decode = vi.fn().mockResolvedValue(undefined);
    },
  );
  URL.createObjectURL = vi.fn(() => 'blob:photo');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillStyle: '',
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    getImageData: vi.fn((_x, _y, width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4).fill(255),
      width,
      height,
    })),
  } as unknown as CanvasRenderingContext2D);
  encode = vi.fn(function (this: HTMLCanvasElement, callback: BlobCallback) {
    callback(new Blob(['compressed'], { type: 'image/jpeg' }));
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(encode);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('phone photo upload preparation', () => {
  it('keeps board geometry and does not start edge analysis before detection', async () => {
    const worker = vi.fn();
    vi.stubGlobal('Worker', worker);
    const result = await preparePosterUpload(
      new File(['source'], 'board.jpg', { type: 'image/jpeg' }),
      new AbortController().signal,
    );
    expect(worker).not.toHaveBeenCalled();
    expect(result).toMatchObject({ width: 2400, height: 1800 });
    expect(result.file.name).toBe('posters.jpg');
  });
  it('keeps the original framing if the browser blocks a local worker', async () => {
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new DOMException('Worker blocked', 'SecurityError');
        }
      },
    );
    const result = await prepareOverviewUpload(
      new File(['source'], 'board.jpg', { type: 'image/jpeg' }),
      new AbortController().signal,
    );
    expect(result.name).toBe('board-overview.jpg');
    expect(encode.mock.instances[0]).toMatchObject({
      width: 1800,
      height: 1350,
    });
    expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
  });
  it('terminates local edge analysis promptly when cancelled', async () => {
    const controller = new AbortController(),
      terminate = vi.fn();
    vi.stubGlobal(
      'Worker',
      class {
        terminate = terminate;
        postMessage() {
          controller.abort();
        }
      },
    );
    await expect(
      prepareOverviewUpload(
        new File(['source'], 'board.jpg', { type: 'image/jpeg' }),
        controller.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(terminate).toHaveBeenCalledOnce();
    expect(encode).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
  });
  it('crops original-resolution upright pixels and preserves exact full-frame originals', async () => {
    const file = new File(['source'], 'board.jpg', { type: 'image/jpeg' });
    const signal = new AbortController().signal;
    expect(
      await cropPoster(
        file,
        { left: 0, top: 0, right: 1, bottom: 1 },
        0,
        signal,
      ),
    ).toBe(file);
    await cropPoster(
      file,
      { left: 0.25, top: 0.1, right: 0.75, bottom: 0.9 },
      1,
      signal,
    );
    const context = vi.mocked(HTMLCanvasElement.prototype.getContext).mock
      .results[0].value as CanvasRenderingContext2D;
    expect(context.drawImage).toHaveBeenCalledWith(
      expect.anything(),
      1000,
      300,
      2000,
      2400,
      0,
      0,
      2000,
      2400,
    );
    expect(encode.mock.contexts[0]).toMatchObject({
      width: 2000,
      height: 2400,
    });
    await expect(
      cropPoster(file, { left: -0.1, top: 0, right: 1, bottom: 1 }, 0, signal),
    ).rejects.toThrow();
  });
  it('prepares a bounded overview even from a small file without changing the original', async () => {
    const original = new File(['original bytes'], 'notice.webp', {
      type: 'image/webp',
    });
    const prepared = await prepareOverviewUpload(
      original,
      new AbortController().signal,
    );
    expect(prepared.name).toBe('notice-overview.jpg');
    expect(prepared.type).toBe('image/jpeg');
    expect(original.name).toBe('notice.webp');
    expect(original.type).toBe('image/webp');
    expect(encode.mock.contexts[0]).toMatchObject({
      width: 1800,
      height: 1350,
    });
    expect(encode.mock.calls[0][2]).toBe(0.85);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo');
  });
  it('creates small thumbnails and stops an overview cancelled during encoding', async () => {
    const original = new File(['original'], 'photo.jpg', {
      type: 'image/jpeg',
    });
    await createImagePreview(original);
    expect(encode.mock.contexts[0]).toMatchObject({ width: 320, height: 240 });
    const controller = new AbortController();
    encode.mockImplementation(function (callback) {
      controller.abort();
      callback(new Blob(['small']));
    });
    await expect(
      prepareOverviewUpload(original, controller.signal),
    ).rejects.toThrow();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
  it('keeps supported smaller files byte-identical without opening them', async () => {
    const photo = new File(['original bytes'], 'notice.webp', {
      type: 'image/webp',
    });
    expect(await prepareImageUpload(photo, new AbortController().signal)).toBe(
      photo,
    );
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
  it('compresses larger photos first at full resolution and releases its preview URL', async () => {
    const result = await prepareImageUpload(
      largePhoto(),
      new AbortController().signal,
    );
    expect(result.type).toBe('image/jpeg');
    expect(result.name).toBe('phone.jpg');
    expect(result.size).toBeLessThanOrEqual(MAX_UPLOAD_BYTES);
    const canvas = encode.mock.instances[0] as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([4000, 3000]);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo');
  });
  it('stops before shrinking small text below the minimum long edge', async () => {
    encode.mockImplementation((callback: BlobCallback) =>
      callback(
        new Blob([new Uint8Array(MAX_UPLOAD_BYTES + 1)], {
          type: 'image/jpeg',
        }),
      ),
    );
    await expect(
      prepareImageUpload(largePhoto(), new AbortController().signal),
    ).rejects.toThrow('Crop closer');
    const canvas = encode.mock.instances[0] as HTMLCanvasElement;
    expect(Math.max(canvas.width, canvas.height)).toBe(2400);
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });
  it('does not compress when already cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      prepareImageUpload(largePhoto(), controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
  it('stops an in-progress preparation when cancelled', async () => {
    const controller = new AbortController();
    encode.mockImplementation((callback: BlobCallback) => {
      controller.abort();
      callback(new Blob(['photo']));
    });
    await expect(
      prepareImageUpload(largePhoto(), controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });
  it('bounds decoded source pixels before allocating a canvas', async () => {
    width = 10_000;
    height = 10_000;
    await expect(
      prepareImageUpload(largePhoto(), new AbortController().signal),
    ).rejects.toThrow('too large to open');
    expect(encode).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalled();
  });
});
