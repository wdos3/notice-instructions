import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { loadConfig } from './config.js';

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
);
dotenv.config({ path: path.join(projectRoot, '.env'), quiet: true });
const config = loadConfig();
const port = Number(process.env.PORT || 3018);
if (!Number.isSafeInteger(port) || port < 1 || port > 65535)
  throw new Error('PORT must be an integer from 1 to 65535.');

const app = createApp({
  config,
  productionDirectory: path.join(projectRoot, 'dist'),
});
app.listen(port, '127.0.0.1', () => {
  console.info(`Notice Instructions server: http://127.0.0.1:${port}`);
  console.info(
    `Live analysis ${config.apiKey && config.model ? 'configured' : 'unavailable; synthetic demos remain available'}.`,
  );
});
