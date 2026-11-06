import OpenAI from 'openai';
import { createHash } from 'node:crypto';
import { zodTextFormat } from 'openai/helpers/zod';
import {
  modelAnalysisSchema,
  normalizeAnalysis,
  resultSchema,
  type Analysis,
  type AnalysisResult,
} from '../shared/schema.js';
import { loadConfig, type AppConfig, type ReasoningEffort } from './config.js';
import { calculateCost, readUsage } from './cost.js';
import { AppError, providerError } from './errors.js';
import { createDetailViews, type ValidatedImage } from './image.js';
import { loadInstructions } from './instructions.js';
import { isSupportedLanguage } from './languages.js';

export interface ProviderRequest {
  model: string;
  input: [
    { role: 'system'; content: string },
    {
      role: 'user';
      content: [
        { type: 'input_text'; text: string },
        {
          type: 'input_image';
          image_url: string;
          detail: 'auto' | 'low' | 'high' | 'original';
        },
        ...{
          type: 'input_image';
          image_url: string;
          detail: AppConfig['imageDetail'];
        }[],
      ];
    },
  ];
  text: { format: ReturnType<typeof zodTextFormat> };
  store: false;
  max_output_tokens: number;
  reasoning?: { effort: ReasoningEffort };
  service_tier?: AppConfig['serviceTier'];
}

export interface ProviderResponse {
  status?: string;
  output_parsed?: unknown;
  output?: unknown;
  usage?: unknown;
  model?: unknown;
  service_tier?: unknown;
  reasoning?: unknown;
  incomplete_details?: unknown;
}
export interface AnalysisProvider {
  parse(
    request: ProviderRequest,
    options?: { signal?: AbortSignal },
  ): Promise<ProviderResponse>;
}
export type DocumentAnalyzer = (
  image: ValidatedImage,
  model: string,
  options?: { signal?: AbortSignal },
) => Promise<AnalysisResult>;

function hasReliableInformation(analysis: Analysis): boolean {
  const facts = [
    ...analysis.action_flow,
    ...analysis.deadlines,
    ...analysis.locations,
    ...analysis.eligibility,
    ...analysis.requirements,
    ...analysis.documents_required,
    ...analysis.benefits,
    ...analysis.warnings,
    ...analysis.additional_information,
    ...analysis.extracted_information,
    ...Object.values(analysis.contact).filter((item) => item !== null),
  ];
  return facts.some((item) => {
    if (item.certainty !== 'confirmed') return false;
    const source =
      'source_quotes' in item ? item.source_quotes : [item.source_quote];
    return source.some((quote) => quote.trim().length > 0);
  });
}

function hasRefusal(output: unknown): boolean {
  if (!Array.isArray(output)) return false;
  return output.some((item: unknown) => {
    if (
      !item ||
      typeof item !== 'object' ||
      !('content' in item) ||
      !Array.isArray(item.content)
    )
      return false;
    return item.content.some(
      (content: unknown) =>
        content &&
        typeof content === 'object' &&
        'type' in content &&
        content.type === 'refusal',
    );
  });
}

function requireReadable(status: string): void {
  switch (status) {
    case 'readable':
      return;
    case 'not_document':
      throw new AppError(
        'NO_DOCUMENT',
        "We couldn't find a readable notice in this image. Take a closer photo of the poster itself.",
        422,
      );
    case 'unsupported_language':
      throw new AppError(
        'UNSUPPORTED_LANGUAGE',
        'This document uses a language that this prototype is not configured to read.',
        422,
      );
    case 'low_quality':
      throw new AppError(
        'LOW_QUALITY_IMAGE',
        "We couldn't reliably read this notice. Try taking another photo closer to the poster with less glare.",
        422,
      );
    default:
      throw new AppError(
        'UNREADABLE_DOCUMENT',
        "We couldn't reliably read this notice. Try a sharper photo with the full notice visible.",
        422,
      );
  }
}

