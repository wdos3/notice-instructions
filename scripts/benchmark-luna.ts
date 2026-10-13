import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { analysisSchema, type AnalysisResult } from '../shared/schema.js';
import {
  createDocumentAnalyzer,
  type ProviderRequest,
} from '../server/analyzer.js';
import { loadConfig } from '../server/config.js';
import { AppError } from '../server/errors.js';
import { validateImage, type ValidatedImage } from '../server/image.js';
import { loadInstructions } from '../server/instructions.js';
import {
  benchmarkConfigSchema,
  createSchedule,
  distribution,
  estimateBenchmarkCost,
  evaluationOutputPath,
  readBenchmarkUsage,
  safeFailure,
  sha256,
  stableJson,
  type BenchmarkConfig,
  type ScheduledAttempt,
} from './benchmark-utils.js';

const harnessVersion = 1;
const sourceFiles = [
  'scripts/benchmark-luna.ts',
  'scripts/benchmark-utils.ts',
  'server/analyzer.ts',
  'server/instructions.ts',
  'server/image.ts',
  'server/config.ts',
  'server/cost.ts',
  'server/errors.ts',
  'shared/schema.ts',
];
interface AttemptRecord {
  event: 'started' | 'provider_started' | 'finished';
  attempt: ScheduledAttempt;
  at: string;
  outcome?: 'success' | 'failed' | 'interrupted';
  provider_called?: boolean | null;
  [key: string]: unknown;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function safeMetadataString(value: unknown): string | null {
  return typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,160}$/.test(value)
    ? value
    : null;
}

export function summarizeAttempts(
  records: AttemptRecord[],
  config: BenchmarkConfig,
) {
  const finished = records.filter((record) => record.event === 'finished');
  return {
    generated_at: new Date().toISOString(),
    scheduled: createSchedule(config).length,
    finished: finished.length,
    success: finished.filter((record) => record.outcome === 'success').length,
    failed: finished.filter((record) => record.outcome === 'failed').length,
    interrupted: finished.filter((record) => record.outcome === 'interrupted')
      .length,
    configurations: config.configurations.map((configuration) => {
      const rows = finished.filter(
        (record) => record.attempt.configuration_id === configuration.id,
      );
      const accepted = rows.filter((record) => record.outcome === 'success');
      const successful = accepted.filter(
        (record) => record.eligible_for_comparison === true,
      );
      const times = (source: AttemptRecord[], key: string) =>
        source.flatMap((record) =>
          typeof record[key] === 'number' ? [record[key] as number] : [],
        );
      const costs = rows.flatMap((record) =>
        typeof object(record.cost).estimated_cost_usd === 'number'
          ? [object(record.cost).estimated_cost_usd as number]
          : [],
      );
      return {
        configuration_id: configuration.id,
        model: configuration.model,
        reasoning_effort: configuration.reasoning_effort,
        scheduled: config.images.length * config.repetitions,
        finished: rows.length,
        success: accepted.length,
        comparable_success: successful.length,
        configuration_mismatch_success: accepted.length - successful.length,
        failed: rows.filter((record) => record.outcome === 'failed').length,
        interrupted: rows.filter((record) => record.outcome === 'interrupted')
          .length,
        successful_analyzer_ms: distribution(
          times(successful, 'analyzer_duration_ms'),
        ),
        successful_provider_ms: distribution(
          times(successful, 'provider_duration_ms'),
        ),
        all_finished_wall_ms: distribution(times(rows, 'wall_duration_ms')),
        estimated_known_cost_usd: costs.reduce((sum, value) => sum + value, 0),
        cost_known_attempts: costs.length,
        cost_unknown_attempts: rows.length - costs.length,
      };
    }),
    limitations: [
      'API/analyzer timings exclude browser upload, UI rendering and mobile networking.',
      'Configured concurrency may overlap requests and affect latency/cache state.',
      'Costs use configured Standard base prices only when all reported categories and the returned model/tier are confirmed. They exclude unknown regional premiums and are not an invoice. Inputs over 272000 tokens have unknown cost unless long-context pricing is added.',
      'Interrupted or failed requests may have been billed; unknown usage is never treated as free.',
      'Resume never repeats any previously started request.',
    ],
  };
}

