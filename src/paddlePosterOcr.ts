import { PaddleOCR } from '@paddleocr/paddleocr-js';
import { prepareOverviewUpload } from './imageUpload';

declare const __PADDLE_OCR_PATH__: string;
const batchTimeoutMs = 90_000;

export async function readPaddlePosters(
  files: readonly File[],
  signal: AbortSignal,
) {
  const limit = AbortSignal.any([signal, AbortSignal.timeout(batchTimeoutMs)]);
  limit.throwIfAborted();
  const assetPath = new URL(`${__PADDLE_OCR_PATH__}/`, location.href);
  let worker: Worker | undefined;
  const results = new Map<File, string>();
  const stop = () => worker?.terminate();
  let onAbort: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    onAbort = () => {
      stop();
      reject(limit.reason);
    };
    limit.addEventListener('abort', onAbort, { once: true });
  });
  const read = async () => {
    const ocr = await PaddleOCR.create({
      textDetectionModelName: 'PP-OCRv5_mobile_det',
      textDetectionModelAsset: {
        url: new URL('mobile-det.tar', assetPath).href,
      },
      textRecognitionModelName: 'korean_PP-OCRv5_mobile_rec',
      textRecognitionModelAsset: {
        url: new URL('korean-rec.tar', assetPath).href,
      },
      worker: {
        createWorker: () => {
          limit.throwIfAborted();
          worker = new Worker(new URL('worker.js', assetPath), {
            type: 'module',
          });
          return worker;
        },
      },
      ortOptions: {
        backend: 'wasm',
        numThreads: 1,
        simd: true,
        wasmPaths: assetPath.href,
      },
    });
    for (const file of files) {
      limit.throwIfAborted();
      const image = await prepareOverviewUpload(file, limit);
      const [reading] = await ocr.predict(image);
      limit.throwIfAborted();
      const text = reading.items
        .map((line) => line.text)
        .join('\n')
        .trim();
      if (text) results.set(file, text);
    }
    await ocr.dispose();
  };
  try {
    await Promise.race([read(), cancelled]);
  } catch (cause) {
    if (!signal.aborted)
      console.warn(
        'Local PaddleOCR could not finish checking similar posters.',
        cause,
      );
  } finally {
    limit.removeEventListener('abort', onAbort!);
    stop();
  }
  return results;
}
