import cv from '@techstark/opencv-js';
import { PaddleOCR } from '@paddleocr/paddleocr-js';
let engine;
const base = new URL('./', self.location.href).href;
async function model(url) {
  let cache;
  try {
    cache = await caches.open('bayaba-ocr-1');
    const stored = await cache.match(url);
    if (stored) {
      self.postMessage({ stage: 'asset' });
      return stored;
    }
  } catch {}
  const response = await fetch(url);
  if (!response.ok) throw Error('Model download');
  try {
    await cache?.put(url, response.clone());
  } catch {}
  self.postMessage({ stage: 'asset' });
  return response;
}
self.onmessage = async ({ data }) => {
  try {
    if (data.start) {
      const name = data.start;
      const asset = (key) => ({ url: base + name + '_' + key + '_onnx_infer.tar' });
      engine = await PaddleOCR.create({
        fetch: model,
        textDetectionModelName: name + '_det',
        textRecognitionModelName: name + '_rec',
        textDetectionModelAsset: asset('det'),
        textRecognitionModelAsset: asset('rec'),
        textRecognitionBatchSize: 3,
        ortOptions: { backend: 'wasm', numThreads: 1, wasmPaths: base },
      });
      self.postMessage({ stage: 'ready' });
    } else {
      const mat = cv.matFromImageData(data.image);
      try {
        const [result] = await engine.predict(mat, {
          textDetLimitSideLen: 1280,
          textDetLimitType: 'max',
          textRecScoreThresh: 0.4,
        });
        self.postMessage({ stage: 'result', items: result.items });
      } finally {
        mat.delete();
      }
    }
  } catch (error) {
    console.error(error);
    self.postMessage({ stage: 'error' });
  }
};
