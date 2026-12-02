import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const resolve = createRequire(import.meta.url).resolve;
const ocrAssetPath = '/assets/ocr-v1';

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
  return {
    name: 'ocr-assets',
    config: () => ({
      define: { __OCR_ASSET_PATH__: JSON.stringify(ocrAssetPath) },
    }),
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = assets.get(req.url ?? '');
        if (!file) return next();
        void readFile(file).then((bytes) => {
          res.setHeader(
            'Content-Type',
            file.endsWith('.js') ? 'text/javascript' : 'application/gzip',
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
