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

it('preserves board axes and rejects an incidental edge strip before overview requests', async () => {
  const source = new File(['original pixels'], 'source.jpg', {
    type: 'image/jpeg',
  });
  const prepared = new File(['prepared pixels'], 'posters.jpg', {
    type: 'image/jpeg',
  });
  vi.mocked(preparePosterUpload).mockResolvedValue({
    file: prepared,
    width: 1800,
    height: 2400,
  });
  const detected = posterFixture();
  detected.scene.posters[0].bounds = {
    left: 0.25,
    top: 0.25,
    right: 0.75,
    bottom: 0.75,
  };
  detected.scene.posters.push({
    ...detected.scene.posters[0],
    label: 'Partial Microsoft Azure notice at left edge',
    bounds: { left: 0, top: 0.537, right: 0.049, bottom: 0.929 },
  });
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
  expect(result.scene.posters).toEqual([detected.scene.posters[0]]);
  expect(fetch).toHaveBeenCalledOnce();
});
