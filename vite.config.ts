import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const resolve = createRequire(import.meta.url).resolve;
const ocrAssetPath = '/assets/ocr-v1';
const paddleAssetPath = '/assets/paddle-ocr-v1';

// Tesseract fetches language packs and selects a compatible WebAssembly core by filename.
function ocrAssets(): Plugin {
  const assets = new Map<string, string>();
  for (const language of ['kor', 'eng']) {
    const name = `${language}.traineddata.gz`;
    assets.set(
      `${ocrAssetPath}/${name}`,
      resolve(`@tesseract.js-data/${language}/4.0.0_best_int/${name}`),
    );
  }
  for (const suffix of ['', '-simd', '-relaxedsimd']) {
    const name = `tesseract-core${suffix}-lstm.wasm.js`;
    assets.set(`${ocrAssetPath}/${name}`, resolve(`tesseract.js-core/${name}`));
  }
  // Use the SDK's packaged worker and its locked runtime, served on our origin.
  const paddle = fileURLToPath(import.meta.resolve('@paddleocr/paddleocr-js'));
  const sdkAssets = join(dirname(paddle), 'assets');
  const workers = readdirSync(sdkAssets).filter((name) =>
    /^worker-entry-.*\.js$/u.test(name),
  );
  if (workers.length !== 1)
    throw new Error('Expected one PaddleOCR worker in the SDK');
  assets.set(`${paddleAssetPath}/worker.js`, join(sdkAssets, workers[0]));
  const runtime = dirname(createRequire(paddle).resolve('onnxruntime-web'));
  for (const name of [
    'ort-wasm-simd-threaded.jsep.mjs',
    'ort-wasm-simd-threaded.jsep.wasm',
  ]) {
    assets.set(`${paddleAssetPath}/${name}`, join(runtime, name));
  }
  return {
    name: 'ocr-assets',
    config: () => ({
      define: {
        __OCR_ASSET_PATH__: JSON.stringify(ocrAssetPath),
        __PADDLE_OCR_PATH__: JSON.stringify(paddleAssetPath),
      },
    }),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = assets.get(req.url ?? '');
        if (!file) return next();
        void readFile(file).then((bytes) => {
          res.setHeader(
            'Content-Type',
            file.endsWith('.wasm')
              ? 'application/wasm'
              : file.endsWith('.gz')
                ? 'application/gzip'
                : 'text/javascript',
          );
          res.end(bytes);
        }, next);
      });
    },
    async generateBundle() {
      for (const [url, file] of assets) {
        this.emitFile({
          type: 'asset',
          fileName: url.slice(1),
          source: await readFile(file),
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), ocrAssets()],
  server: {
    port: 5178,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3018' },
  },
});
