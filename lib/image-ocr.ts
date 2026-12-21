import { makeCanvas, type Source, type Box } from './image-studio';
export type Line = { poly: number[][]; text: string; score: number };
export type Page = { source: Source; turn: number; area: Box };
export function page(source: Source, turn = 0): Page {
  const { w, h } = source;
  return { source, turn, area: { x: 0, y: 0, w: turn % 2 ? h : w, h: turn % 2 ? w : h } };
}
// Draw from the original for every crop and tile, never from the scaled preview.
export function render(
  canvas: HTMLCanvasElement,
  p: Page,
  start: number,
  height: number,
  scale: number,
) {
  const { area, source, turn } = p;
  canvas.width = Math.max(1, Math.round(area.w * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(canvas.width / area.w, canvas.height / height);
  ctx.translate(-area.x, -area.y - start);
  ctx.translate(turn === 1 || turn === 2 ? source.h : 0, 0);
  if (turn === 2) ctx.translate(source.w - source.h, source.h);
  if (turn === 3) ctx.translate(0, source.w);
  ctx.rotate((turn * Math.PI) / 2);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source.image, 0, 0);
  return ctx;
}
export function slices(p: Page) {
  const { w, h } = p.area;
  const scale = Math.min(2, Math.max(1, 860 / w), 1440 / w);
  const count = Math.ceil((h * scale) / 1344);
  const margin = Math.ceil(96 / scale);
  return Array.from({ length: count }, (_, i) => {
    const top = Math.round((i * h) / count),
      bottom = Math.round(((i + 1) * h) / count);
    const start = Math.max(0, top - margin),
      end = Math.min(h, bottom + margin);
    return { start, height: end - start, scale, top, bottom };
  });
}
type Slice = ReturnType<typeof slices>[number];
export function pixels(p: Page, s: Slice, enhance: boolean) {
  const canvas = makeCanvas(1, 1);
  const ctx = render(canvas, p, s.start, s.height, s.scale);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = canvas.height = 1;
  if (enhance) {
    const d = image.data,
      hist = new Uint32Array(256);
    const lum = (i: number) => (77 * d[i] + 150 * d[i + 1] + 29 * d[i + 2]) >> 8;
    for (let i = 0; i < d.length; i += 16) hist[lum(i)]++;
    function percentile(q: number) {
      let n = q * Math.ceil(d.length / 16);
      for (let k = 0; k < 256; k++) if ((n -= hist[k]) <= 0) return k;
      return 255;
    }
    const lo = percentile(0.01),
      hi = percentile(0.99),
      dark = percentile(0.5) < 105;
    const gain = hi - lo < 20 ? 1 : Math.min(2.2, 255 / (hi - lo));
    for (let i = 0; i < d.length; i += 4) {
      const v = gain === 1 ? lum(i) : (lum(i) - lo) * gain;
      d[i] = d[i + 1] = d[i + 2] = dark ? 255 - v : v;
    }
  }
  return image;
}
type Row = { x: number; y: number; h: number; text: string; quality: number; tile: number };
export function collect(rows: Row[], items: Line[], s: Slice) {
  for (const item of items) {
    const text = item.text.trim();
    if (!text || !item.poly.length) continue;
    const ys = item.poly.map((t) => (t[1] * s.height) / Math.round(s.height * s.scale) + s.start);
    const top = Math.min(...ys),
      bottom = Math.max(...ys);
    const y = (top + bottom) / 2,
      h = Math.max(1, bottom - top);
    const x = Math.min(...item.poly.map((t) => t[0] / s.scale));
    // Prefer the detection away from a seam. Keep repeated lines at distinct locations.
    const quality = item.score + (y >= s.top && y < s.bottom ? 1 : 0);
    if (
      (top <= s.start + 1 && s.start > 0 && y < s.top) ||
      (bottom >= s.start + s.height - 1 && y > s.bottom)
    )
      continue;
    const other = rows.find(
      (r) =>
        r.tile !== s.start &&
        Math.abs(r.y - y) < 0.48 * Math.max(r.h, h) &&
        Math.abs(r.x - x) < Math.max(h, r.h),
    );
    const line = { x, y, h, text, quality, tile: s.start };
    if (!other) rows.push(line);
    else if (quality > other.quality) Object.assign(other, line);
  }
}
export function format(rows: Row[]) {
  const lines = rows.sort((a, b) =>
    Math.abs(a.y - b.y) < 0.45 * Math.min(a.h, b.h) ? a.x - b.x : a.y - b.y,
  );
  let smart = '';
  lines.forEach(({ text, y, h, x }, i) => {
    const prev = lines[i - 1];
    if (prev) {
      const same = Math.abs(y - prev.y) < 0.45 * Math.min(h, prev.h);
      const paragraph =
        y - prev.y > 1.95 * Math.max(prev.h, h) ||
        Math.abs(x - prev.x) > h * 1.3 ||
        /[。！？.!?：:]$/.test(prev.text) ||
        /^(\d+[.)、]|[•-])/.test(text);
      smart += same
        ? ' '
        : paragraph
          ? '\n'
          : /[\p{Script=Han}]$/u.test(prev.text) || /^\p{Script=Han}/u.test(text)
            ? ''
            : ' ';
    }
    smart += text;
  });
  return { raw: lines.map((r) => r.text).join('\n'), smart };
}
export function recognize(
  p: Page,
  enhance: boolean,
  signal: AbortSignal,
  progress: (stage: 'loading' | 'reading', n: number, total: number) => void,
) {
  return new Promise<ReturnType<typeof format>>((resolve, reject) => {
    const worker = new Worker('/ocr/reader.js', { type: 'module' });
    const parts = slices(p),
      rows: Row[] = [];
    let index = 0,
      assets = 0,
      timer: number;
    const stop = () => {
      clearTimeout(timer);
      worker.terminate();
      signal.removeEventListener('abort', abort);
    };
    function abort() {
      stop();
      reject(new Error('stop'));
    }
    function fail() {
      stop();
      reject(new Error('failed'));
    }
    const guard = () => {
      clearTimeout(timer);
      timer = window.setTimeout(fail, 120000);
    };
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = worker.onmessageerror = fail;
    worker.onmessage = ({ data }) => {
      try {
        guard();
        if (data.stage === 'asset') {
          progress('loading', ++assets, 2);
          return;
        }
        if (data.stage === 'result') collect(rows, data.items, parts[index++]);
        else if (data.stage !== 'ready') return fail();
        if (index === parts.length) {
          const result = format(rows);
          stop();
          resolve(result);
          return;
        }
        progress('reading', index + 1, parts.length);
        const image = pixels(p, parts[index], enhance);
        worker.postMessage({ image }, [image.data.buffer]);
      } catch {
        fail();
      }
    };
    guard();
    progress('loading', 0, 2);
    worker.postMessage({ start: 'PP-OCRv6_tiny' });
  });
}
