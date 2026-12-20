import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const source = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
const { version } = JSON.parse(readFileSync(join(source, 'package.json'), 'utf8'));
const dest = join('public', 'pdfjs', version);
mkdirSync(dest, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'iccs', 'wasm', 'LICENSE']) {
  cpSync(join(source, dir), join(dest, dir), { recursive: true });
}
for (const name of ['pdf', 'pdf.worker']) {
  cpSync(join(source, 'legacy', 'build', name + '.min.mjs'), join(dest, name + '.js'));
}

// Self-host the diagram renderer. Only the isolated preview frame loads it.
const mermaid = dirname(createRequire(import.meta.url).resolve('mermaid/package.json'));
mkdirSync('public/mermaid', { recursive: true });
cpSync(join(mermaid, 'dist/mermaid.min.js'), 'public/mermaid/mermaid.min.js');
cpSync(join(mermaid, 'LICENSE'), 'public/mermaid/LICENSE');

const slides = dirname(createRequire(import.meta.url).resolve('pptxgenjs'));
mkdirSync('public/pptx', { recursive: true });
cpSync(join(slides, 'pptxgen.bundle.js'), 'public/pptx/pptxgen.bundle.js');
cpSync(join(slides, '../LICENSE'), 'public/pptx/LICENSE');

// Keep inference assets on the same origin. Only the cutout worker loads these.
const cutout = 'public/cutout';
mkdirSync(cutout, { recursive: true });
for (const name of ['ort.wasm.min.js', 'ort-wasm-simd.wasm', 'ort-wasm.wasm']) {
  cpSync(join('node_modules/onnxruntime-web/dist', name), join(cutout, name));
}
cpSync('node_modules/@rmbg/model-u2netp/u2netp.onnx', join(cutout, 'u2netp.onnx'));
cpSync('licenses/U2Net.txt', join(cutout, 'U2Net.txt'));
cpSync('licenses/cutout.txt', join(cutout, 'NOTICE.txt'));
