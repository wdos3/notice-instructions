import OpenAI from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  interpretationSchema,
  validateInterpretation,
  type Interpretation,
} from '../shared/profile.js';
import type { AppConfig } from './config.js';
import { readUsage, calculateCost } from './cost.js';
import { AppError, providerError } from './errors.js';

type ProfileRequest = {
  model: string;
  input: Array<{ role: 'system' | 'user'; content: string }>;
  text: { format: ReturnType<typeof zodTextFormat> };
  store: false;
  max_output_tokens: number;
  reasoning?: { effort: NonNullable<AppConfig['reasoningEffort']> };
  service_tier?: AppConfig['serviceTier'];
};
export interface ProfileProvider {
  parse(
    request: ProfileRequest,
    options: { signal: AbortSignal },
  ): Promise<{
    status?: string;
    output_parsed?: unknown;
    usage?: unknown;
    model?: unknown;
    service_tier?: unknown;
  }>;
}
export type ProfileInterpreter = (
  text: string,
  signal: AbortSignal,
) => Promise<{ interpretation: Interpretation; cost: number | null }>;
export async function loadProfileInstructions(): Promise<string> {
  try {
    const bytes = await readFile(
      path.resolve(process.cwd(), 'ProfileInstruction.md'),
    );
    if (bytes.length > 16384) throw new Error('Too large');
    const prompt = new TextDecoder('utf-8', { fatal: true })
      .decode(bytes)
      .trim();
    if (!prompt || prompt.includes('\0'))
      throw new Error('Invalid instructions');
    return prompt;
  } catch (error) {
    throw new AppError(
      'INSTRUCTIONS_CONFIGURATION',
      'Preference instructions are unavailable. You can edit goals manually.',
      503,
      { cause: error },
    );
  }
}
export function createProfileInterpreter(
  config: AppConfig,
  injected?: ProfileProvider,
): ProfileInterpreter {
  const client =
    !injected && config.apiKey
      ? new OpenAI({
          apiKey: config.apiKey,
          timeout: Math.min(config.timeoutMs, 45000),
          maxRetries: 0,
        })
      : null;
  const provider =
    injected ??
    (client
      ? {
          parse: (request: ProfileRequest, options: { signal: AbortSignal }) =>
            client.responses.parse(request, options),
        }
      : null);
  return async (text, signal) => {
    if (!provider || !config.apiKey || !config.model)
      throw new AppError(
        'LIVE_NOT_CONFIGURED',
        'Preference interpretation is unavailable. You can add categories and goals manually.',
        503,
      );
    if (signal.aborted)
      throw new AppError(
        'REQUEST_CANCELLED',
        'Preference interpretation was cancelled.',
        499,
      );
    const prompt = await loadProfileInstructions();
    if (signal.aborted)
      throw new AppError(
        'REQUEST_CANCELLED',
        'Preference interpretation was cancelled.',
        499,
      );
    try {
      const response = await provider.parse(
        {
          model: config.model,
          input: [
            { role: 'system', content: prompt },
            { role: 'user', content: text },
          ],
          text: {
            format: zodTextFormat(
              interpretationSchema,
              'preference_interpretation',
            ),
          },
          store: false,
          max_output_tokens: Math.min(config.maxOutputTokens, 3000),
          ...(config.reasoningEffort
            ? { reasoning: { effort: config.reasoningEffort } }
            : {}),
          ...(config.serviceTier ? { service_tier: config.serviceTier } : {}),
        },
        { signal },
      );
      if (signal.aborted)
        throw new AppError(
          'REQUEST_CANCELLED',
          'Preference interpretation was cancelled.',
          499,
        );
      if (response.status !== 'completed')
        throw new AppError(
          'INCOMPLETE_RESPONSE',
          'Your preferences could not be interpreted completely. Try shorter text or edit goals manually.',
          502,
        );
      let interpretation: Interpretation;
      try {
        interpretation = validateInterpretation(text, response.output_parsed);
      } catch (error) {
        throw new AppError(
          'INVALID_INTERPRETATION',
          'The interpretation could not be verified. Try clearer text or add goals manually.',
          502,
          { cause: error },
        );
      }
      return {
        interpretation,
        cost:
          response.model === config.model
            ? calculateCost(
                readUsage(response.usage),
                config.pricing[config.model],
                typeof response.service_tier === 'string'
                  ? response.service_tier
                  : null,
              )
            : null,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (signal.aborted)
        throw new AppError(
          'REQUEST_CANCELLED',
          'Preference interpretation was cancelled.',
          499,
          { cause: error },
        );
      throw providerError(error);
    }
  };
}
