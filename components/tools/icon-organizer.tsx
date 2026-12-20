'use client';
import { action } from '@/hooks/use-tool-action';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { unzipSync, zipSync } from 'fflate';
import { canvasToPngBlob, downloadBlob } from '@/lib/icon-extract';
import { track } from '@/lib/analytics';
import { LocalizedError } from '@/lib/localized-error';

type IconItem = { src: string; name: string; w: number; h: number };
const limits = '最多 100 张、合计 25 MB 和 2400 万像素。仅接受 PNG、JPG、WebP 或本站提取的图标 ZIP。';
async function read(files: File[], existing: IconItem[]) {
  if (files.length > 100 || files.reduce((s, f) => s + f.size, 0) > 25e6)
    throw new LocalizedError(limits);
  const result: IconItem[] = [];
  let pixels = existing.reduce((s, item) => s + item.w * item.h, 0);
  let bytes = existing.reduce((s, item) => s + item.src.length * 0.75, 0);
  for (const f of files) {
    let batch = [f];
    if (/\.zip$/i.test(f.name)) {
      let count = 0;
      const entries = unzipSync(new Uint8Array(await f.arrayBuffer()), {
        filter(entry) {
          if (
            entry.compression !== 0 ||
            entry.size !== entry.originalSize ||
            !entry.name.endsWith('.png') ||
            ++count > 100
          )
            throw new LocalizedError(limits);
          return true;
        },
      });
      batch = Object.entries(entries).map(
        ([name, data]) => new File([new Uint8Array(data)], name, { type: 'image/png' }),
      );
      if (!batch.length) throw new LocalizedError(limits);
    }
    for (const file of batch) {
      bytes += file.size;
      if (
        existing.length + result.length >= 100 ||
        bytes > 25e6 ||
        !/^image\/(png|jpeg|webp)$/.test(file.type)
      )
        throw new LocalizedError(limits);
      const src = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      const img = new Image();
      img.src = src;
      await img.decode();
      pixels += img.naturalWidth * img.naturalHeight;
      if (pixels > 24e6 || !img.naturalWidth || !img.naturalHeight) throw new LocalizedError(limits);
      result.push({ src, name: file.name, w: img.naturalWidth, h: img.naturalHeight });
    }
  }
  return [...existing, ...result];
}
export default function IconOrganizer() {
  const [items, set] = useState<IconItem[]>([]);
  const [size, resize] = useState(256);
  const [gap, pad] = useState(10);
  const [prefix, rename] = useState('icon');
  const [busy, setBusy] = useState(false);
  const [message, report] = useState('');
  const safe = prefix.trim().replace(/[^\p{L}\p{N}_-]+/gu, '-') || 'icon';
  const filename = (i: number) => safe + '-' + String(i + 1).padStart(3, '0') + '.png';
  function move(i: number, to: number) {
    const next = items.slice();
    next.splice(to, 0, ...next.splice(i, 1));
    set(next);
  }
  async function add(files: File[]) {
    if (!files.length || busy) return;
    setBusy(true);
    report('');
    try {
      set(await read(files, items));
    } catch (e) {
      report(e instanceof LocalizedError ? e.message : '导入失败，请检查图片或图标包。');
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    action('icon-organizer', 'started');
    report('');
    setBusy(true);
    try {
      const entries: Record<string, Uint8Array> = Object.create(null);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      for (const [i, item] of items.entries()) {
        const img = new Image();
        img.src = item.src;
        await img.decode();
        const scale = (size * (1 - (2 * gap) / 100)) / Math.max(item.w, item.h);
        const w = item.w * scale,
          h = item.h * scale;
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        entries[filename(i)] = new Uint8Array(await (await canvasToPngBlob(canvas)).arrayBuffer());
      }
      downloadBlob(
        new Blob([new Uint8Array(zipSync(entries, { level: 0 }))], { type: 'application/zip' }),
        safe + '.zip',
      );
      action('icon-organizer', 'completed');
      track('tool_exported', { category: 'ai', label: 'icon-organizer' });
      report('已发起下载');
    } catch {
      action('icon-organizer', 'failed');
      report('打包失败，请减少文件数量或逐张下载。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-5">
      <label
        className="block cursor-pointer rounded-xl border border-dashed border-indigo-400 bg-indigo-50/50 p-6 text-center font-medium dark:bg-indigo-950/30"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void add(Array.from(e.dataTransfer.files));
        }}
      >
        选择或拖入图标和图标包
        <input
          className="sr-only"
          type="file"
          multiple
          accept="image/png,image/jpeg,image/webp,.zip"
          onChange={(e) => {
            void add(Array.from(e.target.files || []));
            e.target.value = '';
          }}
        />
        <span className="mt-2 block text-xs font-normal text-muted-foreground">{limits}</span>
      </label>
      <div className="flex flex-wrap items-end gap-4 text-sm">
        <label className="grid gap-2">
          输出尺寸
          <select
            className="h-10 rounded-lg border bg-background px-3"
            value={size}
            onChange={(e) => resize(+e.target.value)}
          >
            {[32, 64, 128, 256, 512].map((n) => (
              <option key={n} value={n}>
                {n} × {n} px
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-2">
          文件名前缀
          <input
            className="h-10 w-40 rounded-lg border bg-background px-3"
            value={prefix}
            maxLength={40}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        <label className="grid gap-2">
          单边留白 {gap}%
          <input
            className="h-10"
            type="range"
            min="0"
            max="35"
            value={gap}
            onChange={(e) => pad(+e.target.value)}
          />
        </label>
        <Button
          variant="outline"
          onClick={() =>
            set([...items].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })))
          }
        >
          按名称排序
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            set([]);
            report('');
          }}
        >
          清空
        </Button>
        <Button className="sm:ml-auto" disabled={!items.length || busy} onClick={save}>
          下载 ZIP
        </Button>
      </div>
      <p role="status" className="text-sm">
        {busy ? '处理中…' : message || '等比居中，保留透明区域。用箭头调整编号顺序。'}
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        {items.map((item, i) => (
          <div key={i} className="min-w-0 rounded-xl border p-2 text-center text-xs">
            <div className="aspect-square rounded-lg bg-slate-200" style={{ padding: gap + '%' }}>
              <img alt={item.name} src={item.src} className="h-full w-full object-contain" />
            </div>
            <p className="mt-2 truncate text-muted-foreground" title={item.name}>
              {item.name}
            </p>
            <p className="my-1 truncate font-medium" title={filename(i)}>
              {filename(i)}
            </p>
            <div className="flex justify-center">
              <Button
                size="icon"
                variant="ghost"
                aria-label={'前移图标 ' + (i + 1)}
                disabled={!i}
                onClick={() => move(i, i - 1)}
              >
                ←
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={'后移图标 ' + (i + 1)}
                disabled={i === items.length - 1}
                onClick={() => move(i, i + 1)}
              >
                →
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={'移除图标 ' + (i + 1)}
                onClick={() => set(items.filter((_, j) => j !== i))}
              >
                ×
              </Button>
            </div>
          </div>
        ))}
      </div>
    </fieldset>
  );
}
