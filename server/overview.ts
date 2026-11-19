import OpenAI from 'openai';
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { zodTextFormat } from 'openai/helpers/zod';
import {
  normalizeOverview,
  overviewReadingSchema,
  overviewSchema,
  type OverviewResult,
} from '../shared/overview.js';
import type { AppConfig } from './config.js';
import type { AnalysisProvider } from './analyzer.js';
import type { ValidatedImage } from './image.js';
import { AppError, providerError } from './errors.js';
import { calculateCost, readUsage } from './cost.js';
import { isSupportedLanguage } from './languages.js';
import { noticeDateContext } from './noticeDateContext.js';

export type OverviewReader = (
  image: ValidatedImage,
  signal: AbortSignal,
) => Promise<{
  result: OverviewResult;
  cost: number | null;
  usage: ReturnType<typeof readUsage>;
}>;

export async function loadOverviewInstructions(): Promise<string> {
  try {
    const bytes = await readFile(
      path.resolve(process.cwd(), 'OverviewInstruction.md'),
    );
    if (bytes.length > 16000)
      throw new Error('Overview instructions exceed the size limit.');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim();
    if (!text || text.includes('\0'))
      throw new Error('Invalid overview instructions.');
    return text;
  } catch (cause) {
    throw new AppError(
      'INSTRUCTIONS_CONFIGURATION',
      'Overview instructions are unavailable. Ask the developer to check the configuration.',
      503,
      { cause },
    );
  }
}

