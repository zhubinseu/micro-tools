import { LocalizedError } from '@/lib/localized-error';
import { zipSync } from 'fflate';
import { downloadBlob } from './icon-extract';
import { track } from './analytics';

export function mediaEvent(id: 'image-compressor' | 'icon-extractor' | import('./image-studio').Mode,
  event: 'started' | 'completed' | 'failed' | 'exported', result: string) {
  track('tool_' + event, { label: id, category: 'media', result_type: result });
}

// PNG/JPEG/WebP are already compressed. Store them in one ZIP without recompression.
export async function downloadImages(files: { name: string; blob: Blob }[], archive: string) {
  const entries: Record<string, Uint8Array> = Object.create(null);
  for (const [i, file] of files.entries()) {
    const safe = file.name.replace(/[\\/:*?"<>|]/g, '_');
    entries[String(i + 1).padStart(2, '0') + '-' + safe] = new Uint8Array(await file.blob.arrayBuffer());
  }
  const data = zipSync(entries, { level: 0 });
  downloadBlob(new Blob([new Uint8Array(data)], { type: 'application/zip' }), archive);
}

// Return the best measured result, including a visibly oversized fallback
// if the target cannot be met without changing dimensions.
export async function encodeImage(
  canvas: HTMLCanvasElement, type: string, quality: number, limit: number, signal: AbortSignal,
) {
  async function encode(q: number) {
    signal.throwIfAborted();
    const blob = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, type, type === 'image/png' ? undefined : q));
    signal.throwIfAborted();
    if (!blob || blob.type !== type) throw new LocalizedError('浏览器无法导出所选格式');
    return blob;
  }

  if (!limit || type === 'image/png') return encode(quality);
  let low = 0.12;
  let high = 1;
  const best = await encode(high);
  if (best.size <= limit) return best;
  let candidate = await encode(low);
  if (candidate.size > limit) return candidate;
  for (let i = 0; i < 7; i++) {
    const q = (low + high) / 2;
    const output = await encode(q);
    if (output.size <= limit) {
      low = q;
      candidate = output;
    } else {
      high = q;
    }
  }
  return candidate;
}
