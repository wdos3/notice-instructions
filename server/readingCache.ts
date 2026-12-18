import { createHash, createHmac } from 'node:crypto';
import type { ZodType } from 'zod';
import type { AppConfig } from './config.js';
import { redisCommand, type OperationsConfig } from './operations.js';

const retentionSeconds = 7 * 24 * 60 * 60;
// Concurrent first uploads can both finish a model call. Both must return the
// stored winner so their users see the same reading.
const keepFirst = `
local saved = redis.call('GET', KEYS[1])
if saved then return saved end
redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
return ARGV[1]`;

export interface ReadingCache {
  read<T>(
    stage: 'posters' | 'overview',
    image: Buffer,
    schema: ZodType<T>,
    generate: () => Promise<T>,
  ): Promise<T>;
}

export function createReadingCache(
  config: AppConfig,
  { redisUrl, redisToken, namespace }: OperationsConfig,
  send = fetch,
): ReadingCache {
  const version = createHash('sha256')
    .update(
      JSON.stringify([
        'reading-v1',
        process.env.VERCEL_ENV ?? '',
        process.env.VERCEL_GIT_COMMIT_SHA ?? '',
        config.overview.model,
        config.overview.reasoningEffort,
        config.overview.maxOutputTokens,
        config.imageDetail,
        config.supportedLanguages,
      ]),
    )
    .digest('hex');
  return {
    async read(stage, image, schema, generate) {
      if (!redisUrl || !redisToken) return generate();
      const digest = createHmac('sha256', redisToken)
        .update(image)
        .digest('hex');
      const key = `${namespace}:reading:${version}:${stage}:${digest}`;
      try {
        const cached = await redisCommand(
          redisUrl,
          redisToken,
          ['GET', key],
          send,
        );
        if (typeof cached === 'string') return schema.parse(JSON.parse(cached));
      } catch {
        console.warn('READING_CACHE_READ_FAILED');
        return generate();
      }
      const result = schema.parse(await generate());
      try {
        const saved = await redisCommand(
          redisUrl,
          redisToken,
          ['EVAL', keepFirst, 1, key, JSON.stringify(result), retentionSeconds],
          send,
        );
        if (typeof saved !== 'string')
          throw new Error('Invalid cached reading.');
        return schema.parse(JSON.parse(saved));
      } catch {
        console.warn('READING_CACHE_WRITE_FAILED');
        return result;
      }
    },
  };
}
