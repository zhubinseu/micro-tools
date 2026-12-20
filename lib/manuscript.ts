import { renderMarkdown } from './markdown';
import { LocalizedError } from './localized-error';
import { canvasToPngBlob } from './icon-extract';

export async function manuscript(text: string) {
  if (!text.trim()) throw new LocalizedError('请先输入 Markdown 内容。');
  if (text.length > 4000000) throw new LocalizedError('文稿超过限制，请拆分文稿或缩小图片。');
  const root = document.createElement('article');
  root.className = 'markdown-body export-sheet';
  root.innerHTML = renderMarkdown(text, true);
  if (root.querySelector('[data-missing-image]'))
    throw new LocalizedError('请移除未嵌入的图片链接，使用添加图片插入本地文件。');
  if (!root.textContent?.trim() && !root.querySelector('img'))
    throw new LocalizedError('请先输入 Markdown 内容。');
  if (root.innerText.length > 100000 || root.querySelectorAll('*').length > 12000)
    throw new LocalizedError('文稿超过限制，请拆分文稿或缩小图片。');
  let pixels = 0;
  for (const img of Array.from(root.querySelectorAll('img'))) {
    await img.decode();
    pixels += img.naturalHeight * img.naturalWidth;
    if (pixels > 16e6) throw new LocalizedError('文稿超过限制，请拆分文稿或缩小图片。');
  }
  return root;
}

// Font rasterization may extend a few pixels above a DOM line box.
// Prefer the nearest clear band in the rendered pixels before slicing.
function clearBand(canvas: HTMLCanvasElement, edge: number) {
  const height = 56;
  const { data } = canvas.getContext('2d')!.getImageData(0, edge - height, canvas.width, height);
  let gap = 0;
  for (let row = height - 1; row >= 0; row--) {
    let clear = true;
    for (let offset = row * canvas.width * 4; offset < (row + 1) * canvas.width * 4; offset += 4) {
      if (Math.min(data[offset], data[offset + 1], data[offset + 2]) < 210) {
        clear = false;
        break;
      }
    }
    gap = clear ? gap + 1 : 0;
    if (gap === 5) return edge - height + row + 2;
  }
  return edge;
}

// Find whitespace between lines, table rows and images for A4 page breaks.
function breaks(root: HTMLElement) {
  const top = root.getBoundingClientRect().top;
  const bounds: [number, number][] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    for (const r of Array.from(range.getClientRects())) bounds.push([r.top - top, r.bottom - top]);
  }
  root.querySelectorAll('img,tr').forEach((node) => {
    const r = node.getBoundingClientRect();
    if (r.height < 960) bounds.push([r.top - top, r.bottom - top]);
  });
  return bounds.sort((a, b) => b[0] - a[0]);
}

export async function renderPages(root: HTMLElement, pdf: boolean, width = 1200, theme = 'paper') {
  const scaleFactor = pdf ? 1.5 : width / 800;
  const background = pdf || theme === 'paper' ? '#ffffff' : theme === 'warm' ? '#fff8eb' : '#edf5ff';
  const accent = theme === 'warm' ? '#92400e' : '#1e40af';
  if (!pdf && theme !== 'paper') {
    root.querySelectorAll<HTMLElement>('h1,h2,h3').forEach((el) => {
      el.style.color = accent;
      el.style.borderColor = accent;
    });
  }
  const { default: html2canvas } = await import('html2canvas');
  root.style.cssText =
    'position:absolute;left:-10000px;top:0;width:800px;padding:48px;background:white;color:#172033;overflow-wrap:anywhere;font:16px/1.75 system-ui,sans-serif';
  root.style.backgroundColor = background;
  if (!pdf && theme === 'warm') root.style.fontFamily = 'Georgia, serif';
  document.body.append(root);
  let canvas: HTMLCanvasElement;
  let lines: [number, number][] = [];
  try {
    await document.fonts.ready;
    if (root.scrollHeight > (pdf ? 10000 : 80000) || root.scrollWidth > 801)
      throw new LocalizedError('版面过长或过宽，请拆分内容后再导出。');
    if (pdf) lines = breaks(root);
    const capture = (y: number, height: number) =>
      html2canvas(root, {
        y,
        height,
        scale: scaleFactor,
        backgroundColor: background,
        logging: false,
        // html2canvas measures the text baseline with an inline image.
        onclone(doc) {
          const style = doc.createElement('style');
          style.textContent = 'img { display: inline-block }';
          doc.head.appendChild(style);
        },
        windowWidth: 1100,
        ignoreElements: (el) => el.tagName === 'IFRAME' || (el.tagName === 'IMG' && !root.contains(el)),
      });
    const height = Math.ceil(root.getBoundingClientRect().height);
    // Use integer CSS pixel boundaries divisible by the scale denominator.
    const maxHeight = 10 * Math.floor(Math.min(15000, 16e6 / width) / scaleFactor / 10);
    if (!pdf && height > maxHeight) {
      const { zipSync } = await import('fflate');
      const entries: Record<string, Uint8Array> = {};
      let y = 0;
      const spans = breaks(root);
      while (y < height) {
        let end = Math.min(height, y + maxHeight);
        if (end < height) {
          for (const [top, bottom] of spans) {
            if (top <= y + maxHeight / 2) break;
            if (top < end && bottom > end) end = Math.floor(top / 10) * 10;
          }
        }
        const tile = await capture(y, end - y);
        const key = String(Object.keys(entries).length + 1).padStart(3, '0') + '.png';
        entries[key] = new Uint8Array(await (await canvasToPngBlob(tile)).arrayBuffer());
        tile.width = 0;
        y = end;
      }
      return new Blob([new Uint8Array(zipSync(entries, { level: 0 }))], { type: 'application/zip' });
    }
    canvas = await capture(0, height);
  } finally {
    root.remove();
  }
  if (!pdf) return canvasToPngBlob(canvas);
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const slice = document.createElement('canvas');
  slice.width = canvas.width;
  const scale = 595 / slice.width;
  for (let start = 0; start < canvas.height; ) {
    let end = Math.min(start + Math.floor(770 / scale), canvas.height);
    if (end < canvas.height) {
      for (const [y, bottom] of lines) {
        if (y * 1.5 <= start + 250) break;
        if (y * 1.5 < end && bottom * 1.5 > end) end = Math.floor(y * 1.5);
      }
      end = clearBand(canvas, end);
    }
    slice.height = end - start;
    slice.getContext('2d')!.drawImage(canvas, 0, -start);
    const img = await doc.embedPng(await (await canvasToPngBlob(slice)).arrayBuffer());
    doc
      .addPage([595, 842])
      .drawImage(img, { x: 0, y: 806 - slice.height * scale, width: 595, height: slice.height * scale });
    start = end;
  }
  return new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' });
}
