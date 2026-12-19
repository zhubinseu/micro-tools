import { downloadBlob } from './icon-extract';
import { downloadImages } from './image-output';
import {
  encode,
  layout,
  makeCanvas,
  printSheet,
  render,
  toPdf,
  type Mode,
  type Settings,
  type Source,
} from './image-studio';

let transfer: { mode: Mode; file: File } | null = null;
let timer: ReturnType<typeof setTimeout>;
export function takeImage(mode: Mode) {
  if (transfer?.mode !== mode) return;
  const file = transfer.file;
  transfer = null;
  clearTimeout(timer);
  return file;
}

export type Action = 'save' | 'sheet' | 'image-watermark' | 'image-to-pdf';

export async function exportStudio(
  mode: Mode,
  items: Source[],
  index: number,
  s: Settings,
  action: Action,
  signal: AbortSignal,
) {
  const fmt = s.format;
  if (mode === 'image-to-pdf') {
    const pdf = await toPdf(items, s, signal);
    signal.throwIfAborted();
    downloadBlob(pdf, 'bayaba.pdf');
    return pdf.size;
  }
  if (mode === 'image-split' || (mode === 'image-watermark' && items.length > 1)) {
    const files = [];
    if (mode === 'image-split') {
      const boxes = layout(mode, items, index, s).boxes;
      const prefix = s.prefix.trim().replace(/[^a-zA-Z0-9_\-\u4e00-\u9fff]/g, '_') || 'tile';
      for (const [i, b] of boxes.entries()) {
        signal.throwIfAborted();
        const tile = makeCanvas(b.w, b.h);
        tile.getContext('2d')!.drawImage(items[0].image, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
        const name =
          prefix + '-r' + (Math.floor(i / s.cols) + 1) + '-c' + ((i % s.cols) + 1) + '.' + fmt;
        files.push({ name, blob: await encode(tile, fmt) });
        tile.width = 0;
      }
    } else {
      for (const [i, item] of items.entries()) {
        signal.throwIfAborted();
        const canvas = render(mode, items, i, s);
        files.push({
          name: item.name.replace(/\.[^.]*$/, '') + '-marked.' + fmt,
          blob: await encode(canvas, fmt),
        });
        canvas.width = 0;
      }
    }
    signal.throwIfAborted();
    await downloadImages(files, mode + '.zip');
    return 0;
  }
  const photo = mode === 'id-photo';
  const output = render(mode, items, index, s);
  const sheet = action === 'sheet';
  const blob = sheet
    ? await encode(printSheet(output), 'jpg', 0, true)
    : await encode(output, fmt, photo && fmt === 'jpg' ? Number(s.kb) : 0, photo);
  signal.throwIfAborted();
  const name = sheet ? 'id-photo-6in.jpg' : mode + '-' + output.width + 'x' + output.height + '.' + fmt;
  if (action === 'save' || sheet) downloadBlob(blob, name);
  else {
    transfer = { mode: action, file: new File([blob], name, { type: blob.type }) };
    clearTimeout(timer);
    timer = setTimeout(() => {
      transfer = null;
    }, 30000);
  }
  return blob.size;
}
