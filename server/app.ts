import express, {
  type ErrorRequestHandler,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { demos } from '../shared/fixtures.js';
import {
  comparisonSchema,
  configSchema,
  demoSummarySchema,
  normalizeAnalysis,
  resultSchema,
  type AnalysisResult,
} from '../shared/schema.js';
import { createDocumentAnalyzer, type DocumentAnalyzer } from './analyzer.js';
import { createOverviewReader, type OverviewReader } from './overview.js';
import { createPosterDetector, type PosterDetector } from './posters.js';
import {
  normalizePosterScene,
  posterSceneResultSchema,
} from '../shared/posters.js';
import { overviewResultSchema, normalizeOverview } from '../shared/overview.js';
import {
  createProfileInterpreter,
  type ProfileInterpreter,
} from './profile.js';
import {
  interpretationRequestSchema,
  interpretationSchema,
} from '../shared/profile.js';
import type { AppConfig } from './config.js';
import { AppError, providerError } from './errors.js';
import { validateImage } from './image.js';
import type { ValidatedImage } from './image.js';
import { createReadingCache, type ReadingCache } from './readingCache.js';
import {
  createAnalysisGuard,
  loadOperationsConfig,
  writeOperationEvent,
  type AnalysisGuard,
  type AnalysisLease,
  type OperationsConfig,
  type TelemetrySink,
} from './operations.js';

export interface AppOptions {
  config: AppConfig;
  analyzer?: DocumentAnalyzer;
  overviewReader?: OverviewReader;
  posterDetector?: PosterDetector;
  profileInterpreter?: ProfileInterpreter;
  productionDirectory?: string;
  trustedProxyHops?: number;
  operations?: OperationsConfig;
  guard?: AnalysisGuard;
  readingCache?: ReadingCache;
  telemetry?: TelemetrySink;
}

function configured(config: AppConfig): void {
  if (!config.apiKey || !config.model)
    throw new AppError(
      'LIVE_NOT_CONFIGURED',
      'Live analysis is not configured yet. Ask the developer to set the server API key and model, or try a sample notice.',
      503,
    );
}

function visibleResult(
  result: AnalysisResult,
  debugEnabled: boolean,
): AnalysisResult {
  return resultSchema.parse({
    ...result,
    analysis: normalizeAnalysis(result.analysis),
    debug: debugEnabled ? result.debug : null,
  });
}

export function createApp({
  config,
  analyzer = createDocumentAnalyzer(config),
  overviewReader = createOverviewReader(config),
  posterDetector = createPosterDetector(config),
  profileInterpreter = createProfileInterpreter(config),
  productionDirectory,
  trustedProxyHops = 0,
  operations = loadOperationsConfig(),
  guard = createAnalysisGuard(config, operations),
  readingCache = createReadingCache(config, operations),
  telemetry = operations.telemetryEnabled ? writeOperationEvent : undefined,
}: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  // Hosted requests arrive through Vercel's proxy; local clients get no proxy trust.
  if (trustedProxyHops > 0) app.set('trust proxy', trustedProxyHops);
  app.use((request, response, next) => {
    response.set('X-Content-Type-Options', 'nosniff');
    response.set('Referrer-Policy', 'same-origin');
    response.set('Cache-Control', 'no-store');
    const requestId = randomUUID();
    response.set('X-Request-Id', requestId);
    const started = performance.now();
    let reported = false;
    const report = (cancelled: boolean) => {
      if (reported || !telemetry || !request.path.startsWith('/api/')) return;
      reported = true;
      telemetry({
        request_id: requestId,
        code:
          typeof response.locals.errorCode === 'string'
            ? response.locals.errorCode
            : cancelled
              ? 'CLIENT_CANCELLED'
              : 'OK',
        status: cancelled ? 499 : response.statusCode,
        duration_ms: Math.round(performance.now() - started),
        cancelled,
      });
    };
    response.once('finish', () => report(false));
    response.once('close', () => report(!response.writableFinished));
    next();
  });
  app.get('/api/health', (_request, response) =>
    response.json({ status: 'ok' }),
  );
  app.get('/api/config', (_request, response) =>
    response.json(
      configSchema.parse({
        live_available: Boolean(
          config.apiKey &&
          config.model &&
          (!operations.requireShared || operations.redisUrl),
        ),
        debug_enabled: config.debugEnabled,
        comparison_enabled: config.comparisonEnabled,
        models: config.comparisonEnabled ? config.comparisonModels : [],
        max_image_bytes: config.maxImageBytes,
        overview_concurrency: Math.min(2, config.maxConcurrentAnalyses),
      }),
    ),
  );
  app.get('/api/demos', (_request, response) =>
    response.json(
      demos.map(({ id, title, description, image_url }) =>
        demoSummarySchema.parse({ id, title, description, image_url }),
      ),
    ),
  );
  app.post('/api/demo/:id', (request, response) => {
    const demo = demos.find((item) => item.id === request.params.id);
    if (!demo)
      throw new AppError(
        'DEMO_NOT_FOUND',
        'This sample notice is not available.',
        404,
      );
    response.json(
      visibleResult(
        {
          analysis: demo.analysis,
          synthetic: true,
          debug: {
            model: 'Synthetic demo (no API call)',
            duration_ms: 0,
            input_tokens: null,
            output_tokens: null,
            cached_input_tokens: null,
            estimated_cost_usd: null,
            schema_validation: 'valid',
            uncertainty_detected: demo.analysis.uncertainties.length > 0,
            returned_model: null,
            service_tier: null,
            reasoning_effort: null,
            reasoning_tokens: null,
            cache_write_tokens: null,
            prompt_version: 'synthetic',
            schema_version: 'synthetic',
          },
        },
        config.debugEnabled,
      ),
    );
  });

  const createLimiter = (limit: number) =>
    rateLimit({
      windowMs: config.rateLimitWindowMs,
      limit,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      handler: (_request, response) => {
        response.locals.errorCode = 'RATE_LIMIT';
        response.status(429).json({
          error: {
            code: 'RATE_LIMIT',
            message:
              'You have analyzed several notices recently. Wait a moment before trying again.',
          },
        });
      },
    });
  const limiter = createLimiter(config.rateLimitRequests);
  // A batch of overviews must not consume the separate detail/profile minute allowance.
  // Both stages still share the global call, concurrency and budget guard.
  const overviewLimiter = createLimiter(config.overviewRateLimitRequests);
  let activeAnalyses = 0;
  const checkLength: RequestHandler = (request, _response, next) => {
    const length = Number(request.get('content-length'));
    if (Number.isFinite(length) && length > config.maxImageBytes + 64 * 1024) {
      next(
        new AppError(
          'IMAGE_TOO_LARGE',
          'This image is too large. Choose a smaller file or lower your photo resolution.',
          413,
        ),
      );
      return;
    }
    next();
  };
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.maxImageBytes,
      files: 1,
      fields: 1,
      fieldSize: 200,
      parts: 2,
    },
  }).single('image');
  function processUpload(
    handler: (request: Request, response: Response) => Promise<void>,
  ): RequestHandler {
    return (request, response, next) => {
      if (activeAnalyses >= config.maxConcurrentAnalyses) {
        next(
          new AppError(
            'SERVER_BUSY',
            'The server is analyzing other notices. Please try again shortly.',
            503,
          ),
        );
        return;
      }
      activeAnalyses += 1;
      let workStarted = false;
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        activeAnalyses -= 1;
        request.off('aborted', onDisconnected);
        response.off('close', onDisconnected);
      };
      const onDisconnected = () => {
        // Cancelling the browser must not free capacity while provider work continues.
        if (!workStarted) release();
      };
      request.once('aborted', onDisconnected);
      response.once('close', onDisconnected);
      upload(request, response, (error: unknown) => {
        if (error) {
          release();
          next(
            error instanceof multer.MulterError
              ? error
              : new AppError(
                  'INVALID_UPLOAD',
                  'This upload could not be read. Upload one JPG, PNG, or WEBP image.',
                  400,
                ),
          );
          return;
        }
        if (request.aborted || response.destroyed) {
          release();
          return;
        }
        workStarted = true;
        void handler(request, response).catch(next).finally(release);
      });
    };
  }
  const ensureLive: RequestHandler = (_request, _response, next) => {
    try {
      configured(config);
      next();
    } catch (error) {
      next(error);
    }
  };
  const ensureSameOrigin: RequestHandler = (request, _response, next) => {
    const origin = request.get('origin');
    let foreignOrigin = request.get('sec-fetch-site') === 'cross-site';
    if (origin) {
      try {
        foreignOrigin ||= new URL(origin).host !== request.get('host');
      } catch {
        foreignOrigin = true;
      }
    }
    if (foreignOrigin) {
      next(
        new AppError(
          'CROSS_SITE_UPLOAD',
          'Open this website directly to upload a notice.',
          403,
        ),
      );
      return;
    }
    next();
  };

  const limitedWork = async <T>(
    request: Request,
    work: (signal: AbortSignal) => Promise<{ result: T; cost: number | null }>,
    stage: 'overview' | 'detail' = 'detail',
  ) => {
    const controller = new AbortController();
    const disconnected = () => {
      if (!request.res?.writableFinished) controller.abort();
    };
    request.once('aborted', disconnected);
    request.res?.once('close', disconnected);
    if (request.aborted || request.res?.destroyed) controller.abort();
    let lease: AnalysisLease | null = null;
    let cost: number | null = null;
    try {
      if (controller.signal.aborted)
        throw new AppError(
          'REQUEST_CANCELLED',
          'This analysis was cancelled.',
          499,
        );
      lease = await guard.acquire(request.ip ?? 'unknown', stage);
      if (controller.signal.aborted) {
        cost = 0;
        throw new AppError(
          'REQUEST_CANCELLED',
          'This analysis was cancelled.',
          499,
        );
      }
      const completed = await work(controller.signal);
      cost = completed.cost;
      return completed.result;
    } finally {
      request.off('aborted', disconnected);
      request.res?.off('close', disconnected);
      // A cancellation never makes an already started provider attempt free.
      try {
        await lease?.finish(cost);
      } catch {
        // The reservation remains charged. Do not discard a paid successful result.
        console.warn(
          'LIMIT_SETTLEMENT_FAILED: the conservative reservation remains charged.',
        );
      }
    }
  };

  const limitedAnalyze = (
    image: ValidatedImage,
    model: string,
    request: Request,
  ) =>
    limitedWork(request, async (signal) => {
      const result = await analyzer(image, model, { signal });
      return { result, cost: result.debug?.estimated_cost_usd ?? null };
    });
  const profileJson = express.json({ limit: '16kb' });
  app.post(
    '/api/profile/interpret',
    ensureSameOrigin,
    limiter,
    ensureLive,
    (request, response, next) => {
      profileJson(request, response, (error) =>
        next(
          error
            ? new AppError(
                'INVALID_PROFILE_REQUEST',
                'Submit up to 2,000 characters of preference text as JSON.',
                (error as { status?: number }).status === 413 ? 413 : 400,
              )
            : undefined,
        ),
      );
    },
    (request, response, next) => {
      const parsed = interpretationRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        next(
          new AppError(
            'INVALID_PROFILE_REQUEST',
            'Enter between 1 and 2,000 characters. Only preference text can be submitted.',
            400,
          ),
        );
        return;
      }
      void limitedWork(request, async (signal) => {
        const interpreted = await profileInterpreter(parsed.data.text, signal);
        return {
          result: interpretationSchema.parse(interpreted.interpretation),
          cost: interpreted.cost,
        };
      })
        .then((result) => {
          if (!response.destroyed) response.json(result);
        })
        .catch(next);
    },
  );

  app.post(
    '/api/posters',
    ensureSameOrigin,
    overviewLimiter,
    ensureLive,
    checkLength,
    processUpload(async (request, response) => {
      if (request.body?.model !== undefined)
        throw new AppError(
          'MODEL_NOT_ALLOWED',
          'The poster model is configured by the developer.',
          400,
        );
      const image = await validateImage(request.file, config);
      const result = await readingCache.read(
        'posters',
        image.bytes,
        posterSceneResultSchema,
        () =>
          limitedWork(
            request,
            (signal) => posterDetector(image, signal),
            'overview',
          ),
      );
      const scene = normalizePosterScene(result.scene);
      // Cached clients validate the original response shape strictly.
      if (request.body?.include_outline !== 'true')
        for (const poster of scene.posters) delete poster.outline;
      response.json(posterSceneResultSchema.parse({ ...result, scene }));
    }),
  );
  app.post(
    '/api/overview',
    ensureSameOrigin,
    overviewLimiter,
    ensureLive,
    checkLength,
    processUpload(async (request, response) => {
      if (request.body?.model !== undefined)
        throw new AppError(
          'MODEL_NOT_ALLOWED',
          'The overview model is configured by the developer.',
          400,
        );
      const image = await validateImage(request.file, config);
      const result = await readingCache.read(
        'overview',
        image.bytes,
        overviewResultSchema,
        () =>
          limitedWork(
            request,
            async (signal) => {
              const read = await overviewReader(image, signal);
              return { result: read.result, cost: read.cost };
            },
            'overview',
          ),
      );
      const overview = normalizeOverview(result.overview);
      // Cached clients validate the original response shape strictly.
      const includeEligibility =
        request.body?.overview_format === 'schedule_and_eligibility';
      if (!includeEligibility && request.body?.include_schedule !== 'true')
        delete overview.schedule;
      if (!includeEligibility) delete overview.eligibility_summary;
      response.json(overviewResultSchema.parse({ ...result, overview }));
    }),
  );
  app.post(
    '/api/analyze',
    ensureSameOrigin,
    limiter,
    ensureLive,
    checkLength,
    processUpload(async (request, response) => {
      const modelField: unknown = request.body?.model;
      let model = config.model!;
      if (modelField !== undefined) {
        if (
          !config.comparisonEnabled ||
          typeof modelField !== 'string' ||
          !config.comparisonModels.includes(modelField)
        ) {
          throw new AppError(
            'MODEL_NOT_ALLOWED',
            'This model is not available for this prototype.',
            400,
          );
        }
        model = modelField;
      }
      const image = await validateImage(request.file, config);
      const result = await limitedAnalyze(image, model, request);
      response.json(visibleResult(result, config.debugEnabled));
    }),
  );
  app.post(
    '/api/compare',
    ensureSameOrigin,
    limiter,
    ensureLive,
    (request, response, next) => {
      if (!config.comparisonEnabled) {
        next(
          new AppError(
            'COMPARISON_DISABLED',
            'Model comparison is not enabled for this prototype.',
            404,
          ),
        );
        return;
      }
      next();
    },
    checkLength,
    processUpload(async (request, response) => {
      if (request.body?.model !== undefined)
        throw new AppError(
          'MODEL_NOT_ALLOWED',
          'Comparison uses the models configured by the developer.',
          400,
        );
      const image = await validateImage(request.file, config);
      const results = [];
      // Run comparisons in bounded batches; each model reserves its own call.
      for (
        let index = 0;
        index < config.comparisonModels.length;
        index += config.maxConcurrentAnalyses
      ) {
        const batch = await Promise.all(
          config.comparisonModels
            .slice(index, index + config.maxConcurrentAnalyses)
            .map(async (model) => {
              try {
                return {
                  model,
                  result: visibleResult(
                    await limitedAnalyze(image, model, request),
                    config.debugEnabled,
                  ),
                  error: null,
                };
              } catch (error) {
                const failure = providerError(error);
                return {
                  model,
                  result: null,
                  error: { code: failure.code, message: failure.message },
                };
              }
            }),
        );
        results.push(...batch);
      }
      response.json(comparisonSchema.parse({ results }));
    }),
  );

  app.use('/api', (_request, _response, next) =>
    next(new AppError('NOT_FOUND', 'This API endpoint is not available.', 404)),
  );
  if (
    productionDirectory &&
    existsSync(path.join(productionDirectory, 'index.html'))
  ) {
    app.use(express.static(productionDirectory));
    app.get('/{*path}', (_request, response) =>
      response.sendFile(path.join(productionDirectory, 'index.html')),
    );
  }
  const errorHandler: ErrorRequestHandler = (
    error: unknown,
    _request,
    response,
    _next,
  ) => {
    let failure: AppError;
    if (error instanceof multer.MulterError) {
      failure =
        error.code === 'LIMIT_FILE_SIZE'
          ? new AppError(
              'IMAGE_TOO_LARGE',
              'This image is too large. Choose a smaller file or lower your photo resolution.',
              413,
            )
          : new AppError(
              'INVALID_UPLOAD',
              'Upload one image using the image field. Additional files or form fields are not supported.',
              400,
            );
    } else if (error instanceof AppError) failure = error;
    else
      failure = new AppError(
        'SERVER_ERROR',
        'The server could not process this notice. Please try again shortly.',
        500,
      );
    // Deliberately do not log the exception: provider errors can embed sensitive data.
    response.locals.errorCode = /^[A-Z][A-Z_]{0,63}$/.test(failure.code)
      ? failure.code
      : 'SERVER_ERROR';
    response
      .status(failure.status)
      .json({ error: { code: failure.code, message: failure.message } });
  };
  app.use(errorHandler);
  return app;
}
