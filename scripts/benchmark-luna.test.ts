import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demos } from '../shared/fixtures';
import { createSchedule, benchmarkConfigSchema } from './benchmark-utils';
import { runBenchmark } from './benchmark-luna';
import example from './luna-benchmark.example.json';

const sdk = vi.hoisted(() => ({ parse: vi.fn(), construct: vi.fn() }));
vi.mock('openai', () => ({
  default: class {
    responses = { parse: sdk.parse };
    constructor(options: unknown) {
      sdk.construct(options);
    }
  },
}));
const directories: string[] = [];
const root = process.cwd();
let originalEnvironment: NodeJS.ProcessEnv;

beforeEach(() => {
  originalEnvironment = { ...process.env };
  process.env.OPENAI_API_KEY = 'test-only-not-a-real-key';
  sdk.parse.mockReset();
  sdk.construct.mockClear();
  vi.spyOn(console, 'info').mockImplementation(() => {});
  sdk.parse.mockImplementation(async (request) => ({
    status: 'completed',
    model: request.model,
    service_tier: request.service_tier,
    reasoning: request.reasoning,
    output_parsed: structuredClone(demos[0].analysis),
    usage: {
      input_tokens: 1000,
      output_tokens: 100,
      total_tokens: 1100,
      input_tokens_details: { cached_tokens: 0, cache_write_tokens: 500 },
      output_tokens_details: { reasoning_tokens: 10 },
    },
  }));
});

afterEach(async () => {
  vi.restoreAllMocks();
  process.env = originalEnvironment;
  process.exitCode = 0;
  for (const directory of directories.splice(0)) {
    const target = path.resolve(directory);
    const intendedRoot = path.resolve(root, '.evaluation');
    if (
      path.dirname(target) !== intendedRoot ||
      !path.basename(target).startsWith('benchmark-test-')
    )
      throw new Error('Unexpected test cleanup target.');
    await fs.rm(target, { recursive: true, force: true });
  }
});

