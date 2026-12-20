import { LocalizedError } from '@/lib/localized-error';
import { encodeImage } from './image-output';

export type Mode =
  | 'image-crop'
  | 'image-stitch'
  | 'image-watermark'
  | 'image-to-pdf'
  | 'image-split'
  | 'id-photo';
export type Source = { name: string; image: HTMLImageElement | HTMLCanvasElement; w: number; h: number };
export const presets = [
  ['一寸', 295, 413],
  ['二寸', 413, 579],
  ['小二寸', 413, 531],
  ['小一寸', 260, 378],
] as const;
export const base = {
  zoom: 100,
  x: 50,
  y: 50,
  width: 295,
  height: 413,
  preset: '一寸',
  bg: '',
  tolerance: 50,
  ratio: '原图',
  vertical: true,
  gap: 0,
  spacing: 100,
  cutsX: [] as number[],
  cutsY: [] as number[],
  color: '#ffffff',
  rows: 3,
  cols: 3,
  prefix: 'tile',
  text: '仅供审核使用',
  style: '平铺',
  size: 5,
  opacity: 45,
  angle: -25,
  paper: 'A4 纵向',
  margin: 24,
  format: 'png',
  kb: '',
};
export type Settings = typeof base;
export type Box = { x: number; y: number; w: number; h: number };
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
export const multi = (mode: Mode) => ['image-to-pdf', 'image-watermark', 'image-stitch'].includes(mode);

export function makeCanvas(w: number, h: number) {
  if (w < 1 || h < 1 || w * h > 16000000 || w > 16384 || h > 16384)
    throw new LocalizedError('输出尺寸超出限制，请缩小原图或减少图片数量。');
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return el;
}

export async function loadSource(file: File): Promise<Source> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 25e6)
    throw new LocalizedError('每张需为 25 MB 以内的 JPG、PNG 或 WebP。');
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    const w = image.naturalWidth,
      h = image.naturalHeight;
    if (!w || !h || w * h > 16000000 || Math.max(w, h) > 16384) throw Error();
    return { name: file.name, image, w, h };
  } catch {
    throw new LocalizedError('图片无法读取或超过 1600 万像素，请换用较小的有效图片。');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function boundaries(count: number, size: number, custom: number[]) {
  return [0, ...Array.from({ length: count - 1 }, (_, i) =>
    custom[i] ?? Math.round((i + 1) * size / count)), size];
}

export function layout(mode: Mode, sources: Source[], index: number, s: Settings) {
  const item = sources[index];
  let { w, h } = item;
  const boxes: Box[] = [];
  if (mode === 'id-photo' || (mode === 'image-crop' && s.ratio === '自定义')) {
    w = s.width;
    h = s.height;
    if (![w, h].every((n) => Number.isInteger(n) && n >= 1 && n <= (mode === 'id-photo' ? 2000 : 10000)))
      throw new LocalizedError(mode === 'id-photo' ? '宽高需为 1 到 2000 的整数。' : '宽高需为 1 到 10000 的整数。');
  } else if (mode === 'image-crop') {
    const [a, b] = s.ratio === '原图' ? [w, h] : s.ratio.split(':').map(Number);
    const scale = (Math.min(w / a, h / b) * 100) / s.zoom;
    w = Math.max(1, Math.round(a * scale));
    h = Math.max(1, Math.round(b * scale));
  } else if (mode === 'image-stitch') {
    const cross = Math.min(...sources.map((i) => (s.vertical ? i.w : i.h)));
    let pos = 0;
    for (const src of sources) {
      const length = Math.max(1, Math.round(cross * (s.vertical ? src.h / src.w : src.w / src.h)));
      boxes.push(
        s.vertical ? { x: 0, y: pos, w: cross, h: length } : { x: pos, y: 0, w: length, h: cross },
      );
      pos += length + s.gap;
    }
    w = s.vertical ? cross : pos - s.gap;
    h = s.vertical ? pos - s.gap : cross;
  } else if (mode === 'image-split') {
    const { rows, cols } = s;
    if (![rows, cols].every((n) => Number.isInteger(n) && n >= 1 && n <= 10) || rows > h || cols > w)
      throw new LocalizedError('行列数应为 1 到 10 的整数，且不能超过图片像素。');
    const xs = boundaries(cols, w, s.cutsX);
    const ys = boundaries(rows, h, s.cutsY);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        // Shared boundaries keep every pixel exactly once, even for odd dimensions.
        const x = xs[c], y = ys[r];
        boxes.push({
          x,
          y,
          w: xs[c + 1] - x,
          h: ys[r + 1] - y,
        });
      }
  } else if (mode === 'image-to-pdf') {
    if (s.paper !== '跟随原图') [w, h] = s.paper === 'A4 纵向' ? [595, 842] : [842, 595];
    const margin = s.paper === '跟随原图' ? 0 : s.margin;
    const fit = Math.min((w - 2 * margin) / item.w, (h - 2 * margin) / item.h);
    boxes.push({
      x: (w - item.w * fit) / 2,
      y: (h - item.h * fit) / 2,
      w: item.w * fit,
      h: item.h * fit,
    });
  }
  if (w * h > 16000000 || Math.max(w, h) > 16384) throw new LocalizedError('输出过大，请减少图片或缩小尺寸。');
  const scale = (Math.max(w / item.w, h / item.h) * s.zoom) / 100;
  return {
    w,
    h,
    boxes,
    extraX: Math.max(0, item.w * scale - w),
    extraY: Math.max(0, item.h * scale - h),
  };
}

