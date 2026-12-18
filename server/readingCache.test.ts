import { expect, it, vi } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from './app';
import { loadConfig } from './config';
import { loadOperationsConfig } from './operations';
import { createReadingCache } from './readingCache';
import { readUsage } from './cost';
import { overviewFixture } from '../tests/overviewFixture';
import { posterFixture } from '../tests/posterFixture';

it('shares first-pass readings across app instances and keeps the first result for a concurrent upload', async () => {
  const config = loadConfig({
    OPENAI_API_KEY: 'test-key',
    OPENAI_MODEL: 'test-model',
  });
  const shared = loadOperationsConfig({
    UPSTASH_REDIS_REST_URL: 'https://readings.example',
    UPSTASH_REDIS_REST_TOKEN: 'test-token',
  });
  const values = new Map<string, string>();
  const send = vi.fn<typeof fetch>(async (_url, options) => {
    const command = JSON.parse(options!.body as string);
    if (command[0] === 'GET')
      return Response.json({ result: values.get(command[1]) ?? null });
    const [operation, , keys, key, value, ttl] = command;
    expect([operation, keys, ttl]).toEqual(['EVAL', 1, 7 * 24 * 60 * 60]);
    if (!values.has(key)) values.set(key, value);
    return Response.json({ result: values.get(key) });
  });
  const image = await sharp({
    create: { width: 80, height: 100, channels: 3, background: 'white' },
  })
    .png()
    .toBuffer();
  const posterDetector = vi.fn(async () => ({
    result: posterFixture(),
    cost: 0,
  }));
  let arrivals = 0;
  let releaseReadings!: () => void;
  const bothReading = new Promise<void>((resolve) => {
    releaseReadings = resolve;
  });
  const reader = (kind: 'event' | 'research') =>
    vi.fn(async () => {
      if (++arrivals === 2) releaseReadings();
      await bothReading;
      return {
        result: { overview: overviewFixture(kind), timing_ms: 1 },
        cost: 0,
        usage: readUsage(null),
      };
    });
  const firstOverview = reader('event');
  const otherOverview = reader('research');
  const applications = [firstOverview, otherOverview].map((overviewReader) =>
    createApp({
      config,
      operations: loadOperationsConfig({}),
      posterDetector,
      overviewReader,
      readingCache: createReadingCache(config, shared, send),
    }),
  );

  const scan = (index: number, route: string, name: string, bytes = image) =>
    request(applications[index])
      .post(`/api/${route}`)
      .attach('image', bytes, name)
      .expect(200);

  const initial = await scan(0, 'posters', 'board.png');
  const repeated = await scan(1, 'posters', 'renamed-board.png');
  expect(repeated.body).toEqual(initial.body);
  expect(posterDetector).toHaveBeenCalledOnce();

  const readings = await Promise.all([
    scan(0, 'overview', 'poster.png'),
    scan(1, 'overview', 'renamed-poster.png'),
  ]);
  expect(readings[0].body).toEqual(readings[1].body);
  expect(values.size).toBe(2);
  expect(firstOverview).toHaveBeenCalledOnce();
  expect(otherOverview).toHaveBeenCalledOnce();
  const later = await scan(1, 'overview', 'another-name.png');
  expect(later.body).toEqual(readings[0].body);
  expect(otherOverview).toHaveBeenCalledOnce();

  const otherImage = await sharp(image).flop().negate().png().toBuffer();
  await scan(0, 'posters', 'board.png', otherImage);
  expect(posterDetector).toHaveBeenCalledTimes(2);
  expect(values.size).toBe(3);
  expect([...values.keys()].every((key) => !key.includes('board'))).toBe(true);
});
