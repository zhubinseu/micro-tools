'use client';
import { useState, useRef, useEffect, type PointerEvent, type ReactNode } from 'react';
import {
  Camera,
  Upload,
  ScanText,
  RotateCw,
  Crop,
  ZoomIn,
  ZoomOut,
  Copy,
  Download,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { loadSource, clamp, type Box } from '@/lib/image-studio';
import { page, render, recognize, type Page } from '@/lib/image-ocr';
import { downloadBlob } from '@/lib/icon-extract';
import { track } from '@/lib/analytics';
import { LocalizedError } from '@/lib/localized-error';
import { panel, row, note } from './edit-controls';

const empty = { raw: '', smart: '' };
const icon = 'h-4 w-4 shrink-0';
type Options = { onImport?: (text: string) => void; speech?: (text: string) => ReactNode };
export default function ImageText({ onImport, speech }: Options) {
  function log(event: string, value?: number) {
    if (onImport) {
      track('reader_' + event, { label: 'text-to-speech', category: 'ai', result_type: 'ocr', value });
      return;
    }
    track(event, { label: 'image-to-text', category: 'media', result_type: 'text', value });
  }

  const [current, setPage] = useState<Page>();
  const [zoom, setZoom] = useState(100),
    [crop, setCrop] = useState(false),
    [box, select] = useState<Box>();
  const [enhance, toggle] = useState(true),
    [results, setResults] = useState(empty),
    [mode, setMode] = useState<'raw' | 'smart'>('raw');
  const [busy, setBusy] = useState(false),
    [message, say] = useState(''),
    [progress, setProgress] = useState(0);
  const [drag, setDrag] = useState(false);
  const file = useRef<HTMLInputElement>(null),
    camera = useRef<HTMLInputElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null),
    job = useRef<AbortController>(),
    anchor = useRef<number[]>();
  const text = results[mode];
  const done = !!(results.raw || results.smart);
  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => {
    if (!current || !canvas.current) return;
    const { w, h } = current.area;
    render(canvas.current, current, 0, h, Math.min(1, 1600 / w, 8000 / h, Math.sqrt(4e6 / (w * h))));
  }, [current]);
  function show(p?: Page) {
    setPage(p);
    setCrop(false);
    select(undefined);
    setZoom(100);
    say('');
    anchor.current = undefined;
  }
  async function open(f?: File) {
    if (!f || busy) return;
    setBusy(true);
    say('正在读取图片…');
    try {
      const source = await loadSource(f);
      show(page(source));
      setResults(empty);
      setMode('raw');
    } catch (e) {
      say(e instanceof LocalizedError ? e.message : '无法读取图片，请重试。');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    function paste(e: ClipboardEvent) {
      const f = e.clipboardData?.files[0];
      if (!f?.type.startsWith('image/')) return;
      e.preventDefault();
      void open(f);
    }
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  });
  function point(e: PointerEvent) {
    const b = e.currentTarget.getBoundingClientRect();
    return [clamp((e.clientX - b.left) / b.width, 0, 1), clamp((e.clientY - b.top) / b.height, 0, 1)];
  }
  function move(e: PointerEvent) {
    if (!anchor.current || !crop) return;
    const [x, y] = anchor.current,
      [a, b] = point(e);
    select({ x: Math.min(x, a), y: Math.min(y, b), w: Math.abs(x - a), h: Math.abs(y - b) });
  }
  function apply() {
    if (!box || !current) return;
    const { x, y, w, h } = current.area;
    const region = {
      x: x + Math.round(w * box.x),
      y: y + Math.round(h * box.y),
      w: Math.floor(w * box.w),
      h: Math.floor(h * box.h),
    };
    if (region.w < 12 || region.h < 12) {
      say('选区太小，请重新框选。');
      return;
    }
    show({ ...current, area: region });
  }
  async function start() {
    if (!current || busy) return;
    const c = new AbortController();
    job.current = c;
    setBusy(true);
    setProgress(0);
    log('tool_started');
    const begin = performance.now();
    let ready = false;
    try {
      const output = await recognize(current, enhance, c.signal, (stage, n, total) => {
        if (stage === 'loading') {
          say(n === 2 ? '初始化识别引擎…' : '加载本地模型' + ' ' + n + '/' + total);
          setProgress(4 + n * 12);
        } else {
          if (!ready) {
            log('ocr_ready', Math.round(performance.now() - begin));
            ready = true;
          }
          say('正在识别' + ' ' + n + '/' + total);
          setProgress(30 + (68 * (n - 1)) / total);
        }
      });
      if (!output.raw) {
        say('未检测到文字，请旋转图片、框选文字或切换增强后重试。');
        log('ocr_empty');
        return;
      }
      if (c.signal.aborted) return;
      if (onImport) {
        log('tool_completed', Math.round(performance.now() - begin));
        onImport(output.raw);
        return;
      }
      setResults(output);
      setMode('raw');
      say('识别完成，请核对数字和标点。');
      log('tool_completed', Math.round(performance.now() - begin));
      if (matchMedia('(max-width:1023px)').matches)
        requestAnimationFrame(() => editor.current?.scrollIntoView({ block: 'center' }));
    } catch {
      say(c.signal.aborted ? '已取消识别。' : '识别失败，请检查网络，或裁剪图片后使用新版浏览器重试。');
      log(c.signal.aborted ? 'ocr_cancelled' : ready ? 'ocr_error' : 'ocr_load_error');
    } finally {
      job.current = undefined;
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      say('文字已复制');
      log('ocr_copy');
    } catch {
      editor.current?.select();
      say('已选中文字，请手动复制。');
    }
  }
  return (
    <div
      className="min-w-0 space-y-4"
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
          setDrag(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        void open(e.dataTransfer.files[0]);
      }}
    >
      <input
        hidden
        type="file"
        ref={file}
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          void open(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        hidden
        type="file"
        ref={camera}
        accept="image/*"
        capture="environment"
        onChange={(e) => {
          void open(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <div
        className={
          (drag ? 'border-primary bg-primary/10 ' : 'border-muted-foreground/30 bg-muted/25 ') +
          'rounded-xl border border-dashed p-4 ' +
          (current ? row : 'flex flex-col items-center justify-center gap-4 py-12 text-center')
        }
      >
        {!current && (
          <>
            <ScanText className="h-10 w-10 text-primary" />
            <div className="space-y-2">
              <h2 className="text-lg font-semibold">拖入图片，或直接粘贴截图</h2>
              <p className={note}>JPG / PNG / WebP · 25 MB · Ctrl / ⌘ + V</p>
            </div>
          </>
        )}
        <Button disabled={busy} onClick={() => file.current?.click()}>
          <Upload className={icon} />
          {current ? '更换图片' : '选择图片'}
        </Button>
        <Button disabled={busy} variant="outline" onClick={() => camera.current?.click()}>
          <Camera className={icon} />
          拍照识别
        </Button>
        {current && (
          <Button
            disabled={busy}
            variant="ghost"
            onClick={() => {
              show();
              setResults(empty);
            }}
          >
            清空全部
          </Button>
        )}
        <p className={row + ' text-muted-foreground'}>
          <ShieldCheck className={icon} />
          图片识别在本机完成，原图不上传
        </p>
      </div>
      {current && (
        <div className={onImport ? 'min-w-0' : 'grid min-w-0 gap-4 lg:grid-cols-2'}>
          <section className={panel}>
            <div className={row}>
              <h2 className="mr-auto font-semibold">图片预览</h2>
              <span className="text-muted-foreground">
                {current.area.w} × {current.area.h} px
              </span>
            </div>
            <fieldset disabled={busy} className={row}>
              <Button
                size="sm"
                variant="outline"
                onClick={() => show(page(current.source, (current.turn + 1) % 4))}
              >
                <RotateCw className={icon} />
                旋转原图
              </Button>
              <Button
                size="sm"
                variant={crop ? 'default' : 'outline'}
                onClick={() => {
                  setCrop(!crop);
                  select(undefined);
                  anchor.current = undefined;
                }}
              >
                <Crop className={icon} />
                {crop ? '取消框选' : '裁剪'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => show(page(current.source))}>
                还原图片
              </Button>
              <div className={row}>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label="缩小预览"
                  disabled={zoom <= 50}
                  onClick={() => setZoom(zoom - 25)}
                >
                  <ZoomOut className={icon} />
                </Button>
                {zoom}%
                <Button
                  size="sm"
                  variant="outline"
                  aria-label="放大预览"
                  disabled={zoom >= 300}
                  onClick={() => setZoom(zoom + 25)}
                >
                  <ZoomIn className={icon} />
                </Button>
              </div>
            </fieldset>
            {crop && (
              <div className={row}>
                <span>在图片上拖动框选文字</span>
                <Button size="sm" disabled={!box} onClick={apply}>
                  应用裁剪
                </Button>
              </div>
            )}
            <div className="max-h-[45vh] overflow-auto rounded-lg border bg-muted/50">
              <div className="relative mx-auto overflow-hidden" style={{ width: zoom + '%' }}>
                <canvas
                  ref={canvas}
                  className={'block w-full ' + (crop ? 'touch-none cursor-crosshair' : '')}
                  onPointerDown={(e) => {
                    if (!crop) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    anchor.current = point(e);
                    select(undefined);
                  }}
                  onPointerMove={move}
                  onPointerUp={(e) => {
                    move(e);
                    anchor.current = undefined;
                  }}
                  onPointerCancel={() => {
                    anchor.current = undefined;
                  }}
                />
                {box && (
                  <div
                    className="pointer-events-none absolute border-2 border-teal-500"
                    style={{
                      left: box.x * 100 + '%',
                      top: box.y * 100 + '%',
                      width: box.w * 100 + '%',
                      height: box.h * 100 + '%',
                      boxShadow: '0 0 0 9999px #0006',
                    }}
                  />
                )}
              </div>
            </div>
            <label className={row}>
              <input
                type="checkbox"
                disabled={busy}
                checked={enhance}
                onChange={(e) => toggle(e.target.checked)}
              />
              自动增强对比度与深色截图
            </label>
            {busy ? (
              <div className={row}>
                <progress className="min-w-0 flex-1" value={progress} max={100} />
                <Button variant="outline" onClick={() => job.current?.abort()}>
                  取消识别
                </Button>
              </div>
            ) : (
              <Button className="w-full" disabled={crop} onClick={start}>
                <ScanText className={icon} />
                {done ? '重新识别' : '开始识别'}
              </Button>
            )}
            <p className={note}>
              {done
                ? '重新识别成功后将替换两种排版中的编辑内容。'
                : '首次识别会下载引擎和模型，长图将自动分段处理。'}
            </p>
          </section>
          {!onImport && (
            <section className={panel + ' flex flex-col'}>
              <div className={row}>
                <h2 className="mr-auto font-semibold">识别结果</h2>
                {(['raw', 'smart'] as const).map((k) => (
                  <Button
                    key={k}
                    size="sm"
                    aria-pressed={mode === k}
                    disabled={busy}
                    variant={mode === k ? 'secondary' : 'ghost'}
                    onClick={() => setMode(k)}
                  >
                    {k === 'raw' ? '原始文本' : '智能排版'}
                  </Button>
                ))}
              </div>
              <textarea
                ref={editor}
                className="min-h-[260px] w-full flex-1 resize-y rounded-lg border bg-background p-3 leading-7"
                aria-label="识别文字"
                placeholder="识别后可在这里校对和编辑文字"
                disabled={!done || busy}
                value={text}
                onChange={(e) => setResults({ ...results, [mode]: e.target.value })}
              />
              <div className={row}>
                <span className="mr-auto text-muted-foreground">
                  {Array.from(text).length} {'字符'}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!text || busy}
                  onClick={() => {
                    downloadBlob(
                      new Blob(['\ufeff', text], { type: 'text/plain;charset=utf-8' }),
                      'bayaba-ocr.txt',
                    );
                    log('ocr_download');
                  }}
                >
                  <Download className={icon} />
                  下载 TXT
                </Button>
                <Button size="sm" disabled={!text || busy} onClick={copy}>
                  <Copy className={icon} />
                  复制文字
                </Button>
              </div>
              {!busy && done && speech?.(text)}
            </section>
          )}
        </div>
      )}
      <p role="status" className="text-sm font-medium">
        {message}
      </p>
    </div>
  );
}
