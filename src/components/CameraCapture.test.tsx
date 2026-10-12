// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { StrictMode } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CameraCapture } from './CameraCapture';

const getUserMedia = vi.fn();
const originalMedia = Object.getOwnPropertyDescriptor(
  navigator,
  'mediaDevices',
);
const originalShowModal = Object.getOwnPropertyDescriptor(
  HTMLDialogElement.prototype,
  'showModal',
);
const originalClose = Object.getOwnPropertyDescriptor(
  HTMLDialogElement.prototype,
  'close',
);
const onClose = vi.fn();
const onUpload = vi.fn();
const onPhoto = vi.fn();
function media() {
  const track = new EventTarget() as EventTarget & {
    stop: ReturnType<typeof vi.fn>;
  };
  track.stop = vi.fn();
  return {
    track,
    stream: {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream,
  };
}
async function ready() {
  await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
  const element = screen.getByLabelText('Live camera preview');
  Object.defineProperties(element, {
    videoWidth: { value: 2560 },
    videoHeight: { value: 1920 },
  });
  await waitFor(() =>
    expect((element as HTMLVideoElement).srcObject).toBeTruthy(),
  );
  fireEvent.canPlay(element);
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Capture photo' })).toBeEnabled(),
  );
  return element;
}
function view() {
  return (
    <CameraCapture onPhoto={onPhoto} onClose={onClose} onUpload={onUpload} />
  );
}

beforeEach(() => {
  getUserMedia.mockReset();
  onClose.mockReset();
  onUpload.mockReset();
  onPhoto.mockReset();
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('ImageCapture', undefined);
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.setAttribute('open', '');
      },
    },
    close: {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.removeAttribute('open');
      },
    },
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
    (callback) => callback(new Blob(['photo'], { type: 'image/jpeg' })),
  );
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = vi.fn(() => 'blob:camera-review');
      static revokeObjectURL = vi.fn();
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalMedia)
    Object.defineProperty(navigator, 'mediaDevices', originalMedia);
  else Reflect.deleteProperty(navigator, 'mediaDevices');
  if (originalShowModal)
    Object.defineProperty(
      HTMLDialogElement.prototype,
      'showModal',
      originalShowModal,
    );
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  if (originalClose)
    Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});

