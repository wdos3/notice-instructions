import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';
import workerPath from 'tesseract.js/dist/worker.min.js?url';

const OCR_TIMEOUT_MS = 20_000;
declare const __OCR_ASSET_PATH__: string;

export function createPosterOcr() {
  const lifetime = new AbortController();
  let worker: Worker | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  function stopWorker() {
    void worker?.terminate();
    worker = undefined;
  }

  async function recognize(file: File, signal: AbortSignal) {
    const recognition = new Promise<string>((resolve, reject) => {
      const run = async () => {
        let engine = worker;
        if (!engine) {
          signal.throwIfAborted();
          const assetPath = new URL(__OCR_ASSET_PATH__, location.href).href;
          engine = await createWorker(['kor', 'eng'], OEM.LSTM_ONLY, {
            workerPath: new URL(workerPath, location.href).href,
            corePath: assetPath,
            langPath: assetPath,
            workerBlobURL: false,
            cacheMethod: 'none',
            errorHandler: reject,
          });
          if (signal.aborted) {
            await engine.terminate();
            signal.throwIfAborted();
          }
          worker = engine;
          await engine.setParameters({
            tessedit_pageseg_mode: PSM.AUTO,
          });
        }
        const { data } = await engine.recognize(file);
        return data.text.trim();
      };
      void run().then(resolve, reject);
    });

    // Terminating Tesseract during a job does not settle its in-flight promise.
    let onAbort: () => void;
    const aborted = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(signal.reason);
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      return await Promise.race([recognition, aborted]);
    } finally {
      signal.removeEventListener('abort', onAbort!);
    }
  }

  return {
    read(file: File, signal: AbortSignal) {
      const job = queue.then(async () => {
        if (signal.aborted || lifetime.signal.aborted) return undefined;
        try {
          const text = await recognize(
            file,
            AbortSignal.any([
              signal,
              lifetime.signal,
              AbortSignal.timeout(OCR_TIMEOUT_MS),
            ]),
          );
          return signal.aborted ? undefined : text || undefined;
        } catch (cause) {
          stopWorker();
          if (!lifetime.signal.aborted && !signal.aborted)
            console.warn('Local poster OCR could not finish.', cause);
          return undefined;
        }
      });
      queue = job;
      return job;
    },
    dispose() {
      lifetime.abort();
      stopWorker();
    },
  };
}
