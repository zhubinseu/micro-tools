import { build } from 'esbuild';
import { mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const out = 'public/ocr';
mkdirSync(out, { recursive: true });
const ort = resolve('node_modules/@paddleocr/paddleocr-js/node_modules/onnxruntime-web/dist');
for (const suffix of ['mjs', 'wasm']) {
  const file = 'ort-wasm-simd-threaded.' + suffix;
  copyFileSync(ort + '/' + file, out + '/' + file);
}
await build({
  entryPoints: ['workers/image-ocr.js'],
  outfile: out + '/reader.js',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  minify: true,
  alias: { 'onnxruntime-web': ort + '/ort.wasm.min.mjs' },
  external: ['fs', 'path', 'crypto', 'url', 'worker_threads'],
});
const hashes = {
  det: 'ff6ab415b0a6e0c488550f2fb5d5046f1719848df220b2dc21b56402a65bc05d',
  rec: '1e13b22717b1edd89d4cde4fda272b6c17d5b505c97c2baea99da1a3a2d54b29',
};
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
await Promise.all(
  Object.entries(hashes).map(async ([role, hash]) => {
    const file = 'PP-OCRv6_tiny_' + role + '_onnx_infer.tar';
    const path = out + '/' + file;
    if (existsSync(path) && digest(readFileSync(path)) === hash) return;
    for (let i = 0; i < 3; i++) {
      try {
        const response = await fetch(
          'https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/' +
            file,
          { signal: AbortSignal.timeout(60000) },
        );
        if (!response.ok) throw Error('Model download ' + response.status);
        const bytes = Buffer.from(await response.arrayBuffer());
        if (digest(bytes) !== hash) throw Error('Unexpected model digest ' + file);
        writeFileSync(path, bytes);
        return;
      } catch (error) {
        if (i === 2) throw error;
      }
    }
  }),
);
copyFileSync('node_modules/@techstark/opencv-js/LICENSE', out + '/Apache-2.0.txt');
copyFileSync('node_modules/js-yaml/LICENSE', out + '/js-yaml.txt');
copyFileSync('licenses/ocr.txt', out + '/NOTICE.txt');