export function createDocumentAnalyzer(
  config: AppConfig,
  injectedProvider?: AnalysisProvider,
): DocumentAnalyzer {
  const client =
    !injectedProvider && config.apiKey
      ? new OpenAI({
          apiKey: config.apiKey,
          timeout: config.timeoutMs,
          maxRetries: 0,
        })
      : null;
  const provider =
    injectedProvider ??
    (client
      ? {
          parse: (
            request: ProviderRequest,
            options?: { signal?: AbortSignal },
          ) => client.responses.parse(request, options),
        }
      : null);
  return async (image, model, options = {}) => {
    const cancelled = (cause?: unknown) =>
      new AppError(
        'REQUEST_CANCELLED',
        'This analysis was cancelled.',
        499,
        cause === undefined ? undefined : { cause },
      );
    if (options.signal?.aborted) throw cancelled();
    if (!config.apiKey || !provider || !model.trim()) {
      throw new AppError(
        'LIVE_NOT_CONFIGURED',
        'Live analysis is not configured yet. Ask the developer to set the server API key and model, or try a sample notice.',
        503,
      );
    }
    const started = performance.now();
    const instructions = await loadInstructions(config.supportedLanguages);
    const detailViews = await createDetailViews(image);
    if (options.signal?.aborted) throw cancelled();
    const format = zodTextFormat(modelAnalysisSchema, 'notice_instructions');
    let response: ProviderResponse;
    try {
      response = await provider.parse(
        {
          model,
          input: [
            {
              role: 'system',
              content: instructions.systemPrompt,
            },
            {
              role: 'user',
              content: [
                {
                  type: 'input_text',
                  text: instructions.imageRequest,
                },
                {
                  type: 'input_image',
                  image_url: `data:${image.mime};base64,${image.bytes.toString('base64')}`,
                  detail: config.imageDetail,
                },
                ...detailViews.map((bytes) => ({
                  type: 'input_image' as const,
                  image_url: `data:image/png;base64,${bytes.toString('base64')}`,
                  detail: config.imageDetail,
                })),
              ],
            },
          ],
          text: {
            format,
          },
          store: false,
          max_output_tokens: config.maxOutputTokens,
          ...(config.reasoningEffort === undefined
            ? {}
            : { reasoning: { effort: config.reasoningEffort } }),
          ...(config.serviceTier === undefined
            ? {}
            : { service_tier: config.serviceTier }),
        },
        options,
      );
    } catch (error) {
      if (options.signal?.aborted) throw cancelled(error);
      throw providerError(error);
    }
    if (options.signal?.aborted) throw cancelled();
    if (hasRefusal(response.output))
      throw new AppError(
        'MODEL_REFUSAL',
        'The analysis service could not interpret this image. Try a different photo of the notice.',
        422,
      );
    if (response.status !== 'completed') {
      const details =
        response.incomplete_details &&
        typeof response.incomplete_details === 'object'
          ? response.incomplete_details
          : {};
      const reason = 'reason' in details ? details.reason : undefined;
      throw new AppError(
        reason === 'max_output_tokens'
          ? 'OUTPUT_LIMIT'
          : reason === 'content_filter'
            ? 'CONTENT_FILTER'
            : 'INCOMPLETE_RESPONSE',
        reason === 'max_output_tokens'
          ? 'This notice exceeded the result size limit. No incomplete instructions were shown. Try a photo of one notice or ask the developer to review the output limit.'
          : reason === 'content_filter'
            ? 'The analysis service could not complete this notice. Try another notice or contact the developer.'
            : 'The analysis service did not finish a complete result. Please try again.',
        502,
      );
    }
    let analysis;
    try {
      analysis = normalizeAnalysis(response.output_parsed);
    } catch (error) {
      throw new AppError(
        'MALFORMED_RESPONSE',
        'The analysis service returned an invalid result. Please try again.',
        502,
        { cause: error },
      );
    }
    const reliableInformation = hasReliableInformation(analysis);
    const readingStatus = ['readable', 'unreadable', 'low_quality'].includes(
      analysis.status,
    );
    if (
      reliableInformation &&
      readingStatus &&
      (analysis.status !== 'readable' ||
        analysis.quality.assessment === 'unreadable')
    ) {
      // A coarse reading score cannot discard individually sourced facts.
      analysis.status = 'readable';
      analysis.quality.assessment = 'limited';
    }
    requireReadable(analysis.status);
    if (!reliableInformation) {
      throw new AppError(
        'UNREADABLE_DOCUMENT',
        "We couldn't extract reliable information from this notice. Try a clearer photo with the full notice visible.",
        422,
      );
    }
    if (
      !isSupportedLanguage(
        analysis.language.detected,
        config.supportedLanguages,
      )
    ) {
      throw new AppError(
        'UNSUPPORTED_LANGUAGE',
        'This document uses a language that this prototype is not configured to read.',
        422,
      );
    }
    const usage = readUsage(response.usage);
    const returnedModel =
      typeof response.model === 'string' ? response.model : null;
    const returnedTier =
      typeof response.service_tier === 'string' ? response.service_tier : null;
    const reasoning =
      response.reasoning && typeof response.reasoning === 'object'
        ? response.reasoning
        : {};
    const returnedEffort =
      'effort' in reasoning && typeof reasoning.effort === 'string'
        ? reasoning.effort
        : null;
    const hash = (text: string) =>
      createHash('sha256').update(text).digest('hex');
    return resultSchema.parse({
      analysis,
      synthetic: false,
      debug: {
        model,
        duration_ms: Math.round(performance.now() - started),
        input_tokens: usage.inputTokens,
        output_tokens: usage.outputTokens,
        cached_input_tokens: usage.cachedInputTokens,
        cache_write_tokens: usage.cacheWriteTokens,
        reasoning_tokens: usage.reasoningTokens,
        returned_model: returnedModel,
        service_tier: returnedTier,
        reasoning_effort: returnedEffort,
        prompt_version: hash(
          `${instructions.systemPrompt}\n${instructions.imageRequest}`,
        ),
        schema_version: hash(JSON.stringify(format.schema)),
        estimated_cost_usd:
          returnedModel === model
            ? calculateCost(usage, config.pricing[model], returnedTier)
            : null,
        schema_validation: 'valid',
        uncertainty_detected: analysis.uncertainties.length > 0,
      },
    });
  };
}

/** Reuse createDocumentAnalyzer for repeated experiments to share one SDK client. */
export function analyzeDocument(
  image: ValidatedImage,
  model: string,
): Promise<AnalysisResult> {
  return createDocumentAnalyzer(loadConfig())(image, model);
}