async function testConfiguration(retain = true) {
  await fs.mkdir(path.join(root, '.evaluation'), { recursive: true });
  const directory = await fs.mkdtemp(
    path.join(root, '.evaluation', 'benchmark-test-'),
  );
  directories.push(directory);
  const imagePath = path.join(directory, 'test.png');
  await sharp({
    create: { width: 32, height: 32, channels: 3, background: 'white' },
  })
    .png()
    .toFile(imagePath);
  const config = benchmarkConfigSchema.parse({
    ...example,
    output_directory: path.join(directory, 'run'),
    retain_results: retain,
    repetitions: 1,
    concurrency: 1,
    images: [{ id: 'test-image', path: imagePath }],
    configurations: example.configurations.slice(0, 2),
  });
  const configFile = path.join(directory, 'config.json');
  await fs.writeFile(configFile, JSON.stringify(config));
  return { directory, config, configFile };
}
async function journal(directory: string) {
  return (
    await fs.readFile(path.join(directory, 'run', 'metrics.jsonl'), 'utf8')
  )
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

describe('benchmark execution without API credits', () => {
  it('dry-runs original validation and hashing without constructing an SDK or creating run artifacts', async () => {
    const { configFile, directory } = await testConfiguration();
    await runBenchmark(configFile, { dryRun: true, resume: false });
    expect(sdk.construct).not.toHaveBeenCalled();
    expect(sdk.parse).not.toHaveBeenCalled();
    await expect(fs.stat(path.join(directory, 'run'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
  });

  it('uses the production analyzer with explicit effort/Standard tier, retains results, and resumes without paid retries', async () => {
    const { configFile, directory, config } = await testConfiguration();
    await runBenchmark(configFile, { dryRun: false, resume: false });
    expect(sdk.construct).toHaveBeenCalledWith(
      expect.objectContaining({
        maxRetries: 0,
        baseURL: 'https://api.openai.com/v1',
      }),
    );
    expect(sdk.parse).toHaveBeenCalledTimes(2);
    for (const [request] of sdk.parse.mock.calls) {
      expect(request.reasoning).toEqual({ effort: 'medium' });
      expect(request.service_tier).toBe('default');
      expect(request.store).toBe(false);
      expect(request.input[1].content[1].image_url).toMatch(
        /^data:image\/png;base64,/,
      );
    }
    const finished = (await journal(directory)).filter(
      (record) => record.event === 'finished',
    );
    expect(finished).toHaveLength(2);
    expect(finished.every((record) => record.eligible_for_comparison)).toBe(
      true,
    );
    const retained = JSON.parse(
      await fs.readFile(
        path.join(
          directory,
          'run',
          'results',
          `${createSchedule(config)[0].id}.json`,
        ),
        'utf8',
      ),
    );
    expect(retained.output_parsed).toEqual(demos[0].analysis);
    expect(retained.normalized_result.analysis.document.title_english).toBe(
      demos[0].analysis.document.title_english,
    );
    const calls = sdk.parse.mock.calls.length;
    await runBenchmark(configFile, { dryRun: false, resume: true });
    expect(sdk.parse).toHaveBeenCalledTimes(calls);
    await expect(
      runBenchmark(configFile, { dryRun: false, resume: false }),
    ).rejects.toThrow('already exists');
    await fs.writeFile(
      configFile,
      JSON.stringify({ ...config, concurrency: 2 }),
    );
    await expect(
      runBenchmark(configFile, { dryRun: false, resume: true }),
    ).rejects.toThrow('identity changed');
    expect(sdk.parse).toHaveBeenCalledTimes(calls);
  });

  it('retains a failed authentication attempt, stops the run, and never logs credentials or provider messages', async () => {
    const { configFile, directory } = await testConfiguration(false);
    sdk.parse.mockRejectedValue({
      status: 401,
      code: 'invalid_api_key',
      message: 'private-original-image-and-key',
    });
    await runBenchmark(configFile, { dryRun: false, resume: false });
    expect(sdk.parse).toHaveBeenCalledTimes(1);
    const text = await fs.readFile(
      path.join(directory, 'run', 'metrics.jsonl'),
      'utf8',
    );
    expect(text).not.toContain('private-original-image-and-key');
    expect(text).not.toContain('test-only-not-a-real-key');
    const finished = (await journal(directory)).filter(
      (record) => record.event === 'finished',
    );
    expect(finished[0].failure.category).toBe('API_INVALID_KEY');
    expect(finished[0].cost.estimated_cost_usd).toBeNull();
    await expect(
      runBenchmark(configFile, { dryRun: false, resume: true }),
    ).rejects.toThrow('cannot be resumed');
    expect(sdk.parse).toHaveBeenCalledTimes(1);
    await expect(
      fs.stat(path.join(directory, 'run', 'results')),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('does not repeat unresolved attempts after interruption and excludes a returned configuration mismatch', async () => {
    const { configFile, directory, config } = await testConfiguration();
    sdk.parse.mockImplementationOnce(async (request) => ({
      status: 'completed',
      model: request.model,
      service_tier: 'priority',
      reasoning: request.reasoning,
      output_parsed: structuredClone(demos[0].analysis),
    }));
    await runBenchmark(configFile, { dryRun: false, resume: false });
    const all = await journal(directory);
    const firstId = createSchedule(config)[0].id;
    const first = all.find(
      (record) => record.event === 'finished' && record.attempt.id === firstId,
    );
    expect(first.eligible_for_comparison).toBe(false);
    expect(first.cost.estimated_cost_usd).toBeNull();
    const truncated = all.filter(
      (record) =>
        !(record.event === 'finished' && record.attempt.id === firstId),
    );
    await fs.writeFile(
      path.join(directory, 'run', 'metrics.jsonl'),
      truncated.map((record) => JSON.stringify(record) + '\n').join(''),
    );
    const calls = sdk.parse.mock.calls.length;
    await runBenchmark(configFile, { dryRun: false, resume: true });
    expect(sdk.parse).toHaveBeenCalledTimes(calls);
    expect(
      (await journal(directory)).find(
        (record) =>
          record.event === 'finished' && record.attempt.id === firstId,
      ).outcome,
    ).toBe('interrupted');
  });
});
