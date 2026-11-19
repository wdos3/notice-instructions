import { analyzePhotoEdges } from './photoPreprocess';

self.onmessage = (event: MessageEvent<ImageData>) => {
  try {
    self.postMessage(analyzePhotoEdges(event.data));
  } catch {
    // Preprocessing is advisory: an unusable preview keeps the original framing.
    self.postMessage(null);
  }
};
