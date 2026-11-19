import dotenv from 'dotenv';
import { loadConfig } from '../server/config.js';
import { loadInstructions } from '../server/instructions.js';
import { loadProfileInstructions } from '../server/profile.js';
import { loadOverviewInstructions } from '../server/overview.js';
import { loadPosterInstructions } from '../server/posters.js';

dotenv.config({ quiet: true });

try {
  const { supportedLanguages } = loadConfig({
    SUPPORTED_DOCUMENT_LANGUAGES: process.env.SUPPORTED_DOCUMENT_LANGUAGES,
  });
  const instructions = await loadInstructions(supportedLanguages);
  const profileInstructions = await loadProfileInstructions();
  const overviewInstructions = await loadOverviewInstructions();
  const posterInstructions = await loadPosterInstructions();
  console.info(
    `PosterInstruction.md valid: ${posterInstructions.length} characters. No API call made.`,
  );
  console.info(
    `OverviewInstruction.md valid: ${overviewInstructions.length} characters. No API call made.`,
  );
  console.info(
    `Instruction.md valid: ${instructions.systemPrompt.length} model-rule characters; ${instructions.imageRequest.length} image-request characters. No API call made.`,
  );
  console.info(
    `ProfileInstruction.md valid: ${profileInstructions.length} characters. No API call made.`,
  );
} catch (error) {
  console.error(
    error instanceof Error ? error.message : 'Instruction validation failed.',
  );
  process.exitCode = 1;
}