// Sample the upper corners. Only alter matching pixels connected to the outer
// background. Leave interior regions (e.g. shirt details) alone.
function replaceBackdrop(ctx: CanvasRenderingContext2D, color: string, tolerance: number) {
  const { width: w, height: h } = ctx.canvas;
  const img = ctx.getImageData(0, 0, w, h),
    d = img.data;
  // Fully transparent areas carry black RGB values. Composite instead of
  // sampling them so dark hair or clothes cannot be mistaken for the backdrop.
  if (d[3] < 255 || d[w * 4 - 1] < 255) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    return;
  }
  const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const samples = [0, w - 1].map((x) => d.slice(x * 4, x * 4 + 3));
  const seen = new Uint8Array(w * h),
    queue = new Uint32Array(w * h);
  let tail = 0;
  function visit(p: number) {
    if (seen[p]) return;
    seen[p] = 1;
    const i = p * 4;
    const distance = (c: Uint8ClampedArray) =>
      (d[i] - c[0]) ** 2 + (d[i + 1] - c[1]) ** 2 + (d[i + 2] - c[2]) ** 2;
    const diff = Math.sqrt(Math.min(distance(samples[0]), distance(samples[1])));
    if (d[i + 3] && diff > tolerance) return;
    const alpha = d[i + 3] ? clamp((tolerance - diff) / Math.min(16, tolerance), 0, 1) : 1;
    for (let k = 0; k < 3; k++) d[i + k] += (rgb[k] - d[i + k]) * alpha;
    d[i + 3] = 255;
    queue[tail++] = p;
  }
  visit(0);
  visit(w - 1);
  for (let head = 0; head < tail; head++) {
    const p = queue[head];
    if (p % w) visit(p - 1);
    if (p % w !== w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < w * (h - 1)) visit(p + w);
  }
  ctx.putImageData(img, 0, 0);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
}

function watermark(ctx: CanvasRenderingContext2D, w: number, h: number, s: Settings) {
  const text = s.text.trim();
  if (!text) return;
  ctx.globalAlpha = s.opacity / 100;
  ctx.fillStyle = s.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tiled = s.style === '平铺';
  const angle = (s.angle * Math.PI) / 180;
  let font = (Math.min(w, h) * s.size) / 100;
  ctx.font = '600 ' + font + 'px sans-serif';
  const measure = ctx.measureText(text).width;
  const width = Math.abs(measure * Math.cos(angle)) + Math.abs(font * Math.sin(angle));
  const height = Math.abs(measure * Math.sin(angle)) + Math.abs(font * Math.cos(angle));
  const scale = Math.min(1, (w * 0.88) / width, (h * 0.88) / height);
  font *= scale;
  ctx.font = '600 ' + font + 'px sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.3)';
  ctx.shadowBlur = 1;
  const corner = s.style === '右下角';
  ctx.translate(
    corner ? w * 0.96 - (width * scale) / 2 : w / 2,
    corner ? h * 0.96 - (height * scale) / 2 : h / 2,
  );
  ctx.rotate(angle);
  if (!tiled) {
    ctx.fillText(text, 0, 0);
    return;
  }
  const r = Math.hypot(w, h) / 2;
  const dx = Math.max(measure * scale + font * 2 * s.spacing / 100, r / 24),
    dy = Math.max(font * (1 + 2.7 * s.spacing / 100), r / 24);
  for (let i = -Math.ceil(r / dy); i <= Math.ceil(r / dy); i++)
    for (let j = -Math.ceil(r / dx); j <= Math.ceil(r / dx); j++)
      ctx.fillText(text, (j + (i % 2) / 2) * dx, i * dy);
}

