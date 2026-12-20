'use client';

import { english } from '@/lib/locale';
import { LocalizedError } from '@/lib/localized-error';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Download, ImagePlus, LockKeyhole, RotateCcw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  base,
  clamp,
  layout,
  loadSource,
  multi,
  render,
  sheetLayout,
  type Mode,
  type Settings,
  type Source,
} from '@/lib/image-studio';
import { examples } from '@/lib/studio-example';
import { exportStudio, takeImage, type Action } from '@/lib/studio-export';
import { mediaEvent } from '@/lib/image-output';
import StudioControls from './studio-controls';

function defaults(mode: Mode) {
  return mode === 'id-photo' ? { ...base, format: 'jpg' } : { ...base, width: 800, height: 800 };
}

function Editor({ mode }: { mode: Mode }) {
  const [items, itemsSet] = useState<Source[]>([]);
  const [demo, setDemo] = useState(false);
  const [index, select] = useState(0);
  const [s, settings] = useState(() => defaults(mode));
  const [guides, setGuides] = useState(false);
  const [busy, working] = useState(false);
  const [error, fail] = useState('');
  const [status, report] = useState('');
  const [drawingError, setDrawingError] = useState('');
  const [hover, setHover] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const dragged = useRef<number | null>(null);
  const preview = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number; dx: number; dy: number }>();
  const task = useRef<AbortController>();
  const router = useRouter();
  const photo = mode === 'id-photo',
    crop = mode === 'image-crop',
    pdf = mode === 'image-to-pdf';
  const canDrag = photo || crop;
  const current = items[index];
  const many = multi(mode);
  const zip = mode === 'image-split' || (mode === 'image-watermark' && items.length > 1);
  const resetMessage = () => {
    fail('');
    report('');
  };
  const set = (patch: Partial<Settings>) => {
    resetMessage();
    settings((prev) => ({
      ...prev,
      ...(patch.rows !== undefined ? { cutsY: [] } : {}),
      ...(patch.cols !== undefined ? { cutsX: [] } : {}),
      ...patch,
    }));
  };
  const showDemo = () => {
    resetMessage();
    itemsSet(examples(mode));
    select(0);
    setDemo(true);
    settings(defaults(mode));
  };

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (!mounted) return;
      const pending = takeImage(mode);
      if (pending) {
        const controller = new AbortController();
        task.current = controller;
        working(true);
        loadSource(pending)
          .then((src) => {
            if (!controller.signal.aborted) itemsSet([src]);
          })
          .catch(() => fail('未能读取上一步的图片，请手动导入。'))
          .finally(() => working(false));
      } else {
        if (!task.current) {
          itemsSet(examples(mode));
          setDemo(true);
        }
      }
    });
    return () => {
      mounted = false;
      task.current?.abort();
    };
  }, [mode]);

  let output: ReturnType<typeof layout> | undefined;
  let invalid = '';
  if (current) {
    try {
      output = layout(mode, items, index, s);
    } catch (e) {
      invalid = (e as Error).message;
    }
  }
  if (mode === 'image-watermark' && !s.text.trim()) invalid = '请输入水印文字。';
  if (mode === 'image-stitch' && items.length === 1) invalid = '请再添加至少一张图片。';
  const invalidLimit =
    photo &&
    s.format === 'jpg' &&
    s.kb !== '' &&
    (!Number.isInteger(+s.kb) || +s.kb < 1 || +s.kb > 10000);
  const count = sheetLayout(s.width, s.height).count;
  useEffect(() => {
    const area = preview.current;
    if (!area) return;
    setDrawingError('');
    if (!items[index] || invalid) return;
    const frame = requestAnimationFrame(() => {
      try {
        const canvas = render(mode, items, index, s, true);
        canvas.className = 'block max-h-[300px] sm:max-h-[420px] max-w-full object-contain shadow-md';
        canvas.setAttribute('aria-label', '处理结果预览');
        area.replaceChildren(canvas);
      } catch {
        area.replaceChildren();
        setDrawingError('无法生成预览，请尝试较小的图片。');
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [items, index, s, mode, invalid]);

  async function add(files: File[]) {
    if (!files.length || busy) return;
    resetMessage();
    const list = demo || !many ? [] : [...items];
    const first = list.length;
    if (files.length + list.length > (many ? 20 : 1)) {
      fail(many ? '一次最多处理 20 张图片。' : '此工具一次处理一张图片，请重新选择。');
      return;
    }
    const controller = new AbortController();
    task.current = controller;
    working(true);
    try {
      let pixels = list.reduce((a, b) => a + b.w * b.h, 0);
      for (const file of files) {
        const src = await loadSource(file);
        controller.signal.throwIfAborted();
        pixels += src.w * src.h;
        if (pixels > 48000000) throw new LocalizedError('本批图片总像素超过 4800 万，请分批处理。');
        list.push(src);
      }
      itemsSet(list);
      select(first);
      setDemo(false);
      set({ x: 50, y: 50, zoom: 100, cutsX: [], cutsY: [] });
    } catch (e) {
      if (!controller.signal.aborted) {
        fail((e as Error).message + ' 本次未导入，原预览保持不变。');
        mediaEvent(mode, 'failed', 'import');
      }
    } finally {
      working(false);
    }
  }

  async function run(action: Action) {
    if (busy || !output || invalid || drawingError) return;
    const controller = new AbortController();
    task.current = controller;
    resetMessage();
    working(true);
    const result = demo ? 'sample' : action;
    mediaEvent(mode, 'started', result);
    try {
      const size = await exportStudio(mode, items, index, s, action, controller.signal);
      controller.signal.throwIfAborted();
      mediaEvent(mode, 'completed', result);
      if (action === 'save' || action === 'sheet') {
        mediaEvent(mode, 'exported', result);
        report('已发起下载' + (size ? ' · ' + (size / 1000).toFixed(1) + ' KB' : ''));
      } else router.push('/tools/' + action + '/');
    } catch (e) {
      if (!controller.signal.aborted) {
        fail(e instanceof LocalizedError ? e.message : '导出失败，请减少图片数量或降低尺寸。');
        mediaEvent(mode, 'failed', 'export');
      }
    } finally {
      working(false);
    }
  }

  function move(i: number, direction: number) {
    const list = [...items],
      j = i + direction;
    list.splice(j, 0, ...list.splice(i, 1));
    select(list.indexOf(current));
    itemsSet(list);
    resetMessage();
  }
  function remove(i?: number) {
    const list = items.filter((_, j) => i !== undefined && j !== i);
    itemsSet(list);
    select(Math.max(0, list.indexOf(current)));
    resetMessage();
    if (!list.length) {
      setDemo(false);
      settings(defaults(mode));
      setGuides(false);
    }
  }
  const problem =
    error || invalid || drawingError || (invalidLimit ? '单张上限应为 1 到 10000 的整数。' : '');
  const btn = pdf ? '下载 PDF' : zip ? '打包下载 ZIP' : photo ? '下载证件照' : '下载图片';
  const disabled = !output || !!invalid || !!drawingError;
  return (
    <fieldset disabled={busy} aria-busy={busy} className="min-w-0 text-sm">
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_355px]">
        <div className="min-w-0 space-y-3">
          <input
            hidden
            ref={input}
            type="file"
            multiple={many}
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              void add(Array.from(e.target.files || []));
              e.target.value = '';
            }}
          />
          <div
            className={
              'overflow-hidden rounded-2xl border ' +
              (hover ? 'border-indigo-500 ring-2 ring-indigo-300' : '')
            }
            onDragOver={(e) => {
              e.preventDefault();
              setHover(true);
            }}
            onDragLeave={() => setHover(false)}
            onDrop={(e) => {
              e.preventDefault();
              setHover(false);
              void add(Array.from(e.dataTransfer.files));
            }}
          >
            <div className="flex flex-wrap items-center gap-2 border-b bg-card p-3">
              <Button
                className="gap-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
                onClick={() => input.current?.click()}
              >
                <ImagePlus size={17} />
                {demo || !current ? '选择图片' : many ? '添加图片' : '更换图片'}
              </Button>
              <span className="flex-1 text-xs leading-5 text-muted-foreground">
                也可拖放 JPG、PNG、WebP{many ? '，最多 20 张' : ''}
              </span>
              {current ? (
                <button
                  className="p-1 text-xs text-muted-foreground hover:underline"
                  onClick={() => remove()}
                >
                  清空
                </button>
              ) : (
                <button data-sample="" className="p-1 text-xs text-indigo-500" onClick={showDemo}>
                  试用示例
                </button>
              )}
            </div>
            <div
              className="relative grid grid-cols-1 min-h-56 place-items-center bg-slate-100 px-5 pt-10 pb-5 sm:pb-10 dark:bg-slate-900 sm:min-h-[412px]"
              style={{
                backgroundImage: 'radial-gradient(#8996ae42 1px,transparent 1px)',
                backgroundSize: '16px 16px',
              }}
            >
              {demo && (
                <span className="absolute left-3 top-3 rounded-lg bg-background/90 px-2 py-1 text-xs text-muted-foreground">
                  示例图
                </span>
              )}
              {!current ? (
                <button
                  className="px-4 py-12 text-muted-foreground"
                  onClick={() => input.current?.click()}
                >
                  点击选择图片或拖入此处
                </button>
              ) : invalid ? (
                <p className="text-muted-foreground">{invalid}</p>
              ) : (
                <div className="relative max-w-full">
                  <div
                    ref={preview}
                    className={canDrag ? 'touch-none cursor-move select-none' : ''}
                    onPointerDown={(e) => {
                      if (!canDrag || !output || busy) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      drag.current = {
                        x: s.x,
                        y: s.y,
                        px: e.clientX,
                        py: e.clientY,
                        dx: output.extraX > 0.01 ? (100 * output.w) / (rect.width * output.extraX) : 0,
                        dy: output.extraY > 0.01 ? (100 * output.h) / (rect.height * output.extraY) : 0,
                      };
                    }}
                    onPointerMove={(e) => {
                      const d = drag.current;
                      if (!d || busy) return;
                      set({
                        x: clamp(d.x - (e.clientX - d.px) * d.dx, 0, 100),
                        y: clamp(d.y - (e.clientY - d.py) * d.dy, 0, 100),
                      });
                    }}
                    onLostPointerCapture={() => (drag.current = undefined)}
                  />
                  {canDrag && guides && (
                    <div className="pointer-events-none absolute inset-0">
                      <div className="absolute inset-x-1/3 inset-y-0 border-x border-dashed border-white/90" />
                      <div className="absolute inset-x-0 inset-y-1/3 border-y border-dashed border-white/90" />
                      {photo && (
                        <div className="absolute inset-x-[18%] top-[8%] h-[57%] rounded-[50%] border border-dashed border-white" />
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs">
              <span className="font-medium tabular-nums">
                {output ? output.w + ' × ' + output.h + (pdf ? ' pt' : ' px') : '等待预览'}
                {pdf && current
                  ? ' · 第 ' + (index + 1) + ' / ' + items.length + (english ? '' : ' 页')
                  : ''}
                {output && mode === 'image-split' ? ' · ' + output.boxes.length + ' 张' : ''}
              </span>
              {canDrag && (
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={guides}
                    onChange={(e) => setGuides(e.target.checked)}
                  />
                  构图辅助线
                </label>
              )}
            </div>
          </div>
          {canDrag && (
            <p className="text-xs leading-5 text-muted-foreground">
              放大后拖动图片调整构图，辅助线不会导出。{photo ? '规格仅供参考，请以接收方要求为准。' : ''}
            </p>
          )}
          {many &&
            items.map((item, i) => (
              <div
                key={i}
                draggable={pdf && !busy}
                onDragStart={(e) => {
                  dragged.current = i;
                  e.dataTransfer.setData('text/plain', String(i + 1));
                }}
                onDragOver={(e) => {
                  if (pdf && dragged.current !== null) e.preventDefault();
                }}
                onDragEnd={() => {
                  dragged.current = null;
                }}
                onDrop={(e) => {
                  if (!pdf || dragged.current === null || busy) return;
                  e.preventDefault();
                  move(dragged.current, i - dragged.current);
                  dragged.current = null;
                }}
                className={
                  'flex items-center gap-1 rounded-lg border p-2 ' +
                  (index === i ? 'border-indigo-400 bg-indigo-50/50 dark:bg-indigo-950/40' : '')
                }
              >
                <button
                  className="min-w-0 flex-1 truncate px-1 text-left text-xs"
                  onClick={() => {
                    select(i);
                    resetMessage();
                  }}
                >
                  {i + 1}. {item.name} · {item.w} × {item.h}
                </button>
                <button
                  className="p-2 disabled:opacity-25"
                  aria-label={'上移第' + (i + 1) + (english ? '' : '张')}
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  className="p-2 disabled:opacity-25"
                  aria-label={'下移第' + (i + 1) + (english ? '' : '张')}
                  disabled={i === items.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown size={15} />
                </button>
                <button
                  className="p-2"
                  aria-label={'移除第' + (i + 1) + (english ? '' : '张')}
                  onClick={() => remove(i)}
                >
                  <X size={15} />
                </button>
              </div>
            ))}
        </div>
        <div className="min-w-0 space-y-4 rounded-2xl border bg-card p-4 font-medium shadow-sm sm:p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">{photo ? '证件照设置' : '处理设置'}</h2>
            <button
              className="flex items-center gap-1 text-xs text-muted-foreground"
              onClick={() => {
                settings(defaults(mode));
                resetMessage();
                setGuides(false);
              }}
            >
              <RotateCcw size={13} />
              重置
            </button>
          </div>
          <StudioControls
            mode={mode}
            s={s}
            set={set}
            sourceSize={current ? [current.w, current.h] : [0, 0]}
            axes={[(output?.extraX || 0) > 0.01, (output?.extraY || 0) > 0.01]}
          />
          {problem && (
            <p role="alert" className="text-xs leading-5 text-destructive">
              {problem}
            </p>
          )}
          <div className="space-y-2">
            <Button
              disabled={disabled || invalidLimit}
              className="w-full gap-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
              onClick={() => run('save')}
            >
              <Download size={16} />
              {busy ? '处理中…' : btn}
            </Button>
            {photo &&
              (count > 0 && count <= 100 ? (
                <Button
                  className="w-full rounded-lg"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => run('sheet')}
                >
                  下载 6 寸排版 · {count} 张 JPG
                </Button>
              ) : (
                <p className="text-xs text-muted-foreground">该尺寸不适合 6 寸排版。</p>
              ))}
            {(crop || mode === 'image-stitch' || (mode === 'image-watermark' && items.length === 1)) && (
              <div className="flex flex-wrap justify-center gap-4 pt-1 text-xs text-indigo-600 dark:text-indigo-300">
                {mode !== 'image-watermark' && (
                  <button disabled={disabled} onClick={() => run('image-watermark')}>
                    继续加水印 →
                  </button>
                )}
                <button disabled={disabled} onClick={() => run('image-to-pdf')}>
                  继续转 PDF →
                </button>
              </div>
            )}
          </div>
          <p
            aria-live="polite"
            className="flex items-center justify-center gap-1 text-xs font-normal text-muted-foreground"
          >
            <LockKeyhole size={13} />
            {status || '图片只在当前浏览器中处理'}
          </p>
        </div>
      </div>
    </fieldset>
  );
}

export default function ImageStudio({ mode }: { mode: Mode }) {
  return <Editor key={mode} mode={mode} />;
}
