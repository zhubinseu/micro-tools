import type { PDFPage } from 'pdf-lib';
import { LocalizedError } from './localized-error';

const mm = 72 / 25.4;
const short = 210 * mm;
const long = 297 * mm;

// Work in the visible page box, before applying the viewer's rotation.
export function paper(page: PDFPage) {
  const media = page.getMediaBox();
  const crop = page.getCropBox();
  const left = Math.max(media.x, crop.x);
  const bottom = Math.max(media.y, crop.y);
  const right = Math.min(media.x + media.width, crop.x + crop.width);
  const top = Math.min(media.y + media.height, crop.y + crop.height);
  const unitKey = page.node.keys().find((key) => key.toString() === '/UserUnit');
  const unit = unitKey ? Number(page.node.lookup(unitKey)?.toString()) : 1;
  const width = ((right - left) * unit) / mm;
  const height = ((top - bottom) * unit) / mm;
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  const sideways = rotation === 90 || rotation === 270;
  const a3 =
    Math.abs(Math.min(width, height) - 297) <= 2 && Math.abs(Math.max(width, height) - 420) <= 2;
  return {
    left,
    bottom,
    right,
    top,
    rotation,
    a3,
    width: Math.round(sideways ? height : width),
    height: Math.round(sideways ? width : height),
  };
}

function regions(info: ReturnType<typeof paper>, divide: boolean) {
  const { left, bottom, right, top, rotation } = info;
  const box = { left, bottom, right, top };
  if (!divide) return [box];
  // Read left to right or top to bottom as displayed, even for rotated scans.
  if (right - left > top - bottom) {
    const mid = (left + right) / 2;
    const pair = [
      { ...box, right: mid },
      { ...box, left: mid },
    ];
    return rotation >= 180 ? pair.reverse() : pair;
  }
  const mid = (bottom + top) / 2;
  const pair = [
    { ...box, bottom: mid },
    { ...box, top: mid },
  ];
  return rotation === 90 || rotation === 180 ? pair.reverse() : pair;
}

export async function convertA3(
  source: import('pdf-lib').PDFDocument,
  divide: boolean,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const { PDFDocument, degrees } = await import('pdf-lib');
  const result = await PDFDocument.create();
  const pages = source.getPages();
  const info = pages.map(paper);
  const unchanged = pages.flatMap((_, i) => (info[i].a3 ? [] : [i]));
  if (unchanged.length === pages.length)
    throw new LocalizedError('未检测到 A3 页面，请检查原文件的纸张尺寸。');
  const copies = await result.copyPages(source, unchanged);
  let next = 0;
  // Batch embeds share fonts and image resources. Leave blank pages blank.
  const plan = pages.flatMap((page, i) =>
    info[i].a3
      ? regions(info[i], divide).map((box) => ({ page, box, rotation: info[i].rotation, index: i }))
      : [],
  );
  const printed = plan.filter((item) => item.page.node.Contents());
  const embedded = await result.embedPages(
    printed.map((item) => item.page),
    printed.map((item) => item.box),
  );
  let cursor = 0,
    drawing = 0;
  for (const [index, layout] of info.entries()) {
    signal.throwIfAborted();
    if (!layout.a3) result.addPage(copies[next++]);
    while (plan[cursor]?.index === index) {
      const { page, box, rotation } = plan[cursor++];
      const w = box.right - box.left,
        h = box.top - box.bottom;
      const [width, height] = w > h ? [long, short] : [short, long];
      const output = result.addPage([width, height]);
      output.setRotation(degrees(rotation));
      if (page.node.Contents()) {
        const scale = Math.min(width / w, height / h);
        output.drawPage(embedded[drawing++], {
          x: (width - w * scale) / 2,
          y: (height - h * scale) / 2,
          xScale: scale,
          yScale: scale,
        });
      }
    }
    progress(index + 1);
    if (index % 10 === 9) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const bytes = await result.save();
  signal.throwIfAborted();
  if (bytes.length > 120e6) throw new LocalizedError('输出文件超过 120 MB，请先拆分 PDF。');
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}

export async function demoA3() {
  const { PDFDocument, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const page = doc.addPage([2 * short, long]);
  for (let i = 0; i < 2; i++) {
    const x = i * short;
    page.drawRectangle({
      x,
      y: 0,
      width: short,
      height: long,
      color: i ? rgb(0.03, 0.45, 0.48) : rgb(0.28, 0.3, 0.77),
    });
    page.drawText('BAYABA   /   A3', { x: x + 46, y: long - 80, size: 24, color: rgb(1, 1, 1) });
    page.drawText('0' + (i + 1), { x: x + 42, y: long / 2, size: 142, color: rgb(1, 1, 1) });
    page.drawText(i ? 'Right' : 'Left', { x: x + 46, y: 90, size: 36, color: rgb(1, 1, 1) });
  }
  return new File([new Uint8Array(await doc.save())], 'Bayaba-A3.pdf', { type: 'application/pdf' });
}
