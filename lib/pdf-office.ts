import { LocalizedError } from '@/lib/localized-error';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PDFDocument } from 'pdf-lib';
import pdfPackage from 'pdfjs-dist/package.json';
import { zipSync } from 'fflate';

export type PdfMode = 'pdf-a3-to-a4' | 'pdf-merge' | 'pdf-split' | 'pdf-sort' | 'pdf-delete' | 'pdf-to-image';
export type Source = { name: string; size: number; view: PDFDocumentProxy; doc: PDFDocument };
export type Page = { source: Source; number: number };
export type SplitMode = '逐页拆分' | '按范围拆分' | '提取为一份';
export const sequence = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
export function pagesOf(files: Source[]): Page[] {
  return files.flatMap((source) => sequence(source.view.numPages).map((number) => ({ source, number })));
}

export function parseRanges(text: string, count: number) {
  const normalized = text
    .normalize('NFKC')
    .trim()
    .replace(/[、，]/g, ',')
    .replace(/[–—]/g, '-');
  if (!normalized) return [];
  const used = new Set<number>();
  return normalized.split(',').map((value) => {
    const match = /^\s*(\d+)(?:\s*-\s*(\d+))?\s*$/.exec(value);
    if (!match) throw new LocalizedError('用逗号分隔页码或范围，例如 1, 3-5。');
    const first = Number(match[1]),
      last = Number(match[2] || first);
    if (first < 1 || last > count || first > last)
      throw new LocalizedError('请填写 1 到 ' + count + ' 之间的页码，范围起点不能大于终点。');
    return sequence(last - first + 1).map((n) => {
      const val = n + first - 1;
      if (used.has(val)) throw new LocalizedError('第 ' + val + ' 页重复，请检查页码范围。');
      used.add(val);
      return val;
    });
  });
}

