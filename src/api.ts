import { type ZodType } from 'zod';
import { prepareImageUpload, preparePosterUpload } from './imageUpload';
import {
  normalizePosterScene,
  posterSceneResultSchema,
} from '../shared/posters';
import { normalizeOverview, overviewResultSchema } from '../shared/overview';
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
  readonly status?: number;

  constructor(
    message: string,
    public readonly code: string,
    options?: ErrorOptions & { status?: number },
  ) {
    super(message, options);
    this.name = 'RequestError';
    this.status = options?.status;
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
      { status: response.status },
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

function waitForRetry(delay: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, delay);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

async function requestPhoto<T>(
  url: string,
  schema: ZodType<T>,
  body: FormData,
  signal: AbortSignal,
  onBusy?: () => void,
): Promise<T> {
  const submit = () => request(url, schema, { method: 'POST', body, signal });
  // These endpoints return SERVER_BUSY before starting a provider call.
  // Retry only that rejection, with a small spread to avoid synchronized retries.
  for (const [attempt, delay] of [2_000, 4_000, 8_000, 16_000].entries()) {
    try {
      return await submit();
    } catch (error) {
      if (
        !(error instanceof RequestError) ||
        error.status !== 503 ||
        error.code !== 'SERVER_BUSY'
      )
        throw error;
      if (attempt === 0) onBusy?.();
      await waitForRetry(delay + Math.random() * 500, signal);
    }
  }
  return submit();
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
    await requestPhoto('/api/analyze', resultSchema, body, signal),
  );
}
export async function readOverview(
  file: File,
  signal: AbortSignal,
  onBusy?: () => void,
) {
  const body = new FormData();
  body.append('image', file);
  body.append('overview_format', 'schedule_and_eligibility');
  const submit = () =>
    requestPhoto('/api/overview', overviewResultSchema, body, signal, onBusy);
  const result = await submit().catch(async (error: unknown) => {
    if (!(error instanceof RequestError) || error.status !== 502) throw error;
    // Retry the reading once through the same validation and usage limits.
    if (error.code === 'API_SERVER_ERROR') {
      await waitForRetry(1_500 + Math.random() * 500, signal);
    } else if (error.code !== 'MALFORMED_RESPONSE') {
      throw error;
    }
    return submit();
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
export async function detectPosters(
  file: File,
  signal: AbortSignal,
  onBusy?: () => void,
) {
  const body = new FormData();
  const prepared = await preparePosterUpload(file, signal);
  body.append('include_outline', 'true');
  body.append('image', prepared.file);
  const result = await requestPhoto(
    '/api/posters',
    posterSceneResultSchema,
    body,
    signal,
    onBusy,
  );
  signal.throwIfAborted();
  const scene = normalizePosterScene(result.scene, prepared);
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
