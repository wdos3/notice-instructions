import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import {
  analysisSchema,
  normalizeAnalysis,
  resultSchema,
  type Analysis,
  type AnalysisResult,
} from '../shared/schema.js';
import { loadConfig, type AppConfig, type ReasoningEffort } from './config.js';
import { calculateCost, readUsage } from './cost.js';
import { AppError, providerError } from './errors.js';
import type { ValidatedImage } from './image.js';
import { loadInstructions } from './instructions.js';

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
      ];
    },
  ];
  text: { format: ReturnType<typeof zodTextFormat> };
  store: false;
  max_output_tokens: number;
  reasoning?: { effort: ReasoningEffort };
}

export interface ProviderResponse {
  status?: string;
  output_parsed?: unknown;
  output?: unknown;
  usage?: unknown;
}
export interface AnalysisProvider {
  parse(request: ProviderRequest): Promise<ProviderResponse>;
}
export type DocumentAnalyzer = (
  image: ValidatedImage,
  model: string,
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
      ? { parse: (request: ProviderRequest) => client.responses.parse(request) }
      : null);
  return async (image, model) => {
    if (!config.apiKey || !provider || !model.trim()) {
      throw new AppError(
        'LIVE_NOT_CONFIGURED',
        'Live analysis is not configured yet. Ask the developer to set the server API key and model, or try a sample notice.',
        503,
      );
    }
    const started = performance.now();
    const instructions = await loadInstructions(config.supportedLanguages);
    let response: ProviderResponse;
    try {
      response = await provider.parse({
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
            ],
          },
        ],
        text: { format: zodTextFormat(analysisSchema, 'notice_instructions') },
        store: false,
        max_output_tokens: config.maxOutputTokens,
        ...(config.reasoningEffort === undefined
          ? {}
          : { reasoning: { effort: config.reasoningEffort } }),
      });
    } catch (error) {
      throw providerError(error);
    }
    if (hasRefusal(response.output))
      throw new AppError(
        'MODEL_REFUSAL',
        'The analysis service could not interpret this image. Try a different photo of the notice.',
        422,
      );
    if (response.status !== 'completed')
      throw new AppError(
        'INCOMPLETE_RESPONSE',
        'The analysis service did not finish a complete result. Please try again with a clearer photo.',
        502,
      );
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
      // A coarse reading score cannot discard independently confirmed source facts.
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
      analysis.language.detected !== null &&
      !config.supportedLanguages.includes(analysis.language.detected)
    ) {
      throw new AppError(
        'UNSUPPORTED_LANGUAGE',
        'This document uses a language that this prototype is not configured to read.',
        422,
      );
    }
    const usage = readUsage(response.usage);
    return resultSchema.parse({
      analysis,
      synthetic: false,
      debug: {
        model,
        duration_ms: Math.round(performance.now() - started),
        input_tokens: usage.inputTokens,
        output_tokens: usage.outputTokens,
        cached_input_tokens: usage.cachedInputTokens,
        estimated_cost_usd: calculateCost(usage, config.pricing[model]),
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
