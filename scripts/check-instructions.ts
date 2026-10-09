import dotenv from 'dotenv';
import { loadConfig } from '../server/config.js';
import { loadInstructions } from '../server/instructions.js';

dotenv.config({ quiet: true });

try {
  const { supportedLanguages } = loadConfig({
    SUPPORTED_DOCUMENT_LANGUAGES: process.env.SUPPORTED_DOCUMENT_LANGUAGES,
  });
  const instructions = await loadInstructions(supportedLanguages);
  console.info(
    `Instruction.md valid: ${instructions.systemPrompt.length} model-rule characters; ${instructions.imageRequest.length} image-request characters. No API call made.`,
  );
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Instruction validation failed.',
  );
  process.exitCode = 1;
}
