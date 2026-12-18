import OpenAI from 'openai';
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { zodTextFormat } from 'openai/helpers/zod';
import {
  posterSceneSchema,
  MAX_POSTERS_PER_PHOTO,
  normalizePosterScene,
  type PosterImageSize,
  type PosterSceneResult,
} from '../shared/posters.js';
import type { AppConfig } from './config.js';
import type { AnalysisProvider } from './analyzer.js';
import type { ValidatedImage } from './image.js';
import { AppError, providerError } from './errors.js';
import { calculateCost, readUsage } from './cost.js';
import { refinePosterGeometry } from './posterBounds.js';

const detectedSceneSchema = posterSceneSchema.extend({
  posters: z
    .array(
      posterSceneSchema.shape.posters.element.omit({ outline: true }).extend({
        paper_overlap: z
          .enum(['none', 'edge_only', 'body_covered'])
          .describe(
            'Classify by depth into this sheet. A thin band along an outer edge is edge_only even when it spans the full edge or touches artwork. A foreground sheet substantially covering the interior is body_covered.',
          ),
        visible_content: z
          .enum(['notice', 'fragment'])
          .describe(
            'Use fragment if the visible area contains only branding, artwork, a partial header, or content printed on a different sheet.',
          ),
      }),
    )
    .max(MAX_POSTERS_PER_PHOTO),
});

export type PosterDetector = (
  image: ValidatedImage,
  signal: AbortSignal,
) => Promise<{
  result: PosterSceneResult;
  cost: number | null;
}>;

export async function loadPosterInstructions() {
  try {
    const prompt = await readFile(
      path.resolve(process.cwd(), 'PosterInstruction.md'),
      'utf8',
    );
    if (!prompt.trim() || prompt.length > 16000 || prompt.includes('\0'))
      throw new Error('Invalid poster instructions.');
    return prompt;
  } catch (cause) {
    throw new AppError(
      'INSTRUCTIONS_CONFIGURATION',
      'Poster detection instructions are unavailable.',
      503,
      { cause },
    );
  }
}

function coordinateGrid({ width, height }: PosterImageSize) {
  // The clean photo remains the source for reading, cropping and edge fitting.
  // The second view anchors the model's coordinates to the same image frame.
  const marks = Array.from({ length: 9 }, (_, index) => {
    const fraction = (index + 1) / 10;
    const x = fraction * width;
    const y = fraction * height;
    return `<path d="M${x} 0V${height} M0 ${y}H${width}" stroke="#fff" opacity=".45" stroke-dasharray="9 9"/>
      <path d="M${x - 1} 0V${height} M0 ${y - 1}H${width}" stroke="#111" opacity=".45" stroke-dasharray="9 9"/>
      <text x="${x}" y="40">${fraction}</text><text x="3" y="${y}">${fraction}</text>`;
  }).join('');
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="sans-serif" font-weight="bold" font-size="34" fill="#fff" stroke="#111" stroke-width="2">${marks}</svg>`,
  );
}

export function createPosterDetector(
  config: AppConfig,
  injected?: AnalysisProvider,
): PosterDetector {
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
        'Poster detection is unavailable. Ask the developer to check the server configuration.',
        503,
      );
    signal.throwIfAborted();
    const started = performance.now();
    const prompt = await loadPosterInstructions();
    const prepared = await sharp(image.bytes, {
      limitInputPixels: config.maxImagePixels,
    })
      .rotate()
      .resize({
        width: 2400,
        height: 2400,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#fff' })
      .jpeg({ quality: 90 })
      .toBuffer({ resolveWithObject: true });
    const bytes = prepared.data;
    const gridded = await sharp(bytes)
      .composite([{ input: coordinateGrid(prepared.info) }])
      .jpeg({ quality: 90 })
      .toBuffer();
    signal.throwIfAborted();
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
                  text: 'Locate the notices and check what covers each sheet. Keep independently readable notices with edge-only overlap. Coordinates refer to this upright image. The second image is the same photo with a normalized coordinate grid drawn over it in 0.1 steps. Use the first image to identify paper and the second image to measure each visible paper edge. Before returning the numbers, check each candidate box against the grid labels.',
                },
                {
                  type: 'input_image',
                  image_url: `data:image/jpeg;base64,${bytes.toString('base64')}`,
                  detail: config.imageDetail,
                },
                {
                  type: 'input_image',
                  image_url: `data:image/jpeg;base64,${gridded.toString('base64')}`,
                  detail: config.imageDetail,
                },
              ],
            },
          ],
          text: { format: zodTextFormat(detectedSceneSchema, 'poster_scene') },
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
          'Poster detection was cancelled.',
          499,
          { cause },
        );
      throw providerError(cause);
    }
    signal.throwIfAborted();
    if (response.status !== 'completed')
      throw new AppError(
        'INCOMPLETE_RESPONSE',
        'Poster detection did not finish. Retry this photo or take a closer photo.',
        502,
      );
    let scene;
    try {
      const detected = detectedSceneSchema.parse(response.output_parsed);
      scene = normalizePosterScene(
        {
          ...detected,
          posters: detected.posters.flatMap(
            ({ paper_overlap, visible_content, ...poster }) =>
              paper_overlap === 'body_covered' || visible_content === 'fragment'
                ? []
                : [poster],
          ),
        },
        prepared.info,
      );
    } catch (cause) {
      throw new AppError(
        'MALFORMED_RESPONSE',
        'Poster boundaries could not be verified. Retry this photo.',
        502,
        { cause },
      );
    }
    if (scene.posters.length) {
      const { data, info } = await sharp(bytes)
        .resize({
          width: 1200,
          height: 1200,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .greyscale()
        .raw()
        .toBuffer({ resolveWithObject: true });
      signal.throwIfAborted();
      const preview = { data, width: info.width, height: info.height };
      scene.posters = scene.posters.map((poster) => ({
        ...poster,
        ...refinePosterGeometry(poster.bounds, preview),
      }));
    }
    return {
      result: { scene, timing_ms: Math.round(performance.now() - started) },
      cost:
        response.model === config.overview.model
          ? calculateCost(
              readUsage(response.usage),
              config.pricing[config.overview.model],
              typeof response.service_tier === 'string'
                ? response.service_tier
                : null,
            )
          : null,
    };
  };
}
