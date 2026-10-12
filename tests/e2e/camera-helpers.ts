import type { Page } from '@playwright/test';
import sharp from 'sharp';

type CameraAudit = {
  requests: MediaStreamConstraints[];
  streams: MediaStream[];
  failures: { name: string; message: string }[];
};
type CameraWindow = typeof window & { cameraAudit: CameraAudit };

export async function audit(page: Page) {
  return page.evaluate(() => {
    const { requests, streams, failures } = (window as CameraWindow)
      .cameraAudit;
    return {
      requests,
      failures,
      tracks: streams.flatMap((stream) =>
        stream.getTracks().map((track) => ({
          state: track.readyState,
          kind: track.kind,
        })),
      ),
    };
  });
}

export async function uploadPhoto() {
  return {
    name: 'gallery-photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await sharp({
      create: { width: 720, height: 960, channels: 3, background: 'white' },
    })
      .jpeg()
      .toBuffer(),
  };
}

export async function installCameraAudit(page: Page) {
  await page.addInitScript(() => {
    const state: CameraAudit = { requests: [], streams: [], failures: [] };
    (window as CameraWindow).cameraAudit = state;
    const request = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      state.requests.push(constraints ?? {});
      try {
        const stream = await request(constraints);
        state.streams.push(stream);
        return stream;
      } catch (error) {
        const failure = error as Error;
        state.failures.push({ name: failure.name, message: failure.message });
        throw error;
      }
    };
    // Exercise the Safari-compatible video-frame route. Supported sensor
    // still-capture bytes are checked separately in camera.test.ts.
    Object.defineProperty(window, 'ImageCapture', {
      configurable: true,
      value: undefined,
    });
  });
}
