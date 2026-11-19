import { type ZodType } from 'zod';
import {
  prepareImageUpload,
  prepareOverviewUpload,
  preparePosterUpload,
} from './imageUpload';
import {
  normalizePosterScene,
  posterSceneResultSchema,
} from '../shared/posters';
import { normalizeOverview, overviewResultSchema } from '../shared/overview';
import { boundsToOriginal } from './photoPreprocess';
import {
  interpretationSchema,
  validateInterpretation,
} from '../shared/profile';
import {
  configSchema,
  demoSummarySchema,
  resultSchema,
  comparisonSchema,
  normalizeAnalysis,
  type AnalysisResult,
  type ComparisonResult,
} from '../shared/schema';

export class RequestError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'RequestError';
  }
}

async function request<T>(
  url: string,
  schema: ZodType<T>,
  init: RequestInit = {},
): Promise<T> {
  init.signal?.throwIfAborted();
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError')
      throw error;
    throw new RequestError(
      'We couldn’t connect to the server. Check your connection and try again.',
      'NETWORK_ERROR',
    );
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new RequestError(
      'The server returned an unreadable response. Please try again.',
      'INVALID_RESPONSE',
    );
  }
  if (!response.ok) {
    const error = (
      body as { error?: { message?: unknown; code?: unknown } } | null
    )?.error;
    throw new RequestError(
      typeof error?.message === 'string'
        ? error.message
        : 'Something went wrong on the server. Please try again.',
      typeof error?.code === 'string' ? error.code : 'SERVER_ERROR',
    );
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new RequestError(
      'The instructions could not be validated. Please try again or use a clearer photo.',
      'INVALID_RESPONSE',
    );
  }
  return parsed.data;
}

function normalizedResult(result: AnalysisResult): AnalysisResult {
  if (result.analysis.status !== 'readable') {
    throw new RequestError(
      'We couldn’t reliably read this notice. Try a closer photo with less glare.',
      result.analysis.status,
    );
  }
  try {
    return { ...result, analysis: normalizeAnalysis(result.analysis) };
  } catch (error) {
    throw new RequestError(
      'The instructions could not be validated. Please try again or use a clearer photo.',
      'INVALID_RESPONSE',
      { cause: error },
    );
  }
}

export const loadConfig = (signal: AbortSignal) =>
  request('/api/config', configSchema, { signal });
export const loadDemos = (signal: AbortSignal) =>
  request('/api/demos', demoSummarySchema.array(), { signal });
export async function interpretPreferences(text: string, signal: AbortSignal) {
  return validateInterpretation(
    text,
    await request('/api/profile/interpret', interpretationSchema, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    }),
  );
}
export async function loadDemo(id: string, signal: AbortSignal) {
  return normalizedResult(
    await request(`/api/demo/${encodeURIComponent(id)}`, resultSchema, {
      method: 'POST',
      signal,
    }),
  );
}
export async function analyzeImage(
  file: File,
  signal: AbortSignal,
  model?: string,
) {
  const body = new FormData();
  body.append('image', await prepareImageUpload(file, signal));
  if (model) body.append('model', model);
  return normalizedResult(
    await request('/api/analyze', resultSchema, {
      method: 'POST',
      body,
      signal,
    }),
  );
}
export async function readOverview(file: File, signal: AbortSignal) {
  const body = new FormData();
  body.append('image', await prepareOverviewUpload(file, signal));
  const result = await request('/api/overview', overviewResultSchema, {
    method: 'POST',
    body,
    signal,
  });
  try {
    return { ...result, overview: normalizeOverview(result.overview) };
  } catch (cause) {
    throw new RequestError(
      'The short reading could not be verified. Retry this notice.',
      'INVALID_RESPONSE',
      { cause },
    );
  }
}
export async function detectPosters(file: File, signal: AbortSignal) {
  const body = new FormData();
  const prepared = await preparePosterUpload(file, signal);
  body.append('image', prepared.file);
  const result = await request('/api/posters', posterSceneResultSchema, {
    method: 'POST',
    body,
    signal,
  });
  signal.throwIfAborted();
  const scene = normalizePosterScene(result.scene);
  scene.posters = scene.posters.map((poster) => ({
    ...poster,
    bounds: boundsToOriginal(poster.bounds, prepared.transform),
  }));
  return { ...result, scene };
}
export async function compareImage(
  file: File,
  signal: AbortSignal,
): Promise<ComparisonResult> {
  const body = new FormData();
  body.append('image', await prepareImageUpload(file, signal));
  const comparison = await request('/api/compare', comparisonSchema, {
    method: 'POST',
    body,
    signal,
  });
  return {
    results: comparison.results.map((entry) => {
      if (!entry.result) return entry;
      try {
        return { ...entry, result: normalizedResult(entry.result) };
      } catch (error) {
        return {
          ...entry,
          result: null,
          error: {
            code: 'UNREADABLE_RESULT',
            message:
              error instanceof Error
                ? error.message
                : 'This result could not be read.',
          },
        };
      }
    }),
  };
}