export function reorder<T>(items: T[], from: number, to: number) {
  const next = items.slice();
  if (from < 0 || to < 0 || from >= items.length || to >= items.length) return items;
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

const root = '/pdfjs/' + pdfPackage.version + '/';
export async function openPdf(file: File, signal: AbortSignal): Promise<Source> {
  const path = root + 'pdf.js';
  const [pdfjs, { PDFDocument }]: [typeof import('pdfjs-dist'), typeof import('pdf-lib')] =
    await Promise.all([import(/* webpackIgnore: true */ path), import('pdf-lib')]);
  pdfjs.GlobalWorkerOptions.workerSrc = root + 'pdf.worker.js';
  const data = await file.arrayBuffer();
  signal.throwIfAborted();
  // The worker takes ownership of its input. Keep the original for vector page copying.
  const task = pdfjs.getDocument({
    data: data.slice(0),
    isEvalSupported: false,
    cMapUrl: root + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: root + 'standard_fonts/',
    wasmUrl: root + 'wasm/',
    iccUrl: root + 'iccs/',
    enableXfa: false,
    stopAtErrors: true,
  });
  const cancel = () => void task.destroy();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const view = await task.promise;
    if (view.numPages < 1 || view.numPages > 200) throw new LocalizedError('页数应在 1 到 200 页之间。');
    const doc = await PDFDocument.load(data, { updateMetadata: false });
    if (doc.getPageCount() !== view.numPages) throw new LocalizedError('页数解析不一致，请重新另存 PDF 后尝试。');
    signal.throwIfAborted();
    return { name: file.name, size: file.size, view, doc };
  } catch (e) {
    if (!signal.aborted) await task.destroy().catch(() => {});
    if (e instanceof Error && /Password|Encrypted/.test(e.name + e.message))
      throw new LocalizedError('不支持加密 PDF，请选择未加密的文件。');
    if (e instanceof LocalizedError) throw e;
    throw new LocalizedError('无法读取 PDF，请检查文件格式和完整性。');
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

export async function demoPdf(second = false) {
  const { PDFDocument, rgb, StandardFonts } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const n of sequence(second ? 2 : 4)) {
    const page = doc.addPage([420, 560]);
    const i = (second ? 4 : 0) + n;
    const shade = [rgb(0.28, 0.32, 0.8), rgb(0.05, 0.5, 0.52), rgb(0.82, 0.35, 0.2)][(i - 1) % 3];
    page.drawRectangle({ x: 0, y: 265, width: 420, height: 295, color: shade });
    page.drawText('BAYABA   /   ' + (second ? 'B' : 'A'), {
      x: 32,
      y: 510,
      size: 17,
      font,
      color: rgb(1, 1, 1),
    });
    page.drawText('0' + i, { x: 26, y: 296, size: 136, font, color: rgb(1, 1, 1) });
    page.drawText(['Overview', 'Planning', 'Research', 'Summary', 'Appendix', 'Notes'][i - 1], {
      x: 32,
      y: 203,
      size: 32,
      font,
      color: shade,
    });
    for (let j = 0; j < 5; j++)
      page.drawRectangle({
        x: 32,
        y: 156 - j * 23,
        width: j === 4 ? 214 : 340,
        height: 7,
        color: rgb(0.85, 0.88, 0.93),
      });
  }
  return new File([new Uint8Array(await doc.save())], second ? '示例 B.pdf' : '示例 A.pdf', {
    type: 'application/pdf',
  });
}

export async function paint(
  ref: Page,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  options: { max: number } | { scale: number },
) {
  const page = await ref.source.view.getPage(ref.number);
  signal.throwIfAborted();
  const base = page.getViewport({ scale: 1 });
  const scale = 'max' in options ? options.max / Math.max(base.width, base.height) : options.scale;
  const viewport = page.getViewport({ scale });
  const w = Math.ceil(viewport.width),
    h = Math.ceil(viewport.height);
  if (!(w > 0 && h > 0) || w * h > 16000000 || Math.max(w, h) > 16384)
    throw new LocalizedError('页面尺寸过大，请降低图片分辨率后重试。');
  canvas.width = w;
  canvas.height = h;
  const task = page.render({ canvas, viewport, background: '#fff' });
  const abort = () => task.cancel();
  signal.addEventListener('abort', abort, { once: true });
  try {
    await task.promise;
  } finally {
    signal.removeEventListener('abort', abort);
    page.cleanup();
  }
}

async function copyPages(pages: Page[], signal: AbortSignal) {
  const { PDFDocument } = await import('pdf-lib');
  const result = await PDFDocument.create();
  // Copy a source's pages together so fonts and other resources stay shared.
  for (let i = 0; i < pages.length; ) {
    signal.throwIfAborted();
    const src = pages[i].source;
    const indices: number[] = [];
    while (i < pages.length && pages[i].source === src) indices.push(pages[i++].number - 1);
    const copied = await result.copyPages(src.doc, indices);
    copied.forEach((page) => result.addPage(page));
  }
  return new Uint8Array(await result.save());
}

export async function exportPages({
  mode,
  groups,
  format,
  scale,
  signal,
  progress,
}: {
  mode: PdfMode;
  groups: Page[][];
  format: 'png' | 'jpg';
  scale: number;
  signal: AbortSignal;
  progress: (n: number) => void;
}) {
  const images = mode === 'pdf-to-image';
  const entries: Record<string, Uint8Array> = {};
  let size = 0;
  for (const [index, group] of groups.entries()) {
    signal.throwIfAborted();
    if (!group.length) throw new LocalizedError('请至少保留一页。');
    const tag = String(group[0].number).padStart(3, '0');
    const prefix = String(index + 1).padStart(3, '0');
    let bytes: Uint8Array;
    if (images) {
      const canvas = document.createElement('canvas');
      await paint(group[0], canvas, signal, { scale });
      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.94));
      canvas.width = 0;
      if (!blob || blob.type !== mime) throw new LocalizedError('无法导出图片，请降低分辨率。');
      bytes = new Uint8Array(await blob.arrayBuffer());
    } else bytes = await copyPages(group, signal);
    const name = images ? 'page-' + tag + '.' + format : mode + '-' + tag + '.pdf';
    size += bytes.byteLength;
    if (size > 120e6) throw new LocalizedError('结果超过 120 MB，请分批导出或降低图片分辨率。');
    signal.throwIfAborted();
    progress(index + 1);
    if (groups.length === 1)
      return {
        name,
        blob: new Blob([new Uint8Array(bytes)], {
          type: images ? 'image/' + (format === 'jpg' ? 'jpeg' : 'png') : 'application/pdf',
        }),
      };
    entries[prefix + '-' + name] = bytes;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return {
    name: mode + '.zip',
    blob: new Blob([new Uint8Array(zipSync(entries, { level: 0 }))], { type: 'application/zip' }),
  };
}
