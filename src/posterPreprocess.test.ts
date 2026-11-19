import { afterEach, expect, it, vi } from 'vitest';
import { detectPosters } from './api';
import { preparePosterUpload } from './imageUpload';
import { posterFixture } from '../tests/posterFixture';

vi.mock('./imageUpload', async (original) => ({
  ...(await original<typeof import('./imageUpload')>()),
  preparePosterUpload: vi.fn(),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it('uploads the locally prepared copy but maps detections back to the preserved original', async () => {
  const source = new File(['original pixels'], 'source.jpg', {
    type: 'image/jpeg',
  });
  const prepared = new File(['prepared pixels'], 'posters.jpg', {
    type: 'image/jpeg',
  });
  vi.mocked(preparePosterUpload).mockResolvedValue({
    file: prepared,
    transform: [2, 0, 0, 2, -0.5, -0.5],
    preprocessing: null,
  });
  const detected = posterFixture();
  detected.scene.posters[0].bounds = {
    left: 0.25,
    top: 0.25,
    right: 0.75,
    bottom: 0.75,
  };
  const fetch = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(detected), {
      headers: { 'Content-Type': 'application/json' },
    }),
  );
  vi.stubGlobal('fetch', fetch);
  const result = await detectPosters(source, new AbortController().signal);
  const image = (fetch.mock.calls[0][1].body as FormData).get('image') as File;
  expect(await image.text()).toBe('prepared pixels');
  expect(await source.text()).toBe('original pixels');
  expect(result.scene.posters[0].bounds).toEqual({
    left: 0.375,
    top: 0.375,
    right: 0.625,
    bottom: 0.625,
  });
  expect(fetch).toHaveBeenCalledOnce();
});
