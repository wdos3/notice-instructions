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
import { MAX_UPLOAD_BYTES, prepareImageUpload } from './imageUpload';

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
