import { makeCanvas, type Source } from './image-studio';
export function demoImage(): Source {
  const image = makeCanvas(720, 540);
  const ctx = image.getContext('2d')!;
  ctx.fillStyle = '#eef3fc';
  ctx.fillRect(0, 0, 720, 540);
  ctx.fillStyle = '#2149b6';
  ctx.beginPath();
  ctx.arc(360, 270, 166, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 200px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('B', 360, 338);
  return { image, w: 720, h: 540, name: 'sample.png' };
}
export async function predict(src: Source, signal: AbortSignal) {
  const c = makeCanvas(320, 320),
    ctx = c.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 320, 320);
  ctx.drawImage(src.image, 0, 0, 320, 320);
  const pixels = ctx.getImageData(0, 0, 320, 320);
  const worker = new Worker('/cutout-worker.js');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stop: () => void = () => {};
  try {
    await new Promise<void>((resolve, reject) => {
      stop = () => reject(Error());
      signal.addEventListener('abort', stop, { once: true });
      timer = setTimeout(stop, 60000);
      worker.onerror = stop;
      worker.onmessage = (e) => {
        if (!e.data) return stop();
        for (let p = 0; p < 320 * 320; p++) pixels.data[p * 4 + 3] = e.data[p];
        ctx.putImageData(pixels, 0, 0);
        resolve();
      };
      worker.postMessage(pixels.data);
    });
    return c;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    worker.terminate();
  }
}

// Flood from the selected background pixel, preserving isolated regions of the same colour.
export function colorMask(src: Source, x: number, y: number, tolerance: number) {
  const { w, h } = src,
    c = makeCanvas(w, h),
    ctx = c.getContext('2d')!;
  ctx.drawImage(src.image, 0, 0);
  const img = ctx.getImageData(0, 0, w, h),
    d = img.data;
  const seed = Math.min(h - 1, Math.floor(y)) * w + Math.min(w - 1, Math.floor(x));
  const [r, g, b, a] = d.slice(seed * 4, seed * 4 + 4);
  const queue = new Uint32Array(w * h);
  let tail = 0;
  for (let i = 3; i < d.length; i += 4) d[i] = 255;
  function visit(p: number) {
    const i = p * 4;
    if (d[i + 3] !== 255) return;
    const diff = Math.sqrt((d[i] - r) ** 2 + (d[i + 1] - g) ** 2 + (d[i + 2] - b) ** 2);
    if (diff >= tolerance) return;
    d[i + 3] = Math.min(254, Math.max(0, 255 * (1 - (tolerance - diff) / Math.min(18, tolerance))));
    queue[tail++] = p;
  }
  if (a) visit(seed);
  for (let i = 0; i < tail; i++) {
    const p = queue[i];
    if (p % w) visit(p - 1);
    if (p % w !== w - 1) visit(p + 1);
    if (p >= w) visit(p - w);
    if (p < w * (h - 1)) visit(p + w);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
