// One image per worker. Termination also frees the WASM heap.
self.onmessage = async ({ data }) => {
  try {
    importScripts('/cutout/ort.wasm.min.js');
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = '/cutout/';
    const session = await ort.InferenceSession.create('/cutout/u2netp.onnx', {
      executionProviders: ['wasm'],
    });
    const length = 320 * 320;
    const input = new Float32Array(length * 3);
    const mean = [0.485, 0.456, 0.406];
    const std = [0.229, 0.224, 0.225];
    for (let i = 0; i < length; i++) {
      for (let j = 0; j < 3; j++) input[j * length + i] = (data[i * 4 + j] / 255 - mean[j]) / std[j];
    }
    const result = await session.run({
      [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, 320, 320]),
    });
    const output = result[session.outputNames[0]].data;
    const mask = new Uint8ClampedArray(length);
    let min = 1,
      max = 0;
    for (const value of output) {
      min = Math.min(min, value);
      max = Math.max(max, value);
    }
    if (!(max - min > 0.05)) throw Error();
    for (let i = 0; i < length; i++) mask[i] = (255 * (output[i] - min)) / (max - min);
    self.postMessage(mask, [mask.buffer]);
  } catch {
    self.postMessage(null);
  }
};