async function readJson(file: string): Promise<unknown> {
  const stat = await fs.stat(file);
  if (stat.size > 64 * 1024)
    throw new Error('Configuration must be at most 64 KiB.');
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

async function assertNoOutputSymlinks(root: string, output: string) {
  const relative = path.relative(root, output);
  let current = root;
  for (const segment of relative.split(path.sep)) {
    current = path.join(current, segment);
    try {
      const stat = await fs.lstat(current);
      if (stat.isSymbolicLink() || !stat.isDirectory())
        throw new Error(
          'Evaluation output ancestors must be real directories.',
        );
    } catch (error) {
      if (object(error).code !== 'ENOENT') throw error;
    }
  }
}

async function readJournal(
  file: string,
  schedule: ScheduledAttempt[],
): Promise<AttemptRecord[]> {
  const text = await fs.readFile(file, 'utf8');
  if (text && !text.endsWith('\n'))
    throw new Error(
      'Journal ends with an incomplete record. Do not rerun unknown requests.',
    );
  const records: AttemptRecord[] = [];
  const states = new Map<string, string>();
  for (const line of text.split('\n').filter(Boolean)) {
    const record = JSON.parse(line) as AttemptRecord;
    if (
      !record ||
      !['started', 'provider_started', 'finished'].includes(record.event) ||
      !schedule.some(
        (attempt) => stableJson(attempt) === stableJson(record.attempt),
      )
    )
      throw new Error('Journal does not match the immutable schedule.');
    const previous = states.get(record.attempt.id);
    if (
      (record.event === 'started' && previous !== undefined) ||
      (record.event === 'provider_started' && previous !== 'started') ||
      (record.event === 'finished' &&
        !['started', 'provider_started'].includes(previous ?? ''))
    )
      throw new Error('Journal contains duplicate or out-of-order requests.');
    states.set(record.attempt.id, record.event);
    records.push(record);
  }
  return records;
}

function requestHashes(request: ProviderRequest) {
  return {
    prompt: sha256(
      stableJson({
        systemPrompt: request.input[0].content,
        imageRequest: request.input[1].content[0].text,
      }),
    ),
    schema: sha256(stableJson(request.text.format)),
    image: sha256(request.input[1].content[1].image_url),
  };
}

export async function runBenchmark(
  configPath: string,
  options: { dryRun: boolean; resume: boolean },
): Promise<void> {
  const root = process.cwd();
  dotenv.config({ path: path.join(root, '.env'), quiet: true });
  let config: BenchmarkConfig;
  try {
    config = benchmarkConfigSchema.parse(await readJson(configPath));
  } catch {
    throw new Error(
      'Benchmark configuration is invalid. Check the documented JSON shape and unique identifiers.',
    );
  }
  const outputDirectory = evaluationOutputPath(root, config.output_directory);
  await assertNoOutputSymlinks(root, outputDirectory);
  const appConfig = { ...loadConfig(), pricing: {} };
  const instructions = await loadInstructions(appConfig.supportedLanguages);
  const promptsHash = sha256(stableJson(instructions));
  const schemaHash = sha256(
    stableJson(zodTextFormat(analysisSchema, 'notice_instructions')),
  );
  const sourceHashes = Object.fromEntries(
    await Promise.all(
      sourceFiles.map(async (file) => [
        file,
        sha256(await fs.readFile(path.join(root, file))),
      ]),
    ),
  );
  const images = new Map<string, ValidatedImage>();
  const imageMetadata = [];
  for (const entry of config.images) {
    const file = path.resolve(root, entry.path);
    const stat = await fs.stat(file);
    if (!stat.isFile() || stat.size > appConfig.maxImageBytes)
      throw new Error(
        'A benchmark image is missing, not a file, or over the image limit.',
      );
    const bytes = await fs.readFile(file);
    const mime =
      bytes[0] === 0xff
        ? 'image/jpeg'
        : bytes[0] === 0x89
          ? 'image/png'
          : 'image/webp';
    const image = await validateImage(
      { buffer: bytes, mimetype: mime },
      appConfig,
    );
    images.set(entry.id, image);
    imageMetadata.push({
      id: entry.id,
      path: file,
      sha256: sha256(bytes),
      bytes: bytes.length,
      mime: image.mime,
      width: image.width,
      height: image.height,
    });
  }
  const sdkPackage = object(
    JSON.parse(
      await fs.readFile(
        path.join(root, 'node_modules/openai/package.json'),
        'utf8',
      ),
    ),
  );
  const schedule = createSchedule(config);
  const identity = {
    harness_version: harnessVersion,
    config: {
      ...config,
      output_directory: outputDirectory,
      images: imageMetadata,
    },
    source_sha256: sourceHashes,
    effective_prompt_sha256: promptsHash,
    structured_output_schema_sha256: schemaHash,
    sdk_version: sdkPackage.version,
    node_version: process.version,
    analyzer_settings: {
      supported_languages: appConfig.supportedLanguages,
      image_detail: appConfig.imageDetail,
      max_image_bytes: appConfig.maxImageBytes,
      max_image_pixels: appConfig.maxImagePixels,
      timeout_ms: appConfig.timeoutMs,
      max_output_tokens: appConfig.maxOutputTokens,
      sdk_retries: 0,
      requested_service_tier: 'default',
      api_base_url: 'https://api.openai.com/v1',
      store: false,
    },
    schedule,
  };
  const identityHash = sha256(stableJson(identity));
  if (options.dryRun) {
    console.info(
      JSON.stringify({
        event: 'dry_run_valid',
        requests: schedule.length,
        images: images.size,
        configurations: config.configurations.length,
        concurrency: config.concurrency,
        retain_results: config.retain_results,
        identity_sha256: identityHash,
        api_calls: 0,
      }),
    );
    return;
  }
  if (!appConfig.apiKey)
    throw new Error(
      'OPENAI_API_KEY must be configured server-side before running this paid benchmark.',
    );
  const manifestFile = path.join(outputDirectory, 'manifest.json');
  const journalFile = path.join(outputDirectory, 'metrics.jsonl');
  let records: AttemptRecord[] = [];
  if (options.resume) {
    const manifest = object(
      JSON.parse(await fs.readFile(manifestFile, 'utf8')),
    );
    if (
      manifest.identity_sha256 !== identityHash ||
      stableJson(manifest.identity) !== stableJson(identity)
    )
      throw new Error(
        'Resume blocked: configuration, source, SDK, settings, prompt, schema, or image identity changed.',
      );
    records = await readJournal(journalFile, schedule);
  } else {
    try {
      await fs.mkdir(outputDirectory);
    } catch (error) {
      if (object(error).code === 'EEXIST')
        throw new Error(
          'Output directory already exists. Use --resume with the identical configuration, or choose a fresh directory.',
        );
      if (object(error).code !== 'ENOENT') throw error;
      await fs.mkdir(path.dirname(outputDirectory), { recursive: true });
      await fs.mkdir(outputDirectory);
    }
    await fs.writeFile(
      manifestFile,
      JSON.stringify(
        {
          created_at: new Date().toISOString(),
          identity_sha256: identityHash,
          identity,
        },
        null,
        2,
      ) + '\n',
      { flag: 'wx' },
    );
    await fs.writeFile(journalFile, '', { flag: 'wx' });
  }
  if (config.retain_results)
    await fs.mkdir(path.join(outputDirectory, 'results'), { recursive: true });
  let appendQueue = Promise.resolve();
  const append = (record: AttemptRecord) => {
    appendQueue = appendQueue.then(async () => {
      await fs.appendFile(journalFile, JSON.stringify(record) + '\n', {
        flush: true,
      });
      records.push(record);
      if (record.event === 'finished') await saveSummary();
    });
    return appendQueue;
  };
  const saveSummary = async () => {
    await fs.writeFile(
      path.join(outputDirectory, 'summary.tmp'),
      JSON.stringify(summarizeAttempts(records, config), null, 2) + '\n',
    );
    await fs.rename(
      path.join(outputDirectory, 'summary.tmp'),
      path.join(outputDirectory, 'summary.json'),
    );
  };
  const finishedIds = new Set(
    records
      .filter((record) => record.event === 'finished')
      .map((record) => record.attempt.id),
  );
  const started = records.filter((record) => record.event === 'started');
  for (const record of started) {
    if (!finishedIds.has(record.attempt.id)) {
      await append({
        event: 'finished',
        attempt: record.attempt,
        at: new Date().toISOString(),
        outcome: 'interrupted',
        provider_called: records.some(
          (row) =>
            row.event === 'provider_started' &&
            row.attempt.id === record.attempt.id,
        ),
        usage: readBenchmarkUsage(null),
        cost: {
          estimated_cost_usd: null,
          unavailable_reason: 'interrupted_request_usage_unknown',
        },
        failure: { category: 'INTERRUPTED_PREVIOUS_PROCESS', stop_run: false },
      });
    }
  }
  if (records.some((record) => object(record.failure).stop_run === true))
    throw new Error(
      'This run stopped on authentication, quota, or changed configuration. It cannot be resumed automatically.',
    );
  const startedIds = new Set(started.map((record) => record.attempt.id));
  const pending = schedule.filter((attempt) => !startedIds.has(attempt.id));
  const client = new OpenAI({
    apiKey: appConfig.apiKey,
    baseURL: 'https://api.openai.com/v1',
    timeout: appConfig.timeoutMs,
    maxRetries: 0,
  });
  let next = 0;
  let stopped = false;
  let activeProviders = 0;
  const runAttempt = async (attempt: ScheduledAttempt) => {
    const configuration = config.configurations.find(
      (entry) => entry.id === attempt.configuration_id,
    )!;
    const image = images.get(attempt.image_id)!;
    const wallStart = performance.now();
    let providerDuration: number | null = null;
    let providerStartAt: string | null = null;
    let providerEndAt: string | null = null;
    let providerOverlap = 0;
    let response: Record<string, unknown> | null = null;
    let providerFailure: unknown;
    let rawParsed: unknown = null;
    let result: AnalysisResult | null = null;
    let failure: ReturnType<typeof safeFailure> | null = null;
    let analyzerDuration: number | null = null;
    await append({
      event: 'started',
      attempt,
      at: new Date().toISOString(),
      provider_called: false,
    });
    console.info(
      JSON.stringify({
        event: 'attempt_started',
        id: attempt.id,
        order: attempt.order,
        total: schedule.length,
      }),
    );
    const analyzer = createDocumentAnalyzer(appConfig, {
      parse: async (request) => {
        const hashes = requestHashes(request);
        if (
          hashes.prompt !== promptsHash ||
          hashes.schema !== schemaHash ||
          hashes.image !==
            sha256(
              `data:${image.mime};base64,${image.bytes.toString('base64')}`,
            ) ||
          request.model !== configuration.model ||
          request.max_output_tokens !== appConfig.maxOutputTokens ||
          request.store !== false ||
          request.input[1].content[1].detail !== appConfig.imageDetail
        )
          throw new AppError(
            'BENCHMARK_REQUEST_CHANGED',
            'Benchmark request identity changed.',
            503,
          );
        await append({
          event: 'provider_started',
          attempt,
          at: new Date().toISOString(),
          provider_called: true,
        });
        const apiStart = performance.now();
        providerStartAt = new Date().toISOString();
        providerOverlap = activeProviders++;
        try {
          const parsed = await client.responses.parse({
            ...request,
            reasoning: { effort: configuration.reasoning_effort },
            service_tier: 'default',
          });
          response = parsed as unknown as Record<string, unknown>;
          // The analyzer normalizes its parsed object in place; snapshot first for independent source review.
          if (config.retain_results)
            rawParsed = structuredClone(parsed.output_parsed);
          return parsed;
        } catch (error) {
          providerFailure = error;
          throw error;
        } finally {
          activeProviders--;
          providerDuration = performance.now() - apiStart;
          providerEndAt = new Date().toISOString();
        }
      },
    });
    const analyzerStart = performance.now();
    try {
      result = await analyzer(image, configuration.model);
    } catch (error) {
      failure = safeFailure(error, providerFailure);
      if (failure.stop_run) stopped = true;
    } finally {
      analyzerDuration = performance.now() - analyzerStart;
    }
    const metadata = object(response);
    const usage = readBenchmarkUsage(metadata.usage);
    const returnedModel = safeMetadataString(metadata.model);
    const returnedTier = safeMetadataString(metadata.service_tier);
    const returnedEffort = safeMetadataString(
      object(metadata.reasoning).effort,
    );
    const cost =
      returnedModel !== configuration.model
        ? {
            estimated_cost_usd: null,
            uncached_input_tokens: null,
            unavailable_reason: 'returned_model_mismatch',
          }
        : estimateBenchmarkCost(usage, configuration.pricing, returnedTier);
    const record: AttemptRecord = {
      event: 'finished',
      attempt,
      at: new Date().toISOString(),
      outcome: result ? 'success' : 'failed',
      requested_model: configuration.model,
      returned_model: returnedModel,
      requested_reasoning_effort: configuration.reasoning_effort,
      returned_reasoning_effort: returnedEffort,
      returned_reasoning_mode: safeMetadataString(
        object(metadata.reasoning).mode,
      ),
      returned_reasoning_context: safeMetadataString(
        object(metadata.reasoning).context,
      ),
      requested_service_tier: 'default',
      returned_service_tier: returnedTier,
      api_response_status: safeMetadataString(metadata.status),
      model_matches_request: returnedModel === configuration.model,
      reasoning_matches_request:
        returnedEffort === configuration.reasoning_effort,
      eligible_for_comparison:
        result !== null &&
        returnedModel === configuration.model &&
        returnedEffort === configuration.reasoning_effort &&
        returnedTier === 'default',
      provider_called: providerStartAt !== null,
      provider_start_at: providerStartAt,
      provider_end_at: providerEndAt,
      concurrent_provider_requests_at_start: providerOverlap,
      sdk_max_retries: 0,
      provider_attempts: providerStartAt === null ? 0 : 1,
      provider_duration_ms: providerDuration,
      analyzer_duration_ms: analyzerDuration,
      wall_duration_ms: performance.now() - wallStart,
      usage,
      cost,
      schema_validation: result ? 'valid' : 'not_accepted',
      uncertainty_count: result?.analysis.uncertainties.length ?? null,
      action_count: result?.analysis.action_flow.length ?? null,
      failure,
    };
    if (config.retain_results)
      await fs.writeFile(
        path.join(outputDirectory, 'results', `${attempt.id}.json`),
        JSON.stringify(
          { attempt, output_parsed: rawParsed, normalized_result: result },
          null,
          2,
        ) + '\n',
        { flag: 'wx' },
      );
    await append(record);
    console.info(
      JSON.stringify({
        event: 'attempt_finished',
        id: attempt.id,
        outcome: record.outcome,
        analyzer_duration_ms: Math.round(analyzerDuration),
        provider_duration_ms:
          providerDuration === null ? null : Math.round(providerDuration),
        failure_category: failure?.category ?? null,
      }),
    );
  };
  await Promise.all(
    Array.from({ length: config.concurrency }, async () => {
      while (!stopped && next < pending.length) {
        const attempt = pending[next++];
        await runAttempt(attempt);
      }
    }),
  );
  await saveSummary();
  console.info(
    JSON.stringify({
      event: 'benchmark_finished',
      finished: records.filter((record) => record.event === 'finished').length,
      scheduled: schedule.length,
      stopped,
      output_directory: path.relative(root, outputDirectory),
    }),
  );
  if (stopped) process.exitCode = 1;
}

async function main() {
  const args = process.argv.slice(2);
  const configPath = args.find((argument) => !argument.startsWith('--'));
  if (
    !configPath ||
    args.filter((argument) => !argument.startsWith('--')).length !== 1 ||
    args.some(
      (argument) =>
        argument.startsWith('--') &&
        !['--dry-run', '--resume'].includes(argument),
    )
  )
    throw new Error(
      'Usage: npm run benchmark:luna -- <config.json> [--dry-run] [--resume]',
    );
  await runBenchmark(path.resolve(configPath), {
    dryRun: args.includes('--dry-run'),
    resume: args.includes('--resume'),
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch(() => {
    // Provider/decoder/filesystem errors can contain document or credential data; diagnostics use safe categories only.
    console.error(
      'Benchmark stopped. Check configuration, image paths, journal identity, and credentials locally; requests are never retried automatically.',
    );
    process.exitCode = 1;
  });
}