describe('live camera capture', () => {
  it('requests high-resolution rear-preferred video without audio and waits for a usable frame', async () => {
    const { stream, track } = media();
    getUserMedia.mockResolvedValue(stream);
    const { unmount } = render(<StrictMode>{view()}</StrictMode>);
    expect(
      screen.getByRole('dialog', { name: 'Take a notice photo' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Capture photo' }),
    ).toBeDisabled();
    const element = await ready();
    expect(getUserMedia).toHaveBeenCalledOnce();
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 4096 },
        height: { ideal: 3072 },
      },
    });
    expect(element).toHaveAttribute('playsinline');
    expect(element).toHaveAttribute('autoplay');
    expect((element as HTMLVideoElement).muted).toBe(true);
    unmount();
    expect(track.stop).toHaveBeenCalledOnce();
  });

  it('stops the camera on capture, previews locally, and only selects the file after Use photo', async () => {
    const { stream, track } = media();
    getUserMedia.mockResolvedValue(stream);
    const { unmount } = render(view());
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Capture photo' }));
    expect(await screen.findByAltText('Captured notice photo')).toHaveAttribute(
      'src',
      'blob:camera-review',
    );
    expect(track.stop).toHaveBeenCalledOnce();
    expect(onPhoto).not.toHaveBeenCalled();
    expect(screen.getByText(/live camera resolution/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use photo' }));
    expect(onPhoto).toHaveBeenCalledOnce();
    expect(onPhoto.mock.calls[0][0]).toBeInstanceOf(File);
    expect(onPhoto.mock.calls[0][0].type).toBe('image/jpeg');
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:camera-review');
  });

  it('retakes without retaining the previous preview URL and closes without selecting an image', async () => {
    const first = media(),
      second = media();
    getUserMedia
      .mockResolvedValueOnce(first.stream)
      .mockResolvedValueOnce(second.stream);
    render(view());
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Capture photo' }));
    await screen.findByAltText('Captured notice photo');
    fireEvent.click(screen.getByRole('button', { name: 'Retake photo' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(
        (screen.getByLabelText('Live camera preview') as HTMLVideoElement)
          .srcObject,
      ).toBe(second.stream),
    );
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:camera-review');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(second.track.stop).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    expect(onPhoto).not.toHaveBeenCalled();
  });

  it('stops a late permission result after cancel/unmount and never updates the former view', async () => {
    const { stream, track } = media();
    let resolve!: (stream: MediaStream) => void;
    getUserMedia.mockImplementation(
      () =>
        new Promise<MediaStream>((done) => {
          resolve = done;
        }),
    );
    const { unmount } = render(view());
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    unmount();
    await act(async () => resolve(stream));
    expect(track.stop).toHaveBeenCalledOnce();
    expect(onPhoto).not.toHaveBeenCalled();
  });

  it('reports denied permission without opening a chooser, then provides an explicit upload fallback', async () => {
    getUserMedia.mockRejectedValue(
      new DOMException('Denied', 'NotAllowedError'),
    );
    render(view());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Camera access was blocked',
    );
    expect(onUpload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Upload Image' }));
    expect(onUpload).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('does not request camera access in an insecure context', async () => {
    vi.stubGlobal('isSecureContext', false);
    render(view());
    expect(await screen.findByRole('alert')).toHaveTextContent('HTTPS');
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('releases all media on playback failure and camera track loss', async () => {
    const first = media();
    getUserMedia.mockResolvedValue(first.stream);
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(
      new DOMException('Busy', 'NotReadableError'),
    );
    const { unmount } = render(view());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Close other apps',
    );
    expect(first.track.stop).toHaveBeenCalledOnce();
    unmount();
    const second = media();
    getUserMedia.mockResolvedValue(second.stream);
    render(view());
    await ready();
    act(() => second.track.dispatchEvent(new Event('ended')));
    expect(screen.getByRole('alert')).toHaveTextContent('camera stopped');
    expect(second.track.stop).toHaveBeenCalledOnce();
  });

  it('ignores a still-photo result completed after closing and releases the active camera immediately', async () => {
    const { stream, track } = media();
    let resolve!: (blob: Blob) => void;
    vi.stubGlobal(
      'ImageCapture',
      class {
        takePhoto = () =>
          new Promise<Blob>((done) => {
            resolve = done;
          });
      },
    );
    getUserMedia.mockResolvedValue(stream);
    const { unmount } = render(view());
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Capture photo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close camera' }));
    expect(track.stop).toHaveBeenCalledOnce();
    unmount();
    await act(async () => resolve(new Blob(['late'], { type: 'image/jpeg' })));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(onPhoto).not.toHaveBeenCalled();
  });

  it('releases video when the page is hidden and requires an explicit restart', async () => {
    const { stream, track } = media();
    getUserMedia.mockResolvedValue(stream);
    render(view());
    await ready();
    fireEvent(window, new Event('pagehide'));
    expect(track.stop).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert')).toHaveTextContent('camera paused');
    expect(
      screen.getByRole('button', { name: 'Try camera again' }),
    ).toBeInTheDocument();
    expect(getUserMedia).toHaveBeenCalledOnce();
  });

  it('stops a permission result that arrives after page suspension', async () => {
    const { stream, track } = media();
    let resolve!: (stream: MediaStream) => void;
    getUserMedia.mockImplementation(
      () =>
        new Promise<MediaStream>((done) => {
          resolve = done;
        }),
    );
    render(view());
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledOnce());
    fireEvent(window, new Event('pagehide'));
    await act(async () => resolve(stream));
    expect(track.stop).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert')).toHaveTextContent('camera paused');
    expect(
      (screen.getByLabelText('Live camera preview') as HTMLVideoElement)
        .srcObject,
    ).toBeFalsy();
    expect(onPhoto).not.toHaveBeenCalled();
  });

  it('leaves the captured review intact when the page is hidden', async () => {
    const { stream, track } = media();
    getUserMedia.mockResolvedValue(stream);
    render(view());
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Capture photo' }));
    await screen.findByAltText('Captured notice photo');
    fireEvent(window, new Event('pagehide'));
    expect(screen.getByAltText('Captured notice photo')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use photo' })).toBeEnabled();
    expect(track.stop).toHaveBeenCalledOnce();
  });
});
