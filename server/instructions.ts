import fs from 'node:fs/promises';
import path from 'node:path';
import { AppError } from './errors.js';

export const MAX_INSTRUCTION_BYTES = 64 * 1024;
const languagePlaceholder = '{{SUPPORTED_LANGUAGES}}';
const sectionNames = ['MODEL_INSTRUCTIONS', 'IMAGE_REQUEST'] as const;

export interface LoadedInstructions {
  systemPrompt: string;
  imageRequest: string;
}

function configurationError(message: string, cause?: unknown): AppError {
  return new AppError(
    'INSTRUCTIONS_CONFIGURATION',
    `Live analysis instructions are unavailable. Ask the developer to fix Instruction.md: ${message}`,
    503,
    cause === undefined ? undefined : { cause },
  );
}

function parseInstructions(
  source: string,
  languages: readonly string[],
): LoadedInstructions {
  if (source.includes('\0'))
    throw configurationError(
      'use a UTF-8 text file without binary characters.',
    );
  if (
    !languages.length ||
    languages.some(
      (language) => !/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(language),
    )
  )
    throw configurationError(
      'configure supported languages as language codes without prose or control characters.',
    );

  const tokens = sectionNames.flatMap((section) => [
    `<!-- VISNOTICE:${section}:START -->`,
    `<!-- VISNOTICE:${section}:END -->`,
  ]);
  const markers = [...source.matchAll(/<!--\s*VISNOTICE:[\s\S]*?-->/g)];
  if (
    markers.some(([marker]) => !tokens.includes(marker)) ||
    tokens.some((token) => source.split(token).length !== 2)
  )
    throw configurationError(
      'include exactly one start and end marker for MODEL_INSTRUCTIONS and IMAGE_REQUEST, using the documented spelling.',
    );
  const lines = source.split(/\r?\n/);
  if (markers.some(([marker]) => !lines.some((line) => line.trim() === marker)))
    throw configurationError(
      'place each marker on its own line, with only optional surrounding whitespace.',
    );

  const sections = sectionNames.map((section) => {
    const startToken = `<!-- VISNOTICE:${section}:START -->`;
    const endToken = `<!-- VISNOTICE:${section}:END -->`;
    const start = source.indexOf(startToken);
    const end = source.indexOf(endToken);
    const content = source.slice(start + startToken.length, end).trim();
    if (end < start || !content)
      throw configurationError(
        'keep both marked sections non-empty and place each end marker after its start marker.',
      );
    return { start, end: end + endToken.length, content };
  });
  if (!(
    sections[0].end <= sections[1].start || sections[1].end <= sections[0].start
  ))
    throw configurationError(
      'keep the two marked sections separate, without nesting or overlap.',
    );

  const [model, image] = sections;
  const unexpanded = model.content.split(languagePlaceholder).join('');
  if (
    unexpanded.includes('{{') ||
    unexpanded.includes('}}') ||
    image.content.includes('{{') ||
    image.content.includes('}}')
  )
    throw configurationError(
      'use only {{SUPPORTED_LANGUAGES}} in MODEL_INSTRUCTIONS, with no placeholders in IMAGE_REQUEST.',
    );
  const systemPrompt = model.content
    .split(languagePlaceholder)
    .join(languages.join(', '));
  if (
    Buffer.byteLength(systemPrompt + image.content, 'utf8') >
    MAX_INSTRUCTION_BYTES
  )
    throw configurationError('keep the expanded instructions within 64 KiB.');
  return { systemPrompt, imageRequest: image.content };
}

/** Read trusted developer configuration afresh; never fall back to built-in prompts. */
export async function loadInstructions(
  languages: readonly string[],
  filePath = path.resolve(process.cwd(), 'Instruction.md'),
): Promise<LoadedInstructions> {
  try {
    const file = await fs.open(filePath, 'r');
    try {
      // Bound the read itself so an accidentally huge configuration cannot use
      // unbounded memory. One extra byte distinguishes an oversized file.
      const bytes = Buffer.alloc(MAX_INSTRUCTION_BYTES + 1);
      let length = 0;
      while (length < bytes.length) {
        const { bytesRead } = await file.read(
          bytes,
          length,
          bytes.length - length,
          null,
        );
        if (!bytesRead) break;
        length += bytesRead;
      }
      if (length > MAX_INSTRUCTION_BYTES)
        throw configurationError(
          'keep the complete UTF-8 file at or below 64 KiB.',
        );
      const source = new TextDecoder('utf-8', { fatal: true }).decode(
        bytes.subarray(0, length),
      );
      return parseInstructions(source, languages);
    } finally {
      await file.close();
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw configurationError(
      'provide a readable UTF-8 file on the server.',
      error,
    );
  }
}
