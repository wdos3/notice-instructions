import { describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import request from 'supertest';
import { createApp } from './app';
import { loadConfig } from './config';
import { validateImage } from './image';
import { createPosterDetector } from './posters';
import {
  normalizePosterScene,
  MAX_PHOTOS,
  MAX_POSTERS_PER_PHOTO,
} from '../shared/posters';
import { posterFixture } from '../tests/posterFixture';
import { overviewFixture } from '../tests/overviewFixture';
import type { ProviderRequest } from './analyzer';

const config = loadConfig({ OPENAI_API_KEY: 'fake', OPENAI_MODEL: 'test' });
function modelScene(scene = posterFixture().scene) {
  return {
    ...scene,
    posters: scene.posters.map((poster) => ({
      ...poster,
      paper_overlap: 'none',
      visible_content: 'notice',
    })),
  };
}
async function source() {
  const bytes = await sharp({
    create: { width: 3200, height: 2400, channels: 3, background: '#ccc' },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer();
  return validateImage({ buffer: bytes, mimetype: 'image/jpeg' }, config);
}
describe('poster detection', () => {
  it('admits a complete three-photo overview batch without consuming the separate detail allowance', async () => {
    const posterDetector = vi
      .fn()
      .mockResolvedValue({ result: posterFixture(), cost: null });
    const overviewReader = vi.fn().mockResolvedValue({
      result: { overview: overviewFixture(), timing_ms: 1 },
      cost: null,
    });
    const analyzer = vi.fn().mockRejectedValue(new Error('not used'));
    const app = createApp({ config, posterDetector, overviewReader, analyzer });
    const bytes = await sharp({
      create: { width: 48, height: 64, channels: 3, background: '#ccc' },
    })
      .jpeg()
      .toBuffer();
    for (let photo = 0; photo < MAX_PHOTOS; photo++) {
      await request(app)
        .post('/api/posters')
        .attach('image', bytes, 'board.jpg')
        .expect(200);
      for (let poster = 0; poster < MAX_POSTERS_PER_PHOTO; poster++)
        await request(app)
          .post('/api/overview')
          .attach('image', bytes, 'poster.jpg')
          .expect(200);
    }
    expect(posterDetector).toHaveBeenCalledTimes(MAX_PHOTOS);
    expect(overviewReader).toHaveBeenCalledTimes(
      MAX_PHOTOS * MAX_POSTERS_PER_PHOTO,
    );
    const detail = await request(app).post('/api/analyze');
    expect(detail.status).toBe(400);
    expect(detail.body.error.code).toBe('IMAGE_REQUIRED');
    expect(analyzer).not.toHaveBeenCalled();
  });
  it('uses upright image axes and one bounded structured request without mutating the source', async () => {
    const parse = vi.fn().mockResolvedValue({
      status: 'completed',
      model: config.overview.model,
      output_parsed: modelScene(),
    });
    const image = await source();
    const before = Buffer.from(image.bytes);
    const result = await createPosterDetector(config, { parse })(
      image,
      new AbortController().signal,
    );
    const sent = parse.mock.calls[0][0] as ProviderRequest;
    const meta = await sharp(
      Buffer.from(sent.input[1].content[1].image_url.split(',')[1], 'base64'),
    ).metadata();
    expect(meta).toMatchObject({ width: 1800, height: 2400 });
    expect(meta.orientation).toBeUndefined();
    const grid = Buffer.from(
      sent.input[1].content[2].image_url.split(',')[1],
      'base64',
    );
    expect(await sharp(grid).metadata()).toMatchObject({
      width: meta.width,
      height: meta.height,
    });
    expect((await sharp(grid).stats()).channels[0].stdev).toBeGreaterThan(0);
    expect(sent.store).toBe(false);
    expect(sent.max_output_tokens).toBe(config.overview.maxOutputTokens);
    expect(result.result.scene).toEqual(posterFixture().scene);
    expect(image.bytes.equals(before)).toBe(true);
    expect(parse).toHaveBeenCalledOnce();
  });
  it('fails closed on malformed bounds without silently reading the board as one notice', async () => {
    const scene = posterFixture().scene;
    scene.posters[0].bounds.left = 1;
    const parse = vi.fn().mockResolvedValue({
      status: 'completed',
      output_parsed: modelScene(scene),
    });
    await expect(
      createPosterDetector(config, { parse })(
        await source(),
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'MALFORMED_RESPONSE' });
  });
  it('fits slanted paper corners even beside a stronger board edge', async () => {
    const width = 560;
    const height = 760;
    const board = Buffer.from(`
      <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
        <rect width="100%" height="100%" fill="#647054"/>
        <path d="M482 0 L484 760 H560 V0 Z" fill="#edf1e0"/>
        <polygon points="80,350 475,365 468,733 83,726" fill="#eee5c8"/>
        <path d="M140 682h225 M140 691h100" stroke="#392a47" stroke-width="4"/>
        <polygon points="89,64 466,78 453,393 79,381" fill="#304477"/>
      </svg>`);
    const scene = posterFixture().scene;
    scene.posters = [
      {
        ...scene.posters[0],
        label: 'Upper poster',
        bounds: { left: 0.14, top: 0.08, right: 0.86, bottom: 0.55 },
      },
      {
        ...scene.posters[0],
        label: 'Lower poster',
        bounds: { left: 0.14, top: 0.48, right: 0.85, bottom: 1 },
      },
    ];
    const detected = modelScene(scene);
    detected.posters[1].paper_overlap = 'edge_only';
    const parse = vi
      .fn()
      .mockResolvedValue({ status: 'completed', output_parsed: detected });
    const bytes = await sharp(board).jpeg().toBuffer();
    const app = createApp({
      config,
      posterDetector: createPosterDetector(config, { parse }),
    });
    const { body } = await request(app)
      .post('/api/posters')
      .field('include_outline', 'true')
      .attach('image', bytes, 'board.jpg')
      .expect(200);
    const withOutlines = normalizePosterScene(body.scene);
    expect(withOutlines.posters.map(({ label }) => label)).toEqual([
      'Upper poster',
      'Lower poster',
    ]);
    const [upper, lower] = withOutlines.posters;
    expect(Math.abs(upper.bounds.bottom * height - 393)).toBeLessThanOrEqual(4);
    expect(Math.abs(lower.bounds.bottom * height - 733)).toBeLessThanOrEqual(4);
    expect(upper.outline).toHaveLength(4);
    expect(lower.outline).toHaveLength(4);
    const [, upperRight, upperBottomRight] = upper.outline!;
    const [, , lowerRight, lowerLeft] = lower.outline!;
    expect(Math.abs(upperRight.x * width - 466)).toBeLessThanOrEqual(4);
    expect(Math.abs(upperRight.y * height - 78)).toBeLessThanOrEqual(4);
    expect(Math.abs(upperBottomRight.x * width - 453)).toBeLessThanOrEqual(4);
    expect(Math.abs(lowerRight.y * height - 733)).toBeLessThanOrEqual(4);
    expect(Math.abs(lowerLeft.y * height - 726)).toBeLessThanOrEqual(4);
    const legacy = await request(app)
      .post('/api/posters')
      .attach('image', bytes, 'board.jpg')
      .expect(200);
    expect(legacy.body.scene.posters).toEqual(
      withOutlines.posters.map(({ outline: _outline, ...poster }) => poster),
    );
    expect(parse).toHaveBeenCalledTimes(2);
  });
  it('filters the recorded edge strip in upright pixel proportions before returning posters', async () => {
    const scene = posterFixture().scene;
    scene.posters.push({
      ...scene.posters[0],
      label: 'Partial Microsoft Azure notice at left edge',
      bounds: { left: 0, top: 0.537, right: 0.049, bottom: 0.929 },
    });
    const parse = vi.fn().mockResolvedValue({
      status: 'completed',
      output_parsed: modelScene(scene),
    });
    const result = await createPosterDetector(config, { parse })(
      await source(),
      new AbortController().signal,
    );
    expect(result.result.scene.posters).toEqual([scene.posters[0]]);
    expect(result.result.scene.photo_retake_reason).toBeNull();
    expect(parse).toHaveBeenCalledOnce();
  });
  it('keeps a back notice with full-width edge overlap and filters covered bodies and artwork fragments', async () => {
    const scene = posterFixture().scene;
    const poster = scene.posters[0];
    const foreground = {
      ...poster,
      label: 'Front event flyer',
      bounds: { left: 0.531, top: 0.351, right: 0.835, bottom: 0.586 },
    };
    const upper = {
      ...poster,
      label: 'Upper notice',
      bounds: { left: 0.06, top: 0.12, right: 0.45, bottom: 0.52 },
    };
    const lower = {
      ...poster,
      label: 'Lower notice with an intact information panel',
      bounds: { left: 0.08, top: 0.5, right: 0.43, bottom: 0.92 },
    };
    const covered = {
      ...poster,
      label: 'Recruitment notice with a visible headline and date',
      bounds: { left: 0.588, top: 0.197, right: 0.989, bottom: 0.586 },
      paper_overlap: 'body_covered',
      visible_content: 'notice',
    };
    const backdrop = {
      ...poster,
      label: 'Exposed logo and artwork behind two small flyers',
      bounds: { left: 0.526, top: 0.535, right: 0.954, bottom: 0.79 },
      paper_overlap: 'edge_only',
      visible_content: 'fragment',
    };
    const detected = modelScene({
      ...scene,
      posters: [foreground, upper, lower],
    });
    detected.posters[2].paper_overlap = 'edge_only';
    detected.posters.unshift(covered, backdrop);
    const parse = vi
      .fn()
      .mockResolvedValue({ status: 'completed', output_parsed: detected });
    const app = createApp({
      config,
      posterDetector: createPosterDetector(config, { parse }),
    });
    const image = await source();
    const { body } = await request(app)
      .post('/api/posters')
      .attach('image', image.bytes, 'stacked-board.jpg')
      .expect(200);
    expect(body.scene).toEqual({
      ...scene,
      posters: [foreground, upper, lower],
    });
    expect(parse).toHaveBeenCalledOnce();
  });
  it('keeps boundary confidence separate from text readability and retains explicit missing-content warnings', () => {
    const scene = posterFixture().scene;
    scene.posters[0].confidence = 0.95;
    scene.photo_retake_reason = 'The right half is obscured.';
    const normalized = normalizePosterScene(scene);
    expect(normalized.posters[0].retake_reason).toBeNull();
    expect(normalized.posters[0].confidence).toBe(0.95);
    scene.posters[0].confidence = 0.7;
    expect(normalizePosterScene(scene).posters[0].retake_reason).toBeNull();
    scene.posters[0].retake_reason = 'The application deadline is obscured.';
    expect(normalizePosterScene(scene).posters[0].retake_reason).toBe(
      scene.posters[0].retake_reason,
    );
    expect(normalized.photo_retake_reason).toBe(scene.photo_retake_reason);
    expect(
      normalizePosterScene({ ...scene, posters: [], photo_retake_reason: null })
        .photo_retake_reason,
    ).toContain('No separate poster');
    expect(() =>
      normalizePosterScene({
        ...scene,
        posters: Array(13).fill(scene.posters[0]),
      }),
    ).toThrow();
  });
  it('shares guarded upload/security and overview allowances without calling either reader', async () => {
    const posterDetector = vi
      .fn()
      .mockResolvedValue({ result: posterFixture(), cost: null });
    const overviewReader = vi.fn(),
      analyzer = vi.fn();
    const app = createApp({
      config: { ...config, overviewRateLimitRequests: 1 },
      posterDetector,
      overviewReader,
      analyzer,
    });
    const image = await source();
    await request(app)
      .post('/api/posters')
      .attach('image', Buffer.from('bad'), 'a.jpg')
      .expect(415);
    expect(posterDetector).not.toHaveBeenCalled();
    const fresh = createApp({
      config: { ...config, overviewRateLimitRequests: 1 },
      posterDetector,
      overviewReader,
      analyzer,
    });
    await request(fresh)
      .post('/api/posters')
      .attach('image', image.bytes, 'a.jpg')
      .expect(200);
    await request(fresh)
      .post('/api/overview')
      .attach('image', image.bytes, 'a.jpg')
      .expect(429);
    expect(posterDetector).toHaveBeenCalledOnce();
    expect(overviewReader).not.toHaveBeenCalled();
    expect(analyzer).not.toHaveBeenCalled();
  });
});