export function render(mode: Mode, sources: Source[], index: number, s: Settings, preview = false) {
  const { w, h, boxes, extraX, extraY } = layout(mode, sources, index, s);
  const scale = preview && mode !== 'id-photo' ? Math.min(1, 1200 / Math.max(w, h)) : 1;
  const canvas = makeCanvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
  const ctx = canvas.getContext('2d')!;
  ctx.scale(canvas.width / w, canvas.height / h);
  ctx.imageSmoothingQuality = 'high';
  const src = sources[index].image;
  if (preview && s.format === 'jpg' && !(mode === 'id-photo' && s.bg)) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
  }
  if (mode === 'image-to-pdf' || mode === 'image-stitch') {
    ctx.fillStyle = mode === 'image-to-pdf' ? '#fff' : s.color;
    ctx.fillRect(0, 0, w, h);
    boxes.forEach((b, i) =>
      ctx.drawImage(mode === 'image-stitch' ? sources[i].image : src, b.x, b.y, b.w, b.h),
    );
  } else if (mode === 'id-photo' || mode === 'image-crop') {
    ctx.drawImage(src, (-extraX * s.x) / 100, (-extraY * s.y) / 100, w + extraX, h + extraY);
    if (mode === 'id-photo' && s.bg) replaceBackdrop(ctx, s.bg, s.tolerance);
  } else {
    ctx.drawImage(src, 0, 0, w, h);
    if (mode === 'image-watermark') watermark(ctx, w, h, s);
    if (mode === 'image-split' && preview) {
      ctx.lineWidth = 2 / scale;
      ctx.strokeStyle = '#fff';
      ctx.shadowColor = '#111';
      ctx.shadowBlur = 3;
      boxes.forEach((b) => ctx.strokeRect(b.x, b.y, b.w, b.h));
    }
  }
  return canvas;
}

export function sheetLayout(w: number, h: number) {
  const cols = Math.floor(1776 / (w + 20)),
    rows = Math.floor(1176 / (h + 20));
  return { cols, rows, count: cols * rows };
}

export function printSheet(photo: HTMLCanvasElement) {
  const { width: w, height: h } = photo;
  const { cols, rows, count } = sheetLayout(w, h);
  if (!count || count > 100) throw new LocalizedError('该尺寸不适合 6 寸排版。');
  const out = makeCanvas(1800, 1200);
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 1800, 1200);
  ctx.strokeStyle = '#b6bcc5';
  for (let i = 0; i < count; i++) {
    const x = Math.floor((1820 - cols * (w + 20)) / 2) + (i % cols) * (w + 20);
    const y = Math.floor((1220 - rows * (h + 20)) / 2) + Math.floor(i / cols) * (h + 20);
    ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
    ctx.drawImage(photo, x, y);
  }
  return out;
}

// Set physical density on JPEGs. Canvas encoders may omit the JFIF segment.
async function density300(blob: Blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes[2] === 255 && bytes[3] === 224 && String.fromCharCode(...bytes.slice(6, 11)) === 'JFIF\0') {
    bytes.set([1, 1, 44, 1, 44], 13);
    return new Blob([bytes], { type: blob.type });
  }
  const jfif = new Uint8Array([255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 1, 1, 1, 44, 1, 44, 0, 0]);
  return new Blob([bytes.slice(0, 2), jfif, bytes.slice(2)], { type: blob.type });
}

export async function encode(canvas: HTMLCanvasElement, format: string, kb = 0, photo = false) {
  if (format === 'jpg') {
    const ctx = canvas.getContext('2d')!;
    ctx.save();
    ctx.resetTransform();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }
  const blob = await encodeImage(
    canvas,
    format === 'jpg' ? 'image/jpeg' : 'image/png',
    0.95,
    kb * 1000,
    new AbortController().signal,
  );
  const result = photo && format === 'jpg' ? await density300(blob) : blob;
  if (kb && result.size > kb * 1000) throw new LocalizedError('保持像素尺寸时无法达到这个上限，请提高 KB 上限。');
  return result;
}

export async function toPdf(sources: Source[], s: Settings, signal: AbortSignal) {
  const { PDFDocument } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  for (const [i, src] of sources.entries()) {
    signal.throwIfAborted();
    const {
      w,
      h,
      boxes: [box],
    } = layout('image-to-pdf', sources, i, s);
    const canvas = makeCanvas(src.w, src.h);
    canvas.getContext('2d')!.drawImage(src.image, 0, 0);
    const jpg = await encode(canvas, 'jpg');
    canvas.width = 0;
    const ref = await pdf.embedJpg(await jpg.arrayBuffer());
    const page = pdf.addPage([w, h]);
    page.drawImage(ref, { x: box.x, y: box.y, width: box.w, height: box.h });
  }
  return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
}
