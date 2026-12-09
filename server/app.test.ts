import sharp from 'sharp';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { demos } from '../shared/fixtures';
import { type AnalysisResult } from '../shared/schema';
import { createApp } from './app';
import { loadConfig } from './config';
import { AppError } from './errors';
import { createAnalysisGuard, loadOperationsConfig } from './operations';

let png: Buffer;
beforeAll(async () => {
  png = await sharp({
    create: { width: 32, height: 24, channels: 3, background: '#c4d8f0' },
  })
    .png()
    .toBuffer();
});
const config = loadConfig({
  OPENAI_API_KEY: 'server-secret-never-exposed',
  OPENAI_MODEL: 'model-a',
});
const result = (): AnalysisResult => ({
  analysis: structuredClone(demos[0].analysis),
  synthetic: false,
  debug: {
    model: 'model-a',
    duration_ms: 123,
    input_tokens: 100,
    output_tokens: 50,
    cached_input_tokens: 0,
    estimated_cost_usd: null,
    schema_validation: 'valid',
    uncertainty_detected: false,
    returned_model: null,
    service_tier: null,
    reasoning_effort: null,
    reasoning_tokens: null,
    cache_write_tokens: null,
    prompt_version: 'test',
    schema_version: 'test',
  },
});

describe('HTTP application', () => {
  it('returns a useful month-range result through the upload endpoint', async () => {
    const notice = result();
    notice.analysis.deadlines[0].source_quote = '10월~11월 중';
    notice.analysis.deadlines[0].display_text = 'During October–November';
    notice.analysis.deadlines[0].calendar = {
      kind: 'range',
      dates: [
        { year: null, month: 10, day: null },
        { year: null, month: 11, day: null },
      ],
      time_text: null,
      tentative: false,
    };
    const analyzer = vi.fn().mockResolvedValue(notice);
    const response = await request(createApp({ config, analyzer }))
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(200);
    expect(response.body.analysis.deadlines[0].calendar).toEqual(
      notice.analysis.deadlines[0].calendar,
    );
    expect(analyzer).toHaveBeenCalledTimes(1);
  });
  it('shares an injected budget guard across app instances and records bounded diagnostics', async () => {
    const operations = loadOperationsConfig({
      DAILY_ANALYSIS_BUDGET_USD: '0.1',
      ANALYSIS_BUDGET_RESERVATION_USD: '0.1',
    });
    const guard = createAnalysisGuard(config, operations);
    const telemetry = vi.fn();
    const first = createApp({
      config,
      guard,
      telemetry,
      analyzer: async () => result(),
    });
    const second = createApp({
      config,
      guard,
      telemetry,
      analyzer: async () => result(),
    });
    await request(first)
      .post('/api/analyze')
      .attach('image', png, 'private-filename.png')
      .expect(200);
    await request(second)
      .post('/api/analyze')
      .attach('image', png, 'private-filename.png')
      .expect(429);
    expect(telemetry.mock.calls[1][0]).toMatchObject({
      code: 'DAILY_BUDGET',
      status: 429,
      cancelled: false,
    });
    expect(JSON.stringify(telemetry.mock.calls)).not.toContain(
      'private-filename',
    );
    expect(JSON.stringify(telemetry.mock.calls)).not.toContain(config.apiKey);
    expect(Object.keys(telemetry.mock.calls[0][0]).sort()).toEqual([
      'cancelled',
      'code',
      'duration_ms',
      'request_id',
      'status',
    ]);
  });
  it('limits comparison provider calls individually and runs bounded batches', async () => {
    let active = 0;
    let maximum = 0;
    const analyzer = vi.fn(async () => {
      active++;
      maximum = Math.max(maximum, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return result();
    });
    const response = await request(
      createApp({
        config: {
          ...config,
          comparisonEnabled: true,
          comparisonModels: ['a', 'b', 'c'],
          maxConcurrentAnalyses: 1,
        },
        operations: loadOperationsConfig({
          DAILY_ANALYSIS_BUDGET_USD: '0.2',
          ANALYSIS_BUDGET_RESERVATION_USD: '0.1',
        }),
        analyzer,
      }),
    )
      .post('/api/compare')
      .attach('image', png, 'notice.png')
      .expect(200);
    expect(maximum).toBe(1);
    expect(analyzer).toHaveBeenCalledTimes(2);
    expect(response.body.results[2].error.code).toBe('DAILY_BUDGET');
  });
  it('retains a paid successful result when shared budget settlement fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const guard = {
      acquire: async () => ({
        finish: async () => {
          throw new AppError(
            'LIMIT_SERVICE_UNAVAILABLE',
            'private provider details',
            503,
          );
        },
      }),
    };
    await request(createApp({ config, guard, analyzer: async () => result() }))
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(200);
    expect(warn).toHaveBeenCalledWith(
      'LIMIT_SETTLEMENT_FAILED: the conservative reservation remains charged.',
    );
    warn.mockRestore();
  });
  it('blocks browser uploads from another website before starting analysis', async () => {
    const analyzer = vi.fn();
    const app = createApp({ config, analyzer });
    const response = await request(app)
      .post('/api/analyze')
      .set('Origin', 'https://another-site.example')
      .attach('image', png, {
        filename: 'notice.png',
        contentType: 'image/png',
      })
      .expect(403);
    expect(response.body.error.code).toBe('CROSS_SITE_UPLOAD');
    await request(app)
      .post('/api/compare')
      .set('Sec-Fetch-Site', 'cross-site')
      .expect(403);
    expect(analyzer).not.toHaveBeenCalled();
  });
  it('keeps hosted clients separate behind the trusted platform proxy', async () => {
    const analyzer = vi.fn().mockResolvedValue(result());
    const app = createApp({
      config: { ...config, rateLimitRequests: 1 },
      analyzer,
      trustedProxyHops: 1,
    });
    const upload = (ip: string) =>
      request(app)
        .post('/api/analyze')
        .set('X-Forwarded-For', ip)
        .attach('image', png, {
          filename: 'notice.png',
          contentType: 'image/png',
        });
    await upload('203.0.113.1').expect(200);
    await upload('203.0.113.1').expect(429);
    await upload('203.0.113.2').expect(200);
    expect(analyzer).toHaveBeenCalledTimes(2);
  });
  it('returns public config without secrets and keeps debug/comparison hidden by default', async () => {
    const response = await request(createApp({ config }))
      .get('/api/config')
      .expect(200);
    expect(response.body).toMatchObject({
      live_available: true,
      debug_enabled: false,
      comparison_enabled: false,
      models: [],
      max_image_bytes: config.maxImageBytes,
    });
    expect(JSON.stringify(response.body)).not.toContain(config.apiKey);
    expect(response.headers['cache-control']).toBe('no-store');
  });
  it('lists and runs three explicit synthetic demos without an API key', async () => {
    const analyzer = vi.fn();
    const app = createApp({ config: loadConfig({}), analyzer });
    const summaries = await request(app).get('/api/demos').expect(200);
    expect(summaries.body).toHaveLength(3);
    for (const demo of demos) {
      const response = await request(app)
        .post(`/api/demo/${demo.id}`)
        .expect(200);
      expect(response.body).toMatchObject({ synthetic: true, debug: null });
    }
    expect(analyzer).not.toHaveBeenCalled();
    await request(app).post('/api/demo/missing').expect(404);
  });
  it('handles missing live credentials without pretending to analyze an upload', async () => {
    const analyzer = vi.fn();
    const response = await request(
      createApp({ config: loadConfig({}), analyzer }),
    )
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(503);
    expect(response.body.error.code).toBe('LIVE_NOT_CONFIGURED');
    expect(analyzer).not.toHaveBeenCalled();
  });
  it('validates the original file before an injected analyzer and hides normal-user debug', async () => {
    const analyzer = vi.fn().mockResolvedValue(result());
    const response = await request(createApp({ config, analyzer }))
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(200);
    expect(analyzer.mock.calls[0][0].bytes).toEqual(png);
    expect(analyzer.mock.calls[0][1]).toBe('model-a');
    expect(response.body.debug).toBeNull();
    expect(response.body.synthetic).toBe(false);
  });
  it('includes actual debug only when explicitly enabled', async () => {
    const response = await request(
      createApp({
        config: { ...config, debugEnabled: true },
        analyzer: async () => result(),
      }),
    )
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(200);
    expect(response.body.debug).toMatchObject({
      model: 'model-a',
      input_tokens: 100,
      output_tokens: 50,
    });
  });
  it('rejects missing, spoofed, too-large, and multiple uploads before invoking the model', async () => {
    const analyzer = vi.fn();
    const app = createApp({ config, analyzer });
    await request(app).post('/api/analyze').expect(400);
    await request(app)
      .post('/api/analyze')
      .attach('image', Buffer.from('not a jpeg'), {
        filename: 'notice.jpg',
        contentType: 'image/jpeg',
      })
      .expect(415);
    await request(app)
      .post('/api/analyze')
      .attach('image', png, 'a.png')
      .attach('image', png, 'b.png')
      .expect(400);
    await request(
      createApp({ config: { ...config, maxImageBytes: 10 }, analyzer }),
    )
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(413);
    expect(analyzer).not.toHaveBeenCalled();
  });
  it('blocks arbitrary browser model IDs and allows only configured comparison models', async () => {
    const analyzer = vi.fn().mockResolvedValue(result());
    await request(createApp({ config, analyzer }))
      .post('/api/analyze')
      .field('model', 'model-a')
      .attach('image', png, 'notice.png')
      .expect(400);
    const enabled = {
      ...config,
      comparisonEnabled: true,
      comparisonModels: ['model-a', 'model-b'],
    };
    const app = createApp({ config: enabled, analyzer });
    await request(app)
      .post('/api/analyze')
      .field('model', 'invented-paid-model')
      .attach('image', png, 'notice.png')
      .expect(400);
    await request(app)
      .post('/api/analyze')
      .field('model', 'model-b')
      .attach('image', png, 'notice.png')
      .expect(200);
    expect(analyzer).toHaveBeenCalledTimes(1);
    expect(analyzer.mock.calls[0][1]).toBe('model-b');
  });
  it('returns independent comparison failures while preserving successful results', async () => {
    const analyzer = vi.fn(async (_image, model: string) => {
      if (model === 'model-b')
        throw new AppError('API_TIMEOUT', 'The service took too long.', 504);
      return result();
    });
    const app = createApp({
      config: {
        ...config,
        comparisonEnabled: true,
        comparisonModels: ['model-a', 'model-b'],
      },
      analyzer,
    });
    const response = await request(app)
      .post('/api/compare')
      .attach('image', png, 'notice.png')
      .expect(200);
    expect(response.body.results[0]).toMatchObject({
      model: 'model-a',
      error: null,
      result: { debug: null, synthetic: false },
    });
    expect(response.body.results[1]).toEqual({
      model: 'model-b',
      result: null,
      error: { code: 'API_TIMEOUT', message: 'The service took too long.' },
    });
    expect(analyzer.mock.calls[0][0]).toBe(analyzer.mock.calls[1][0]);
    await request(app)
      .post('/api/compare')
      .field('model', 'arbitrary')
      .attach('image', png, 'notice.png')
      .expect(400);
    await request(createApp({ config }))
      .post('/api/compare')
      .attach('image', png, 'notice.png')
      .expect(404);
  });
  it('rate limits real analyses and releases capacity after upload/analysis errors', async () => {
    const app = createApp({
      config: { ...config, rateLimitRequests: 1 },
      analyzer: async () => result(),
    });
    await request(app)
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(200);
    const response = await request(app)
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(429);
    expect(response.body.error.code).toBe('RATE_LIMIT');
    const failing = createApp({
      config: { ...config, maxConcurrentAnalyses: 1 },
      analyzer: async () => {
        throw new AppError('API_TIMEOUT', 'Try again.', 504);
      },
    });
    await request(failing)
      .post('/api/analyze')
      .attach('image', png, 'a.png')
      .attach('image', png, 'b.png')
      .expect(400);
    await request(failing)
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(504);
    await request(failing)
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(504);
  });
  it('holds request capacity until provider work resolves', async () => {
    let finish!: (value: AnalysisResult) => void;
    const analyzer = vi.fn(
      () =>
        new Promise<AnalysisResult>((resolve) => {
          finish = resolve;
        }),
    );
    const app = createApp({
      config: { ...config, maxConcurrentAnalyses: 1 },
      analyzer,
    });
    const pending = request(app)
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .then((response) => response);
    await vi.waitFor(() => expect(analyzer).toHaveBeenCalledTimes(1));
    const busy = await request(app)
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(503);
    expect(busy.body.error.code).toBe('SERVER_BUSY');
    finish(result());
    expect((await pending).status).toBe(200);
  });
  it('keeps provider capacity occupied when the browser cancels an in-flight request', async () => {
    let finish!: (value: AnalysisResult) => void;
    const analyzer = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<AnalysisResult>((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue(result());
    const app = createApp({
      config: { ...config, maxConcurrentAnalyses: 1 },
      analyzer,
    });
    const first = request(app)
      .post('/api/analyze')
      .attach('image', png, 'notice.png');
    const cancelled = first.then(
      () => null,
      (error: Error) => error,
    );
    await vi.waitFor(() => expect(analyzer).toHaveBeenCalledTimes(1));
    first.abort();
    expect(await cancelled).toBeInstanceOf(Error);
    const busy = await request(app)
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(503);
    expect(busy.body.error.code).toBe('SERVER_BUSY');
    expect(analyzer).toHaveBeenCalledTimes(1);
    finish(result());
    await vi.waitFor(async () => {
      await request(app)
        .post('/api/analyze')
        .attach('image', png, 'notice.png')
        .expect(200);
    });
  });
  it('returns an understandable error for malformed multipart uploads', async () => {
    const response = await request(createApp({ config }))
      .post('/api/analyze')
      .set('Content-Type', 'multipart/form-data; boundary=invalid')
      .send('invalid body')
      .expect(400);
    expect(response.body.error.code).toBe('INVALID_UPLOAD');
  });
  it('keeps unexpected server details private and never routes unknown APIs into HTML', async () => {
    const response = await request(
      createApp({
        config,
        analyzer: async () => {
          throw new Error('private image/prompt/server-secret');
        },
      }),
    )
      .post('/api/analyze')
      .attach('image', png, 'notice.png')
      .expect(500);
    expect(response.body.error.code).toBe('SERVER_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('private');
    const unknown = await request(createApp({ config }))
      .get('/api/missing')
      .expect(404);
    expect(unknown.body.error.code).toBe('NOT_FOUND');
  });
});
