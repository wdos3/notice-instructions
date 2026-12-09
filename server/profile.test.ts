import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createProfileInterpreter } from './profile';
import { createApp } from './app';
import { loadConfig } from './config';
import { createAnalysisGuard, loadOperationsConfig } from './operations';
import { demos } from '../shared/fixtures';

const config = loadConfig({
  OPENAI_API_KEY: 'test-server-key',
  OPENAI_MODEL: 'model-a',
  OPENAI_REASONING_EFFORT: 'low',
});
const text = 'I need paid AI research.';
const interpretation = {
  suggestions: [
    {
      label: 'Paid AI research',
      category: 'research' as const,
      preference: 'priority' as const,
      keywords: ['AI'],
      requires_funding: true,
      source_text: 'paid AI research',
    },
  ],
  unresolved: [],
};
describe('preference interpretation provider', () => {
  it('uses bounded structured output, server credentials and separate untrusted user text', async () => {
    const parse = vi.fn().mockResolvedValue({
      status: 'completed',
      model: 'model-a',
      service_tier: 'default',
      output_parsed: interpretation,
    });
    const result = await createProfileInterpreter(config, { parse })(
      text,
      new AbortController().signal,
    );
    expect(result).toEqual({ interpretation, cost: null });
    expect(parse).toHaveBeenCalledTimes(1);
    const args = parse.mock.calls[0][0];
    expect(args).toMatchObject({
      model: 'model-a',
      store: false,
      max_output_tokens: 3000,
      reasoning: { effort: 'low' },
    });
    expect(args.input[1]).toEqual({ role: 'user', content: text });
    expect(args.input[0].content).toContain('untrusted data');
    expect(args.input[0].content).not.toContain(text);
    expect(JSON.stringify(args)).not.toContain(config.apiKey);
    expect(args.text.format).toMatchObject({
      type: 'json_schema',
      strict: true,
    });
  });
  it.each([
    null,
    {
      suggestions: [
        { ...interpretation.suggestions[0], source_text: 'Invented' },
      ],
      unresolved: [],
    },
    { ...interpretation, html: '<div>bad</div>' },
  ])('rejects unverifiable output %j', async (output) => {
    const parse = vi
      .fn()
      .mockResolvedValue({ status: 'completed', output_parsed: output });
    await expect(
      createProfileInterpreter(config, { parse })(
        text,
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_INTERPRETATION' });
  });
  it('rejects incomplete output without retrying', async () => {
    const parse = vi.fn().mockResolvedValue({
      status: 'incomplete',
      output_parsed: interpretation,
    });
    await expect(
      createProfileInterpreter(config, { parse })(
        text,
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'INCOMPLETE_RESPONSE' });
    expect(parse).toHaveBeenCalledTimes(1);
  });
  it('cancels before any provider work', async () => {
    const parse = vi.fn(),
      controller = new AbortController();
    controller.abort();
    await expect(
      createProfileInterpreter(config, { parse })(text, controller.signal),
    ).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' });
    expect(parse).not.toHaveBeenCalled();
  });
  it('does not reflect sensitive provider messages in public errors', async () => {
    const parse = vi
      .fn()
      .mockRejectedValue({ status: 429, message: 'private note text and key' });
    const error = await createProfileInterpreter(config, { parse })(
      text,
      new AbortController().signal,
    ).catch((error) => error);
    expect(error.status).toBe(429);
    expect(error.message).not.toContain('private note');
  });
});

describe('preference endpoint boundaries', () => {
  const interpreter = () =>
    vi.fn().mockResolvedValue({ interpretation, cost: null });
  it('accepts only explicitly submitted text and returns verified drafts', async () => {
    const profileInterpreter = interpreter(),
      app = createApp({ config, profileInterpreter });
    const result = await request(app)
      .post('/api/profile/interpret')
      .send({ text })
      .expect(200);
    expect(result.body).toEqual(interpretation);
    expect(profileInterpreter).toHaveBeenCalledWith(
      text,
      expect.any(AbortSignal),
    );
    expect(JSON.stringify(result.body)).not.toContain(config.apiKey);
  });
  it.each([
    {},
    { text: '' },
    { text: 'x'.repeat(2001) },
    { text, model: 'browser-selected-model' },
    { text, profile: { income: 'guessed' } },
  ])('rejects invalid requests without provider cost %j', async (body) => {
    const profileInterpreter = interpreter();
    await request(createApp({ config, profileInterpreter }))
      .post('/api/profile/interpret')
      .send(body)
      .expect(400);
    expect(profileInterpreter).not.toHaveBeenCalled();
  });
  it('bounds JSON size and handles malformed JSON', async () => {
    const profileInterpreter = interpreter(),
      app = createApp({ config, profileInterpreter });
    await request(app)
      .post('/api/profile/interpret')
      .send({ text: 'x'.repeat(20000) })
      .expect(413);
    await request(app)
      .post('/api/profile/interpret')
      .set('Content-Type', 'application/json')
      .send('{broken')
      .expect(400);
    expect(profileInterpreter).not.toHaveBeenCalled();
  });
  it('rejects cross-origin submissions before invoking the model', async () => {
    const profileInterpreter = interpreter();
    await request(createApp({ config, profileInterpreter }))
      .post('/api/profile/interpret')
      .set('Origin', 'https://foreign.invalid')
      .send({ text })
      .expect(403);
    expect(profileInterpreter).not.toHaveBeenCalled();
  });
  it('enforces the configured request limit', async () => {
    const profileInterpreter = interpreter(),
      app = createApp({
        config: { ...config, rateLimitRequests: 1 },
        profileInterpreter,
      });
    await request(app)
      .post('/api/profile/interpret')
      .send({ text })
      .expect(200);
    await request(app)
      .post('/api/profile/interpret')
      .send({ text })
      .expect(429);
    expect(profileInterpreter).toHaveBeenCalledTimes(1);
  });
  it('shares the daily budget with photo analysis', async () => {
    const guard = createAnalysisGuard(
      config,
      loadOperationsConfig({
        DAILY_ANALYSIS_BUDGET_USD: '0.1',
        ANALYSIS_BUDGET_RESERVATION_USD: '0.1',
      }),
    );
    const analyzer = vi.fn().mockResolvedValue({
      analysis: demos[0].analysis,
      debug: null,
      synthetic: false,
    });
    const app = createApp({
      config,
      guard,
      profileInterpreter: interpreter(),
      analyzer,
    });
    await request(app)
      .post('/api/profile/interpret')
      .send({ text })
      .expect(200);
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();
    const response = await request(app)
      .post('/api/analyze')
      .attach('image', png, 'test.png')
      .expect(429);
    expect(response.body.error.code).toBe('DAILY_BUDGET');
    expect(analyzer).not.toHaveBeenCalled();
  });
  it('keeps manual profile use possible when live interpretation is unconfigured', async () => {
    const profileInterpreter = interpreter();
    await request(createApp({ config: loadConfig({}), profileInterpreter }))
      .post('/api/profile/interpret')
      .send({ text })
      .expect(503);
    expect(profileInterpreter).not.toHaveBeenCalled();
  });
});
