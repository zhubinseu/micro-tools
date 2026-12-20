'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { loadSource, makeCanvas, type Source } from '@/lib/image-studio';
import { colorMask, predict, demoImage } from '@/lib/cutout';
import { canvasToPngBlob, downloadBlob } from '@/lib/icon-extract';
import { LocalizedError } from '@/lib/localized-error';
import { row, panel, note, frame, Choose, record, line, point, type Point } from './edit-controls';
const id = 'background-remover';
type Stroke = { points: Point[]; restore: boolean; size: number };
const checker = {
  backgroundColor: '#fff',
  backgroundImage: 'repeating-conic-gradient(#e3e8ef 0 25%, transparent 0 50%)',
  backgroundSize: '24px 24px',
};
export default function Cutout() {
  const [src, setSrc] = useState<Source>();
  const [mask, setMask] = useState<HTMLCanvasElement>();
  const [mode, change] = useState('ai');
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const [sample, demo] = useState(false);
  const [tool, choose] = useState('erase');
  const [size, resize] = useState(5);
  const [tolerance, adjust] = useState(48);
  const [seed, pick] = useState({ x: 0, y: 0 });
  const [bg, fill] = useState('');
  const [original, compare] = useState(false);
  const [strokes, set] = useState<Stroke[]>([]);
  const current = useRef<Stroke>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const task = useRef<AbortController>();
  useEffect(() => () => task.current?.abort(), []);
  async function process(file?: File, isDemo = false, next = mode) {
    task.current?.abort();
    const controller = new AbortController();
    task.current = controller;
    const test = isDemo || (!file && sample);
    wait(true);
    warn('');
    record(id, 'started', test);
    let image = src;
    try {
      image = file ? await loadSource(file) : isDemo ? demoImage() : src;
      if (!image || controller.signal.aborted) return;
      const start = file || isDemo ? { x: 0, y: 0 } : seed;
      setSrc(image);
      demo(test);
      setMask(undefined);
      set([]);
      pick(start);
      compare(false);
      choose(next === 'color' ? 'pick' : 'erase');
      const m =
        next === 'ai'
          ? await predict(image, controller.signal)
          : colorMask(image, start.x, start.y, tolerance);
      if (controller.signal.aborted) return;
      setMask(m);
      record(id, 'completed', test);
    } catch (e) {
      if (controller.signal.aborted) return;
      record(id, 'failed', test);
      if (e instanceof LocalizedError) warn(e.message);
      else if (image) {
        change('color');
        choose('pick');
        setMask(colorMask(image, 0, 0, tolerance));
        warn('智能识别失败，已切换到取色模式。请点击背景。');
      }
    } finally {
      if (!controller.signal.aborted) wait(false);
    }
  }
  const draw = useCallback(
    function (ctx: CanvasRenderingContext2D, s: Stroke) {
      ctx.save();
      ctx.globalCompositeOperation = s.restore ? 'source-over' : 'destination-out';
      ctx.strokeStyle = s.restore ? ctx.createPattern(src!.image, 'no-repeat')! : '#000';
      line(ctx, s.points, s.size);
      ctx.restore();
    },
    [src],
  );
  useEffect(() => {
    if (!src || !canvas.current) return;
    const ctx = canvas.current.getContext('2d')!;
    ctx.clearRect(0, 0, src.w, src.h);
    ctx.drawImage(src.image, 0, 0);
    if (!original && mask) {
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(mask, 0, 0, src.w, src.h);
      ctx.globalCompositeOperation = 'source-over';
      for (const s of strokes) draw(ctx, s);
    }
  }, [src, mask, strokes, original, draw]);
  async function save() {
    if (!src || !canvas.current) return;
    wait(true);
    try {
      const output = makeCanvas(src.w, src.h),
        ctx = output.getContext('2d')!;
      if (bg) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, src.w, src.h);
      }
      ctx.drawImage(canvas.current, 0, 0);
      downloadBlob(await canvasToPngBlob(output), 'cutout.png');
      record(id, 'exported', sample);
    } catch {
      warn('导出失败，请缩小图片后重试。');
    } finally {
      wait(false);
    }
  }
  return (
    <div className="space-y-4">
      <Choose busy={busy} open={(f) => process(f)} sample={() => process(undefined, true)} />
      <p className={note}>
        支持 JPG、PNG 和 WebP，最大 25 MB、1600 万像素。智能抠图首次加载约 15 MB，图片留在本机。
      </p>
      {busy && <p role="status">正在本地处理…</p>}
      {error && <p role="alert">{error}</p>}
      <div className={frame}>
        <div className="grid min-h-64 min-w-0 place-items-center rounded-xl border bg-muted/40 p-3">
          {src ? (
            <canvas
              ref={canvas}
              width={src.w}
              height={src.h}
              className="max-h-[68vh] max-w-full touch-none cursor-crosshair shadow-sm"
              aria-label="抠图预览"
              style={bg && !original ? { backgroundColor: bg } : checker}
              onPointerDown={(e) => {
                if (!e.isPrimary || busy || original || !mask) return;
                const p = point(e);
                if (tool === 'pick') {
                  pick(p);
                  setMask(colorMask(src, p.x, p.y, tolerance));
                  return;
                }
                e.currentTarget.setPointerCapture(e.pointerId);
                current.current = {
                  points: [p],
                  size: (Math.min(src.w, src.h) * size) / 100,
                  restore: tool === 'restore',
                };
                draw(e.currentTarget.getContext('2d')!, current.current);
              }}
              onPointerMove={(e) => {
                const s = current.current;
                if (!s || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                s.points.push(point(e));
                draw(e.currentTarget.getContext('2d')!, { ...s, points: s.points.slice(-2) });
              }}
              onLostPointerCapture={() => {
                const s = current.current;
                current.current = undefined;
                if (s) set((prev) => [...prev, s]);
              }}
            />
          ) : (
            <p className={note}>上传照片或商品图，也可以先试用示例。</p>
          )}
        </div>
        <fieldset disabled={busy} className={panel}>
          <div className={row}>
            {['ai', 'color'].map((m, i) => (
              <Button
                size="sm"
                key={m}
                aria-pressed={mode === m}
                variant={mode === m ? 'default' : 'outline'}
                onClick={() => {
                  if (mode === m) return;
                  change(m);
                  if (src) process(undefined, false, m);
                }}
              >
                {['智能抠图', '背景取色'][i]}
              </Button>
            ))}
          </div>
          <p className={note}>
            {mode === 'ai'
              ? '适合人像和商品。切换模式会重置画笔修改。'
              : '点击背景去除相连的同色区域。切换模式会重置画笔修改。'}
          </p>
          {mode === 'color' && (
            <label className="block">
              颜色容差 {tolerance}
              <input
                className="w-full"
                type="range"
                min="1"
                max="200"
                value={tolerance}
                onChange={(e) => {
                  const n = +e.target.value;
                  adjust(n);
                  if (src) setMask(colorMask(src, seed.x, seed.y, n));
                }}
              />
            </label>
          )}
          <div className={row}>
            {['pick', 'erase', 'restore'].map((m, i) =>
              m === 'pick' && mode === 'ai' ? null : (
                <Button
                  size="sm"
                  key={m}
                  variant={tool === m ? 'default' : 'outline'}
                  onClick={() => {
                    choose(m);
                    compare(false);
                  }}
                >
                  {['取色', '擦除', '恢复画笔'][i]}
                </Button>
              ),
            )}
          </div>
          <label className="block">
            画笔大小 {size}%
            <input
              className="w-full"
              type="range"
              min="1"
              max="30"
              value={size}
              onChange={(e) => resize(+e.target.value)}
            />
          </label>
          <div className={row}>
            <Button
              size="sm"
              variant="outline"
              disabled={!strokes.length}
              onClick={() => set(strokes.slice(0, -1))}
            >
              撤销
            </Button>
            <label>
              <input type="checkbox" checked={original} onChange={(e) => compare(e.target.checked)} />{' '}
              查看原图
            </label>
          </div>
          <div className={row}>
            <Button size="sm" variant={!bg ? 'default' : 'outline'} onClick={() => fill('')}>
              透明背景
            </Button>
            <label className={row}>
              换底色
              <input
                type="color"
                value={bg || '#ffffff'}
                onClick={() => {
                  if (!bg) fill('#ffffff');
                }}
                onChange={(e) => fill(e.target.value)}
              />
            </label>
          </div>
          <Button disabled={!mask || original} onClick={save}>
            下载 PNG
          </Button>
          {src && (
            <p className={note}>
              {src.w} × {src.h} px
            </p>
          )}
        </fieldset>
      </div>
    </div>
  );
}
