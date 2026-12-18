import { describe, it, expect, vi } from 'vitest';
import sharp from 'sharp';
import request from 'supertest';
import { createOverviewReader } from './overview';
import { loadConfig } from './config';
import { createApp } from './app';
import { validateImage } from './image';
import { overviewFixture } from '../tests/overviewFixture';
import type { ProviderRequest } from './analyzer';
import { AppError } from './errors';
import { demos } from '../shared/fixtures';
import type { Overview } from '../shared/overview';

const config = loadConfig({
  OPENAI_API_KEY: 'fake-key',
  OPENAI_MODEL: 'full-model',
  OPENAI_REASONING_EFFORT: 'low',
  OPENAI_OVERVIEW_MODEL: 'quick-model',
  OPENAI_OVERVIEW_REASONING_EFFORT: 'minimal',
});
async function image() {
  const buffer = await sharp({
    create: { width: 2400, height: 3200, channels: 3, background: '#fff' },
  })
    .jpeg()
    .toBuffer();
  return validateImage({ buffer, mimetype: 'image/jpeg' }, config);
}
const response = () => ({
  status: 'completed',
  model: 'quick-model',
  service_tier: 'default',
  output_parsed: {
    ...overviewFixture(),
    grouping_identity: null as Overview['grouping_identity'],
    compact_facts: [],
    schedule: [],
    eligibility_summary: null,
    inferences: [],
    retake_reason: null,
  },
  usage: { input_tokens: 1000, output_tokens: 300 },
});
describe('small independent overview reader', () => {
  it('passes through the printed grouping identity separately from the display and ranking facts', async () => {
    const value = response();
    const identity = {
      headline: '네오플 채용연계형 인턴',
      organizer: '네오플',
      edition: '2027',
      role: '게임기획',
      application_window: '11.16(월)-30(월) 오전 11시',
      event_schedule: null,
      location: '제주/서울',
    };
    value.output_parsed.grouping_identity = identity;
    const parse = vi.fn().mockResolvedValue(value);
    const { result } = await createOverviewReader(config, { parse })(
      await image(),
      new AbortController().signal,
    );
    expect(result.overview.grouping_identity).toEqual(identity);
    expect(result.overview.points).toEqual(overviewFixture().points);
    expect(result.overview.topics).toEqual(overviewFixture().topics);
    expect(parse).toHaveBeenCalledOnce();
  });

  it.each([
    { year: 2026, quote: '11월 28일 (토) 오후 3시', point: 1, keep: true },
    { year: 2027, quote: '1월 11일 ~ 1월 15일', point: 1, keep: true },
    { year: 2031, quote: '11월 28일', point: 1, keep: false },
    { year: 2031, quote: '11월 28일', point: 1, keep: true, contextYear: 2031 },
    { year: 2026, quote: '2027년 11월 28일', point: 1, keep: false },
    { year: 2026, quote: '11월 28일', point: 0, keep: false },
  ])(
    'keeps a separately labeled plausible year without changing confirmed dates: %j',
    async ({ year, quote, point, keep, contextYear }) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-11-19T16:00:00Z'));
      try {
        const overview = overviewFixture();
        if (contextYear)
          overview.points[0].source_quote = `${contextYear}년 행사 안내`;
        overview.points[1] = {
          section: 'deadlines',
          text:
            year === 2027
              ? 'Course dates: January 11–15'
              : 'Seminar: November 28 at 3 PM',
          source_quote: quote,
        };
        const value = {
          ...response(),
          output_parsed: {
            ...overview,
            grouping_identity: null,
            compact_facts: [],
            schedule: [],
            eligibility_summary: null,
            inferences: [
              {
                text: `Likely year: ${year}`,
                basis: 'The printed schedule and recent posting context.',
                confidence: 0.99,
                date_year: { point, year },
              },
            ],
            retake_reason: null,
          },
        };
        const parse = vi.fn().mockResolvedValue(value);
        const result = await createOverviewReader(config, { parse })(
          await image(),
          new AbortController().signal,
        );
        const sent = parse.mock.calls[0][0] as ProviderRequest;
        expect(sent.input[1].content[0].text).toContain(
          '2026-11-20 in Asia/Seoul',
        );
        expect(sent.input[1].content[0].text).toContain(
          '2026-09-20 through 2026-11-20',
        );
        expect(result.result.overview.points).toEqual(overview.points);
        expect(result.result.inferences).toHaveLength(keep ? 1 : 0);
        if (keep)
          expect(result.result.inferences![0].basis).toContain(
            'Reference: 2026-11-20',
          );
        expect(parse).toHaveBeenCalledOnce();
      } finally {
        vi.useRealTimers();
      }
    },
  );
  it('keeps supported facts beside a retake and withholds inferences at or below 95%', async () => {
    const value = {
      ...response(),
      output_parsed: {
        ...response().output_parsed,
        retake_reason: 'Retake the bottom line without glare.',
        inferences: [0.94, 0.95, 0.951].map((confidence) => ({
          text: 'Contextual reading',
          basis: 'Partly readable heading',
          confidence,
          date_year: null,
        })),
      },
    };
    const result = await createOverviewReader(config, {
      parse: vi.fn().mockResolvedValue(value),
    })(await image(), new AbortController().signal);
    expect(result.result.inferences).toHaveLength(1);
    expect(result.result.inferences![0].confidence).toBe(0.951);
    expect(result.result.retake_reason).toContain('glare');
    expect(result.result.overview.points).toEqual(overviewFixture().points);
    expect(result.result.overview.uncertainties.join(' ')).toContain(
      'withheld',
    );
  });
  it.each(['ko,en', 'ko/en', ' KO '])(
    'accepts readable supported-language labels %j without another API call',
    async (language) => {
      const value = response();
      value.output_parsed.language = language;
      const parse = vi.fn().mockResolvedValue(value);
      const result = await createOverviewReader(config, { parse })(
        await image(),
        new AbortController().signal,
      );
      expect(result.result.overview.language).toBe(language);
      expect(parse).toHaveBeenCalledOnce();
    },
  );
  it('rejects a mixed label containing a disabled language', async () => {
    const value = response();
    value.output_parsed.language = 'ko,ja';
    const parse = vi.fn().mockResolvedValue(value);
    await expect(
      createOverviewReader(config, { parse })(
        await image(),
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_LANGUAGE' });
    expect(parse).toHaveBeenCalledOnce();
  });
  it('identifies a provider output limit without blaming the photograph or starting full analysis', async () => {
    const parse = vi.fn().mockResolvedValue({
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
    });
    await expect(
      createOverviewReader(config, { parse })(
        await image(),
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({
      code: 'OUTPUT_LIMIT',
      message: expect.stringContaining(
        'overview model, effort and output settings',
      ),
    });
    expect(parse).toHaveBeenCalledOnce();
  });
  it('keeps overview and detail minute limits separate while sharing guarded paid work', async () => {
    const settings = loadConfig({
      OPENAI_API_KEY: 'fake',
      OPENAI_MODEL: 'model',
      RATE_LIMIT_REQUESTS: '1',
      OVERVIEW_RATE_LIMIT_REQUESTS: '1',
    });
    const overviewReader = vi.fn().mockResolvedValue({
      result: { overview: overviewFixture(), timing_ms: 1 },
      cost: null,
      usage: {},
    });
    const analyzer = vi.fn().mockResolvedValue({
      analysis: demos[0].analysis,
      debug: null,
      synthetic: false,
    });
    const app = createApp({ config: settings, analyzer, overviewReader });
    const source = await image();
    await request(app)
      .post('/api/overview')
      .attach('image', source.bytes, 'a.jpg')
      .expect(200);
    await request(app)
      .post('/api/overview')
      .attach('image', source.bytes, 'b.jpg')
      .expect(429);
    await request(app)
      .post('/api/analyze')
      .attach('image', source.bytes, 'a.jpg')
      .expect(200);
    expect(overviewReader).toHaveBeenCalledOnce();
    expect(analyzer).toHaveBeenCalledOnce();
  });
  it('uses one smaller upright image, a short separate prompt/schema and configured model/effort without full diagrams', async () => {
    const parse = vi.fn().mockResolvedValue(response());
    const source = await image();
    const before = Buffer.from(source.bytes);
    const result = await createOverviewReader(config, { parse })(
      source,
      new AbortController().signal,
    );
    const sent = parse.mock.calls[0][0] as ProviderRequest;
    expect(sent.model).toBe('quick-model');
    expect(sent.reasoning).toEqual({ effort: 'minimal' });
    expect(sent.max_output_tokens).toBe(config.overview.maxOutputTokens);
    expect(sent.store).toBe(false);
    expect(sent.input[1].content).toHaveLength(2);
    expect(sent.input[0].content).toContain(
      'Create one entry per numbered round',
    );
    expect(JSON.stringify(sent.text.format.schema)).toContain(
      'grouping_identity',
    );
    expect(JSON.stringify(sent.text.format.schema)).not.toContain(
      'action_groups',
    );
    const metadata = await sharp(
      Buffer.from(sent.input[1].content[1].image_url.split(',')[1], 'base64'),
    ).metadata();
    expect(Math.max(metadata.width!, metadata.height!)).toBe(1800);
    expect(source.bytes.equals(before)).toBe(true);
    expect(parse).toHaveBeenCalledTimes(1);
    expect(result.result.overview).toEqual({
      ...overviewFixture(),
      compact_facts: [],
      grouping_identity: null,
      schedule: [],
      eligibility_summary: null,
    });
  });
  it('returns display fields only to clients that can read them', async () => {
    const overview = overviewFixture();
    overview.points[2] = {
      section: 'eligibility',
      text: 'Applicants must be at least 18.',
      source_quote: '만 18세 이상 지원 가능',
    };
    overview.eligibility_summary = {
      age: { text: '18+', point: 2 },
      citizenship: null,
      foreigners: null,
      education_employment: null,
    };
    overview.schedule = [
      {
        kind: 'event',
        label: 'Team A',
        date: 'Jul 13–30, 2027',
        time: null,
        source_quote: 'A팀 2027.7.13~7.30',
      },
      {
        kind: 'event',
        label: 'Team B',
        date: 'Aug 3–20, 2027',
        time: null,
        source_quote: 'B팀 2027.8.3~8.20',
      },
    ];
    const overviewReader = vi.fn().mockResolvedValue({
      result: { overview, timing_ms: 1 },
      cost: null,
      usage: {},
    });
    const app = createApp({ config, overviewReader });
    const source = await image();
    const current = await request(app)
      .post('/api/overview')
      .field('overview_format', 'schedule_and_eligibility')
      .attach('image', source.bytes, 'trip.jpg')
      .expect(200);
    expect(current.body.overview.schedule).toEqual(overview.schedule);
    expect(current.body.overview.eligibility_summary).toEqual(
      overview.eligibility_summary,
    );
    const scheduleOnly = await request(app)
      .post('/api/overview')
      .field('include_schedule', 'true')
      .attach('image', source.bytes, 'trip.jpg')
      .expect(200);
    expect(scheduleOnly.body.overview.schedule).toEqual(overview.schedule);
    expect(scheduleOnly.body.overview).not.toHaveProperty(
      'eligibility_summary',
    );
    const cached = await request(app)
      .post('/api/overview')
      .attach('image', source.bytes, 'trip.jpg')
      .expect(200);
    expect(cached.body.overview).not.toHaveProperty('schedule');
    expect(cached.body.overview).not.toHaveProperty('eligibility_summary');
  });
  it.each(['malformed', 'incomplete', 'unsupported', 'unreadable'])(
    'rejects %s responses without full-analysis fallback',
    async (type) => {
      const value = response();
      if (type === 'malformed')
        (value.output_parsed as unknown) = { title: 'Bad' };
      if (type === 'incomplete') value.status = 'incomplete';
      if (type === 'unsupported') value.output_parsed.language = 'xx';
      if (type === 'unreadable')
        Object.assign(value.output_parsed, {
          status: 'unreadable',
          points: [],
          topics: [],
          audience: null,
          purpose: 'unknown',
          purpose_point: null,
          uncertainties: ['Small print cannot be read'],
        });
      const parse = vi.fn().mockResolvedValue(value);
      await expect(
        createOverviewReader(config, { parse })(
          await image(),
          new AbortController().signal,
        ),
      ).rejects.toBeInstanceOf(AppError);
      expect(parse).toHaveBeenCalledTimes(1);
    },
  );
  it('aborts before spending credits and maps provider timeouts', async () => {
    const parse = vi
      .fn()
      .mockRejectedValue({ name: 'APIConnectionTimeoutError' });
    const reader = createOverviewReader(config, { parse });
    const source = await image();
    const controller = new AbortController();
    controller.abort();
    await expect(reader(source, controller.signal)).rejects.toMatchObject({
      code: 'REQUEST_CANCELLED',
    });
    expect(parse).not.toHaveBeenCalled();
    await expect(
      reader(source, new AbortController().signal),
    ).rejects.toMatchObject({ code: 'API_TIMEOUT' });
  });
  it('shares upload validation/security and never calls the full analyzer at the overview endpoint', async () => {
    const analyzer = vi.fn();
    const overviewReader = vi.fn().mockResolvedValue({
      result: { overview: overviewFixture(), timing_ms: 123 },
      cost: null,
      usage: {},
    });
    const app = createApp({ config, analyzer, overviewReader });
    const source = await image();
    await request(app)
      .post('/api/overview')
      .attach('image', source.bytes, 'notice.jpg')
      .expect(200);
    await request(app)
      .post('/api/overview')
      .attach('image', Buffer.from('fake'), 'notice.jpg')
      .expect(415);
    await request(app)
      .post('/api/overview')
      .set('Origin', 'https://elsewhere.test')
      .attach('image', source.bytes, 'notice.jpg')
      .expect(403);
    await request(app)
      .post('/api/overview')
      .field('model', 'browser-choice')
      .attach('image', source.bytes, 'notice.jpg')
      .expect(400);
    expect(analyzer).not.toHaveBeenCalled();
    expect(overviewReader).toHaveBeenCalledTimes(1);
  });
});