export function createOverviewReader(
  config: AppConfig,
  injected?: AnalysisProvider,
): OverviewReader {
  const client =
    !injected && config.apiKey
      ? new OpenAI({
          apiKey: config.apiKey,
          timeout: config.overview.timeoutMs,
          maxRetries: 0,
        })
      : null;
  const provider =
    injected ??
    (client
      ? ({
          parse: (request, options) => client.responses.parse(request, options),
        } satisfies AnalysisProvider)
      : null);
  return async (image, signal) => {
    if (!provider || !config.apiKey || !config.overview.model)
      throw new AppError(
        'LIVE_NOT_CONFIGURED',
        'Notice overviews are unavailable. Ask the developer to check the server configuration.',
        503,
      );
    if (signal.aborted)
      throw new AppError(
        'REQUEST_CANCELLED',
        'This overview was cancelled.',
        499,
      );
    const started = performance.now();
    const prompt = await loadOverviewInstructions();
    const dateContext = noticeDateContext();
    // The first pass reads one smaller image, without the full analyzer's detail crops.
    const metadata = await sharp(image.bytes).metadata();
    const alreadyPrepared =
      image.mime === 'image/jpeg' &&
      Math.max(image.width, image.height) <= 1800 &&
      (!metadata.orientation || metadata.orientation === 1);
    const bytes = alreadyPrepared
      ? image.bytes
      : await sharp(image.bytes, {
          limitInputPixels: config.maxImagePixels,
        })
          .rotate()
          .resize({
            width: 1800,
            height: 1800,
            fit: 'inside',
            withoutEnlargement: true,
          })
          .flatten({ background: '#fff' })
          .jpeg({ quality: 85 })
          .toBuffer();
    if (signal.aborted)
      throw new AppError(
        'REQUEST_CANCELLED',
        'This overview was cancelled.',
        499,
      );
    let response;
    try {
      response = await provider.parse(
        {
          model: config.overview.model,
          input: [
            { role: 'system', content: prompt },
            {
              role: 'user',
              content: [
                {
                  type: 'input_text',
                  text: `Give a short, source-backed inbox overview only. Enabled source languages: ${config.supportedLanguages.join(', ')}. ${dateContext.prompt}`,
                },
                {
                  type: 'input_image',
                  image_url: `data:image/jpeg;base64,${bytes.toString('base64')}`,
                  detail: config.imageDetail,
                },
              ],
            },
          ],
          text: {
            format: zodTextFormat(overviewReadingSchema, 'notice_overview'),
          },
          store: false,
          max_output_tokens: config.overview.maxOutputTokens,
          ...(config.overview.reasoningEffort
            ? { reasoning: { effort: config.overview.reasoningEffort } }
            : {}),
          ...(config.serviceTier ? { service_tier: config.serviceTier } : {}),
        },
        { signal },
      );
    } catch (cause) {
      if (signal.aborted)
        throw new AppError(
          'REQUEST_CANCELLED',
          'This overview was cancelled.',
          499,
          { cause },
        );
      throw providerError(cause);
    }
    if (signal.aborted)
      throw new AppError(
        'REQUEST_CANCELLED',
        'This overview was cancelled.',
        499,
      );
    if (response.status !== 'completed') {
      const details =
        response.incomplete_details &&
        typeof response.incomplete_details === 'object'
          ? response.incomplete_details
          : {};
      const reason = 'reason' in details ? details.reason : undefined;
      throw new AppError(
        reason === 'max_output_tokens' ? 'OUTPUT_LIMIT' : 'INCOMPLETE_RESPONSE',
        reason === 'max_output_tokens'
          ? 'The short reading exceeded its result limit. Ask the developer to check the overview model, effort and output settings.'
          : 'The short reading did not finish. Retry this notice when ready; full analysis was not started.',
        502,
      );
    }
    let overview;
    let reading;
    try {
      reading = overviewReadingSchema.parse(response.output_parsed);
      overview = normalizeOverview(overviewSchema.strip().parse(reading));
      if (
        reading.inferences.some(
          (item) => item.confidence <= 0.95 && !item.date_year,
        )
      )
        overview.uncertainties = [
          ...overview.uncertainties,
          'Some ambiguous text was withheld because estimated confidence did not exceed 95%.',
        ].slice(0, 12);
    } catch (cause) {
      throw new AppError(
        'MALFORMED_RESPONSE',
        'The short reading could not be verified. Retry this notice or choose another photo.',
        502,
        { cause },
      );
    }
    if (overview.status !== 'readable')
      throw new AppError(
        overview.status === 'unsupported_language'
          ? 'UNSUPPORTED_LANGUAGE'
          : 'UNREADABLE_DOCUMENT',
        overview.uncertainties[0] ??
          'We could not read a notice in this photo. Try another image.',
        422,
      );
    if (!isSupportedLanguage(overview.language, config.supportedLanguages))
      throw new AppError(
        'UNSUPPORTED_LANGUAGE',
        'This notice uses a language that is not enabled.',
        422,
      );
    const usage = readUsage(response.usage);
    return {
      result: {
        overview,
        timing_ms: Math.round(performance.now() - started),
        inferences: reading.inferences
          .filter((item) => {
            if (item.confidence <= 0.95) return false;
            if (!item.date_year) return true;
            const point = overview.points[item.date_year.point];
            const year = item.date_year.year;
            const printedContextYear = overview.points.some((candidate) =>
              new RegExp(`\\b${year}\\b`, 'u').test(candidate.source_quote),
            );
            return (
              point?.section === 'deadlines' &&
              !/\b(?:19|20)\d{2}\b/u.test(point.source_quote) &&
              (Math.abs(year - dateContext.year) <= 1 || printedContextYear)
            );
          })
          .map((item) =>
            item.date_year
              ? {
                  ...item,
                  basis: `${item.basis.slice(0, 230)} Reference: ${dateContext.date} (Asia/Seoul); assumed posted within two months.`,
                }
              : item,
          ),
        retake_reason: reading.retake_reason,
      },
      usage,
      cost:
        response.model === config.overview.model
          ? calculateCost(
              usage,
              config.pricing[config.overview.model],
              typeof response.service_tier === 'string'
                ? response.service_tier
                : null,
            )
          : null,
    };
  };
}
