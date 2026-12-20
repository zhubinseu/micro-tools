import { makeCanvas } from './image-studio';
import { paper } from './pdf-a4';
import { canvasToPngBlob } from './icon-extract';
import type { Source } from './pdf-office';

export type Point = { x: number; y: number };
export type Mark = {
  kind: 'text' | 'highlight' | 'pen' | 'image';
  points: Point[];
  size: number;
  color: string;
  text: string;
  image?: HTMLCanvasElement;
  angle: number;
};
export type Sheet = { number: number; turn: number; marks: Mark[]; width: number; height: number };

export function drawMark(ctx: CanvasRenderingContext2D, m: Mark) {
  const [start, end] = m.points;
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate((m.angle * Math.PI) / 180);
  ctx.fillStyle = ctx.strokeStyle = m.color;
  if (m.kind === 'text') {
    ctx.font = m.size + 'px sans-serif';
    ctx.textBaseline = 'top';
    m.text.split('\n').forEach((s, i) => ctx.fillText(s, 0, i * m.size * 1.25));
  } else if (m.kind === 'image' && m.image) {
    ctx.drawImage(m.image, 0, 0, m.size, (m.size * m.image.height) / m.image.width);
  } else if (m.kind === 'highlight' && end) {
    ctx.globalAlpha = 0.35;
    ctx.fillRect(0, 0, end.x - start.x, end.y - start.y);
  } else if (m.kind === 'pen') {
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.lineWidth = m.size;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (const p of m.points) ctx.lineTo(p.x - start.x, p.y - start.y);
    if (m.points.length === 1) ctx.lineTo(0.01, 0);
    ctx.stroke();
  }
  ctx.restore();
}
// Points are in preview pixels. Rotate prior edits together with the page.
export function rotate(sheet: Sheet): Sheet {
  const marks = sheet.marks.map((m) => ({
    ...m,
    angle: m.kind === 'text' || m.kind === 'image' ? (m.angle + 90) % 360 : 0,
    points: m.points.map((p) => ({ x: sheet.height - p.y, y: p.x })),
  }));
  return { ...sheet, turn: (sheet.turn + 90) % 360, width: sheet.height, height: sheet.width, marks };
}
export async function saveEdits(source: Source, sheets: Sheet[]) {
  const { PDFDocument, degrees } = await import('pdf-lib');
  // Always edit fresh bytes so repeated downloads never duplicate a layer.
  const doc = await PDFDocument.load(await source.view.getData(), { updateMetadata: false });
  const pages = doc.getPages();
  for (let i = pages.length - 1; i >= 0; i--)
    if (!sheets.some((s) => s.number === i + 1)) doc.removePage(i);
  for (const [index, s] of sheets.entries()) {
    const page = doc.getPage(index);
    const { left, right, bottom, top, rotation } = paper(page);
    const angle = (rotation + s.turn) % 360;
    if (s.turn) page.setRotation(degrees(angle));
    if (!s.marks.length) continue;
    const layer = makeCanvas(s.width, s.height);
    const ctx = layer.getContext('2d')!;
    for (const m of s.marks) drawMark(ctx, m);
    const png = await doc.embedPng(await (await canvasToPngBlob(layer)).arrayBuffer());
    layer.width = layer.height = 1;
    // Map the visible bottom left to PDF user space, including CropBox origin and /Rotate.
    const side = angle === 90 || angle === 270;
    page.drawImage(png, {
      x: angle === 90 || angle === 180 ? right : left,
      y: angle >= 180 ? top : bottom,
      width: side ? top - bottom : right - left,
      height: side ? right - left : top - bottom,
      rotate: degrees(angle),
    });
  }
  return new Blob([new Uint8Array(await doc.save({ updateFieldAppearances: false }))], {
    type: 'application/pdf',
  });
}
