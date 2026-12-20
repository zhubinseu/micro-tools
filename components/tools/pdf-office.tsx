'use client';

import { english, pageNumber } from '@/lib/locale';
import { LocalizedError } from '@/lib/localized-error';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  GripVertical,
  Loader2,
  LockKeyhole,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import {
  demoPdf,
  exportPages,
  openPdf,
  pagesOf,
  paint,
  parseRanges,
  reorder,
  sequence,
  type Source,
  type Page,
  type PdfMode,
  type SplitMode,
} from '@/lib/pdf-office';
import { convertA3, demoA3, paper } from '@/lib/pdf-a4';
import { downloadBlob } from '@/lib/icon-extract';
import { track } from '@/lib/analytics';

function Thumbnail({ page, large = false }: { page: Page; large?: boolean }) {
  const holder = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    const box = holder.current!;
    const controller = new AbortController();
    const canvas = document.createElement('canvas');
    canvas.className = large ? 'max-h-[68vh] max-w-full shadow' : 'max-h-36 max-w-full shadow-sm';
    canvas.setAttribute('aria-label', english ? 'Original page ' + page.number : '原文第 ' + page.number + ' 页');
    setError(false);
    paint(page, canvas, controller.signal, { max: large ? 1600 : 280 })
      .then(() => {
        if (!controller.signal.aborted) box.replaceChildren(canvas);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => {
      controller.abort();
      box.replaceChildren();
    };
  }, [page, large]);
  return (
    <div className="grid min-w-0 place-items-center">
      <div ref={holder} className="grid min-w-0 place-items-center" />
      {error && <span className="text-xs text-destructive">此页预览失败</span>}
    </div>
  );
}

const chunk = 12;
const active =
  'rounded-lg border px-3 py-2 text-xs aria-pressed:border-indigo-500 aria-pressed:bg-indigo-50 aria-pressed:text-indigo-700 dark:aria-pressed:bg-indigo-950 dark:aria-pressed:text-indigo-200';
const small = 'rounded-md p-1.5 hover:bg-muted disabled:opacity-25';
const config = {
  'pdf-merge': ['合并 PDF', '选择两份或更多 PDF，用箭头调整文件顺序。'],
  'pdf-split': ['拆分 PDF', '按单页、连续范围拆分，或将指定页提取到同一文件。'],
  'pdf-a3-to-a4': ['转换并下载 A4', '自动识别 A3 页面，默认整页缩放，保留横竖方向。'],
  'pdf-sort': ['下载排序后的 PDF', '拖动页面或使用箭头排序，卡片上的数字为原始页码。'],
  'pdf-delete': ['下载保留页 PDF', '点击要删除的页面，确认保留页数后下载新文件。'],
  'pdf-to-image': ['导出图片', '选择页码和分辨率，多张图片将打包为 ZIP。'],
};

