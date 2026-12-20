'use client';
import { useRef, type PointerEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Upload } from 'lucide-react';
import { track } from '@/lib/analytics';

export const row = 'flex flex-wrap items-center gap-2 text-sm';
export const panel = 'min-w-0 space-y-3 rounded-xl border bg-card p-4 text-sm';
export const note = 'text-sm leading-6 text-muted-foreground';
export const frame = 'grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_280px]';
export function record(id: string, stage: string, sample: boolean) {
  track('tool_' + stage, {
    label: id,
    category: id === 'pdf-editor' ? 'office' : 'media',
    result_type: sample ? 'sample' : id === 'pdf-editor' ? 'pdf' : 'png',
  });
}
export function Choose({
  pdf = false,
  open,
  sample,
  busy,
}: {
  pdf?: boolean;
  open: (f: File) => void;
  sample?: () => void;
  busy: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={row}>
      <input
        type="file"
        hidden
        accept={pdf ? 'application/pdf,.pdf' : 'image/png,image/jpeg,image/webp'}
        ref={input}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) open(f);
        }}
      />
      <Button disabled={busy} onClick={() => input.current?.click()}>
        <Upload size={16} className="mr-2" />
        {pdf ? '选择 PDF' : '选择图片'}
      </Button>
      {sample && (
        <Button variant="outline" data-sample="" disabled={busy} onClick={sample}>
          试用示例
        </Button>
      )}
    </div>
  );
}
export type Point = { x: number; y: number };
export function point(e: PointerEvent<HTMLCanvasElement>) {
  const c = e.currentTarget,
    r = c.getBoundingClientRect();
  const ratio = (n: number) => Math.min(1, Math.max(0, n));
  return {
    x: ratio((e.clientX - r.left) / r.width) * c.width,
    y: ratio((e.clientY - r.top) / r.height) * c.height,
  };
}
export function line(ctx: CanvasRenderingContext2D, points: Point[], size: number) {
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = size;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const p of points) ctx.lineTo(p.x, p.y);
  if (points.length === 1) ctx.lineTo(points[0].x + 0.01, points[0].y);
  ctx.stroke();
}