function PdfEditor({ mode }: { mode: PdfMode }) {
  const a4 = mode === 'pdf-a3-to-a4';
  const [divide, setDivide] = useState(false);
  const merge = mode === 'pdf-merge',
    sort = mode === 'pdf-sort',
    del = mode === 'pdf-delete',
    split = mode === 'pdf-split',
    image = mode === 'pdf-to-image';
  const ranges = del || split || image;
  const input = useRef<HTMLInputElement>(null);
  const resources = useRef(new Set<Source>());
  const task = useRef<AbortController>();
  const drag = useRef<number | null>(null);
  const [files, setFiles] = useState<Source[]>([]);
  const [demo, setDemo] = useState(false);
  const [order, setOrder] = useState<number[]>([]);
  const [text, setText] = useState('');
  const [method, setMethod] = useState<SplitMode>('逐页拆分');
  const [format, setFormat] = useState<'jpg' | 'png'>('png');
  const [scale, setScale] = useState(2);
  const [batch, setBatch] = useState(0);
  const [focus, setFocus] = useState<number | null>(null);
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [over, setOver] = useState(false);
  const pages = useMemo(() => pagesOf(files), [files]);
  const sizes = useMemo(() => a4 ? pages.map(p => paper(p.source.doc.getPage(p.number - 1))) : [], [a4, pages]);
  const matches = sizes.filter(p => p.a3).length;
  const total = pages.length;
  const view = sort ? order.map((n) => pages[n - 1]) : pages;
  const first = batch * chunk;
  const event = (stage: string, kind: string) =>
    track('tool_' + stage, { label: mode, category: 'office', result_type: kind });
  useEffect(() => {
    const cache = resources.current;
    return () => {
      task.current?.abort();
      cache.forEach((src) => void src.view.destroy());
      cache.clear();
    };
  }, []);
  const release = (src: Source) => {
    if (resources.current.delete(src)) void src.view.destroy();
  };
  function resetMessages() {
    setError('');
    setStatus('');
  }
  function replace(next: Source[], example = false) {
    files.filter((f) => !next.includes(f)).forEach(release);
    const count = next.reduce((a, f) => a + f.view.numPages, 0);
    setFiles(next);
    setDivide(false);
    setOrder(sequence(count));
    setBatch(0);
    setFocus(null);
    setDemo(example);
    setText(!del && count ? (count === 1 ? '1' : '1-' + count) : '');
    resetMessages();
  }
  async function add(list: File[], example = false) {
    if (busy || (!example && !list.length)) return;
    const controller = new AbortController();
    task.current = controller;
    resetMessages();
    setBusy('正在读取 PDF…');
    const next = merge && !demo && !example ? files.slice() : [];
    const fresh: Source[] = [];
    try {
      if (example) list = a4 ? [await demoA3()] : merge ? [await demoPdf(), await demoPdf(true)] : [await demoPdf()];
      if (next.length + list.length > (merge ? 20 : 1))
        throw new LocalizedError(merge ? '一次最多合并 20 份 PDF。' : '此工具每次处理一份 PDF。');
      if (list.some((f) => !(/\.pdf$/i.test(f.name) || f.type === 'application/pdf')))
        throw new LocalizedError('请选择 PDF 文件。');
      if ([...next, ...list].reduce((a, f) => a + f.size, 0) > 50e6)
        throw new LocalizedError('所选文件合计超过 50 MB，请分批处理。');
      for (const file of list) {
        const f = await openPdf(file, controller.signal);
        fresh.push(f);
        next.push(f);
        controller.signal.throwIfAborted();
        if (next.reduce((n, d) => n + d.view.numPages, 0) > 200)
          throw new LocalizedError('所选文件合计超过 200 页，请分批处理。');
      }
      fresh.forEach((f) => resources.current.add(f));
      replace(next, example);
    } catch (e) {
      fresh.forEach((f) => void f.view.destroy());
      if (!controller.signal.aborted) {
        event('failed', 'import');
        setError(
          (e instanceof LocalizedError
            ? e.message
            : '读取失败，请刷新页面或更换 PDF。') + (total ? ' 当前文件未改变。' : ''),
        );
      }
    } finally {
      setBusy('');
    }
  }
  let invalid = '';
  let selections: number[][] = [];
  if (total && ranges) {
    try {
      selections = parseRanges(text, total);
    } catch (e) {
      invalid = (e as Error).message;
    }
  }
  const picked = selections.flat();
  const chosen = new Set(picked);
  const kept = pages.filter((p) => !chosen.has(p.number));
  if (!invalid && total) {
    if (a4 && !matches) invalid = '未检测到 A3 页面，请检查原文件的纸张尺寸。';
    if (merge && files.length < 2) invalid = '请再添加一份 PDF。';
    if (ranges && !picked.length) invalid = del ? '请选择要删除的页面。' : '请选择需要导出的页面。';
    if (del && !kept.length) invalid = '请至少保留一页。';
  }
  const groups =
    image || (split && method === '逐页拆分')
      ? picked.map((n) => [pages[n - 1]])
      : split && method === '按范围拆分'
        ? selections.map((group) => group.map((n) => pages[n - 1]))
        : split
          ? [picked.map((n) => pages[n - 1])]
          : del
            ? [kept]
            : [view];
  const pick = (v: string) => {
    setText(v);
    resetMessages();
  };
  function toggle(n: number) {
    // Preserve untouched range boundaries when clicking a page in grouped mode.
    const parts = selections.flatMap((group) => {
      if (!group.includes(n)) return [group];
      return [group.filter((v) => v < n), group.filter((v) => v > n)].filter((g) => g.length);
    });
    if (!chosen.has(n)) parts.push([n]);
    pick(
      parts
        .map((group) => (group.length === 1 ? group[0] : group[0] + '-' + group[group.length - 1]))
        .join(','),
    );
  }
  function move(from: number, to: number) {
    setOrder(reorder(order, from, to));
    setBatch(Math.floor(to / chunk));
    resetMessages();
  }
  async function save() {
    if (!total || invalid || busy) return;
    resetMessages();
    setBusy('正在生成…');
    const controller = new AbortController();
    task.current = controller;
    const kind = demo ? 'sample' : a4 ? (divide ? 'divide' : 'fit') : image ? format : 'pdf';
    event('started', kind);
    try {
      const { name, blob } = a4 ? {
        name: files[0].name.replace(/\.pdf$/i, '') + (divide ? '-A4-split.pdf' : '-A4.pdf'),
        blob: await convertA3(files[0].doc, divide, controller.signal, n => setBusy('正在生成 ' + n + ' / ' + total)),
      } : await exportPages({
        mode,
        groups,
        format,
        scale,
        signal: controller.signal,
        progress: (n) => setBusy('正在生成 ' + n + ' / ' + groups.length),
      });
      controller.signal.throwIfAborted();
      event('completed', kind);
      downloadBlob(blob, name);
      event('exported', kind);
      setStatus('已发起下载 · ' + (blob.size / 1000).toFixed(1) + ' KB');
    } catch (e) {
      if (!controller.signal.aborted) {
        event('failed', 'export');
        setError(
          e instanceof LocalizedError
            ? e.message
            : '导出失败，请检查文档或分批处理。',
        );
      }
    } finally {
      setBusy('');
    }
  }
  return (
    <fieldset disabled={!!busy} aria-busy={!!busy} className="min-w-0 space-y-4 text-sm">
      <input
        ref={input}
        hidden
        type="file"
        accept="application/pdf,.pdf"
        multiple={merge}
        onChange={(e) => {
          void add(Array.from(e.target.files || []));
          e.target.value = '';
        }}
      />
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void add(Array.from(e.dataTransfer.files));
        }}
        className={
          'rounded-2xl border border-dashed ' +
          (over
            ? 'border-indigo-600 bg-indigo-100 dark:bg-indigo-950'
            : 'border-indigo-200 bg-indigo-50/60 dark:border-indigo-800 dark:bg-indigo-950/30') +
          (total
            ? ' flex flex-wrap items-center gap-3 p-4'
            : ' flex flex-col items-center gap-4 px-4 py-9 text-center')
        }
      >
        {!total && (
          <>
            <div className="relative mb-2 mt-1 flex -space-x-3" aria-hidden>
              {[
                '-rotate-12 text-indigo-500',
                'z-10 -translate-y-2 text-rose-500',
                'rotate-12 text-teal-500',
              ].map((c) => (
                <div
                  key={c}
                  className={
                    'grid h-16 w-12 place-items-center rounded-lg border bg-card shadow-sm ' + c
                  }
                >
                  <FileText size={26} />
                </div>
              ))}
            </div>
            <h2 className="text-lg font-semibold">拖放 PDF 到这里</h2>
          </>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button
            onClick={() => input.current?.click()}
            className="gap-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <Upload size={16} />
            {!total || demo ? '选择 PDF' : merge ? '添加 PDF' : '更换 PDF'}
          </Button>
          {!total && (
            <Button data-sample="" variant="outline" onClick={() => add([], true)}>
              试用示例
            </Button>
          )}
        </div>
        {total ? (
          <>
            <span className="flex-1 text-xs">
              {demo ? '示例 · ' : ''}
              {files.length} 份文件 · {total} 页
            </span>
            <button onClick={() => replace([])} className="text-xs hover:underline">
              清空
            </button>
          </>
        ) : (
          <p className="text-xs leading-5 text-muted-foreground">
            {merge ? '最多 20 份文件，合计' : '单份文件'}不超过 50 MB 和 200 页，不支持加密 PDF
          </p>
        )}
      </section>
      {!total && (
        <div className="space-y-2 text-center">
          <p aria-live="polite">{busy || config[mode][1]}</p>
          <p className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <LockKeyhole size={14} />
            文件在浏览器内处理，无需上传
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-destructive">
          {error}
        </p>
      )}
      {total > 0 && (
        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{sort ? '调整页序' : del ? '标记删除页' : '页面预览'}</h2>
              {sort && (
                <span className="flex gap-4 text-xs text-indigo-600 dark:text-indigo-300">
                  <button
                    onClick={() => {
                      setOrder(order.slice().reverse());
                      setBatch(0);
                      resetMessages();
                    }}
                  >
                    倒序排列
                  </button>
                  <button
                    onClick={() => {
                      setOrder(sequence(total));
                      setBatch(0);
                      resetMessages();
                    }}
                  >
                    恢复原顺序
                  </button>
                </span>
              )}
              {total > chunk && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    aria-label="上一组"
                    className={small}
                    disabled={!batch}
                    onClick={() => setBatch(batch - 1)}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  {first + 1}–{Math.min(total, first + chunk)} / {total}
                  <button
                    aria-label="下一组"
                    className={small}
                    disabled={first + chunk >= total}
                    onClick={() => setBatch(batch + 1)}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {view.slice(first, first + chunk).map((page, i) => {
                const pos = first + i,
                  selected = chosen.has(page.number),
                  doc = files.indexOf(page.source) + 1;
                return (
                  <div
                    key={doc + '-' + page.number}
                    draggable={sort && !busy}
                    onDragStart={() => {
                      drag.current = pos;
                    }}
                    onDragEnd={() => (drag.current = null)}
                    onDragOver={(e) => {
                      if (sort) e.preventDefault();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (sort && drag.current !== null) move(drag.current, pos);
                      drag.current = null;
                    }}
                    className={
                      'min-w-0 rounded-xl border p-2 ' +
                      (selected
                        ? del
                          ? 'border-rose-500 bg-rose-50 dark:bg-rose-950'
                          : 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950'
                        : 'bg-card')
                    }
                  >
                    <button
                      type="button"
                      className={
                        'relative grid h-40 w-full grid-cols-1 place-items-center rounded-lg bg-slate-100 px-1 dark:bg-slate-800 ' +
                        (sort ? 'cursor-grab' : '')
                      }
                      aria-label={
                        (ranges ? '选择' : '查看') + (english ? ' ' : '') + pageNumber(merge ? pos + 1 : page.number)
                      }
                      aria-pressed={ranges ? selected : undefined}
                      onClick={() => (ranges ? toggle(page.number) : setFocus(pos))}
                    >
                      <Thumbnail page={page} />
                      {a4 && <span className="absolute left-1 top-1 rounded bg-slate-900/80 px-1.5 py-1 text-[10px] text-white">
                        {sizes[pos].a3 ? 'A3' : '原尺寸'} · {sizes[pos].width} × {sizes[pos].height} mm
                      </span>}
                      {a4 && divide && sizes[pos].a3 && <span aria-hidden className={'absolute border-dashed border-indigo-500 ' + (sizes[pos].width > sizes[pos].height ? 'inset-y-1 left-1/2 border-l-2' : 'inset-x-1 top-1/2 border-t-2')} />}
                      {selected && (
                        <span
                          className={
                            'absolute left-1 top-1 rounded px-1.5 py-1 text-xs text-white ' +
                            (del ? 'bg-rose-600' : 'bg-indigo-600')
                          }
                        >
                          {del ? '删除' : '已选'}
                        </span>
                      )}
                      {sort && (
                        <GripVertical size={15} className="absolute left-0 top-1 text-slate-500" />
                      )}
                    </button>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-0.5 text-xs">
                      <span>
                        {merge ? '文件 ' + doc + ' · ' : sort ? '原' : ''}{pageNumber(page.number)}
                      </span>
                      <button
                        className={small}
                        aria-label={'放大第' + (pos + 1) + (english ? '' : '页')}
                        onClick={() => setFocus(pos)}
                      >
                        <ZoomIn size={14} />
                      </button>
                    </div>
                    {sort && (
                      <div className="flex items-center justify-between text-xs">
                        <button
                          className={small}
                          disabled={!pos}
                          aria-label={'前移第' + (pos + 1) + (english ? '' : '页')}
                          onClick={() => move(pos, pos - 1)}
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <span>位置 {pos + 1}</span>
                        <button
                          className={small}
                          disabled={pos === total - 1}
                          aria-label={'后移第' + (pos + 1) + (english ? '' : '页')}
                          onClick={() => move(pos, pos + 1)}
                        >
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className={'min-w-0 space-y-4 rounded-2xl border bg-card p-4 shadow-sm lg:sticky lg:top-20 ' + (a4 ? 'order-first lg:order-last' : '')}>
            <h2 className="font-semibold">{merge ? '文件顺序' : '导出设置'}</h2>
            <p className="text-xs leading-5 text-muted-foreground">{config[mode][1]}</p>
            {files.map((file, i) => (
              <div key={i} className="flex min-w-0 items-center gap-1 rounded-lg bg-muted p-2 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="truncate" title={file.name}>
                    {merge ? i + 1 + '. ' : ''}
                    {file.name}
                  </p>
                  <p className="mt-1 text-muted-foreground">{file.view.numPages} 页</p>
                </div>
                {merge && (
                  <>
                    <button
                      aria-label={'上移文件' + (i + 1)}
                      className={small}
                      disabled={!i}
                      onClick={() => replace(reorder(files, i, i - 1), demo)}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      aria-label={'下移文件' + (i + 1)}
                      className={small}
                      disabled={i === files.length - 1}
                      onClick={() => replace(reorder(files, i, i + 1), demo)}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      aria-label={'移除文件' + (i + 1)}
                      className={small}
                      onClick={() =>
                        replace(
                          files.filter((f) => f !== file),
                          demo,
                        )
                      }
                    >
                      <X size={14} />
                    </button>
                  </>
                )}
              </div>
            ))}
            {a4 && matches > 0 && (
              <div className="space-y-3">
                <div className="rounded-lg bg-indigo-50 p-3 text-sm font-medium text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200">
                  A3 × {matches} · {total} → {total + (divide ? matches : 0)} 页
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button className={active} aria-pressed={!divide} onClick={() => {setDivide(false); resetMessages()}}>整页缩放</button>
                  <button className={active} aria-pressed={divide} onClick={() => {setDivide(true); resetMessages()}}>对半拆分</button>
                </div>
                <p className="text-xs leading-5 text-muted-foreground">
                  {divide ? '沿虚线从中间拆分。横版先左后右，竖版先上后下。' : '按约 70.7% 等比缩小并居中，每张 A3 输出一张 A4。'}
                  {' '}其他纸张尺寸原样保留。请核对批注和表单，转换页可能丢失这些内容。
                </p>
              </div>
            )}
            {split && (
              <div className="flex flex-wrap gap-1.5">
                {(['逐页拆分', '按范围拆分', '提取为一份'] as const).map((m) => (
                  <button
                    className={active}
                    key={m}
                    aria-pressed={method === m}
                    onClick={() => {
                      setMethod(m);
                      resetMessages();
                    }}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
            {ranges && (
              <div>
                <div className="mb-2 flex flex-wrap justify-between gap-1">
                  <label htmlFor="ranges">{del ? '删除页码' : '导出页码'}</label>
                  <span className="flex gap-2 text-xs text-indigo-600 dark:text-indigo-300">
                    <button onClick={() => pick(total === 1 ? '1' : '1-' + total)}>全选</button>
                    <button
                      onClick={() =>
                        pick(
                          sequence(total)
                            .filter((n) => !chosen.has(n))
                            .join(','),
                        )
                      }
                    >
                      反选
                    </button>
                    <button onClick={() => pick('')}>取消选择</button>
                  </span>
                </div>
                <input
                  id="ranges"
                  className="w-full rounded-lg border bg-background p-2"
                  value={text}
                  maxLength={1200}
                  onChange={(e) => pick(e.target.value)}
                  placeholder="例如 1, 3-5"
                />
                <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                  {split && method === '按范围拆分'
                    ? '每组生成一份 PDF，例如 1-2,3-4 生成两份。'
                    : '逗号分隔页码，连续页使用短横线。'}
                </p>
              </div>
            )}
            {image && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  格式{' '}
                  {(['png', 'jpg'] as const).map((f) => (
                    <button
                      key={f}
                      className={active}
                      aria-pressed={format === f}
                      onClick={() => {
                        setFormat(f);
                        resetMessages();
                      }}
                    >
                      {f.toUpperCase()}
                    </button>
                  ))}
                </div>
                <label className="block">
                  渲染分辨率
                  <select
                    className="mt-2 w-full rounded-lg border bg-background p-2"
                    value={scale}
                    onChange={(e) => {
                      setScale(+e.target.value);
                      resetMessages();
                    }}
                  >
                    {[1, 2, 3, 4].map((n) => (
                      <option key={n} value={n}>
                        {72 * n} dpi · {n} 倍
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <p
              className={
                'text-xs leading-5 ' +
                (invalid ? 'text-amber-700 dark:text-amber-300' : 'text-muted-foreground')
              }
              aria-live="polite"
            >
              {invalid || (a4 ? '按可见区域识别 A3（297 × 420 mm），允许 2 mm 误差。' :
                (del
                  ? '删除 ' + picked.length + ' 页 · 保留 ' + kept.length + ' 页'
                  : groups.length > 1
                    ? '共 ' + groups.length + ' 份，打包为 ZIP'
                    : '共 ' + groups[0].length + ' 页 · 单文件下载'))}
            </p>
            <Button
              className="w-full gap-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700"
              disabled={!!invalid}
              onClick={save}
            >
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              {busy || config[mode][0]}
            </Button>
            {status && (
              <p role="status" className="text-center text-xs text-muted-foreground">
                {status}
              </p>
            )}
          </div>
        </div>
      )}
      {focus !== null && view[focus] && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) setFocus(null);
          }}
        >
          <DialogContent className="max-w-3xl">
            <DialogTitle>
              页面预览 · {focus + 1} / {total}
            </DialogTitle>
            <DialogDescription className="truncate">
              {view[focus].source.name} · {english ? 'Original page ' + view[focus].number : <>原第 {view[focus].number} 页</>}
            </DialogDescription>
            <Thumbnail page={view[focus]} large />
            <div className="flex justify-center gap-4">
              <Button variant="outline" onClick={() => setFocus(focus - 1)} disabled={!focus}>
                上一页
              </Button>
              <Button
                variant="outline"
                onClick={() => setFocus(focus + 1)}
                disabled={focus === total - 1}
              >
                下一页
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </fieldset>
  );
}
export default function PdfOffice({ mode }: { mode: PdfMode }) {
  return <PdfEditor key={mode} mode={mode} />;
}
