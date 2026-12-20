'use client';
import { useCallback, useState, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { openPdf, demoPdf, paint, type Source } from '@/lib/pdf-office';
import { loadSource, makeCanvas } from '@/lib/image-studio';
import { drawMark, saveEdits, rotate, type Mark, type Sheet } from '@/lib/pdf-edit';
import { downloadBlob } from '@/lib/icon-extract';
import { LocalizedError } from '@/lib/localized-error';
import { row, panel, frame, note, Choose, point, record, type Point } from './edit-controls';

const id = 'pdf-editor';
const modes = ['text', 'highlight', 'pen', 'image', 'move'] as const;
const labels = ['添加文字', '高亮', '手写签名', '插入图片', '移动'];
const input = 'block w-full rounded-lg border bg-background p-2';
const names = (m: Mark) => labels[modes.indexOf(m.kind)];
type Snapshot = { sheets: Sheet[]; index: number };
export default function Editor() {
  const [src, setSource] = useState<Source>();
  const [sample, demo] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const [index, go] = useState(0);
  const [sheets, set] = useState<Sheet[]>([]);
  const [past, history] = useState<Snapshot[]>([]);
  const [future, redo] = useState<Snapshot[]>([]);
  const [base, preview] = useState<{ number: number; canvas: HTMLCanvasElement }>();
  const [mode, tool] = useState<(typeof modes)[number]>('text');
  const [color, ink] = useState('#1641be');
  const [size, resize] = useState(42);
  const [text, type] = useState('');
  const [image, stamp] = useState<HTMLCanvasElement>();
  const [selected, select] = useState(-1);
  const [zoom, magnify] = useState(1);
  const layer = useRef<HTMLCanvasElement>(null);
  const task = useRef<AbortController>();
  const draft = useRef<{ mark: Mark; start: Point; replace: number }>();
  const sheet = sheets[index];
  const page = sheet?.number;
  const active = sheet?.marks[selected];
  const ready = !!base && base.number === page && !busy;
  useEffect(
    () => () => {
      task.current?.abort();
    },
    [],
  );
  useEffect(
    () => () => {
      void src?.view.destroy();
    },
    [src],
  );
  function fail(e: unknown) {
    warn(e instanceof LocalizedError ? e.message : '操作失败，请检查文件或缩小文件后重试。');
  }
  async function open(file?: File) {
    if (src && past.length && !window.confirm('替换文件会清空当前编辑，继续吗？')) return;
    wait(true);
    warn('');
    const c = new AbortController();
    task.current = c;
    try {
      const f = file || (await demoPdf());
      if (f.size > 50e6) throw new LocalizedError('所选文件合计超过 50 MB，请分批处理。');
      const next = await openPdf(f, c.signal);
      if (c.signal.aborted) {
        void next.view.destroy();
        return;
      }
      setSource(next);
      demo(!file);
      preview(undefined);
      go(0);
      history([]);
      redo([]);
      select(-1);
      type('');
      tool('text');
      stamp(undefined);
      set(
        Array.from({ length: next.view.numPages }, (_, i) => ({
          number: i + 1,
          turn: 0,
          width: 0,
          height: 0,
          marks: [],
        })),
      );
      record(id, 'started', !file);
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (!src || !page) return;
    const c = new AbortController();
    const canvas = document.createElement('canvas');
    preview(undefined);
    paint({ source: src, number: page }, canvas, c.signal, { max: 1800 })
      .then(() => {
        if (!c.signal.aborted) preview({ number: page, canvas });
      })
      .catch((e) => {
        if (!c.signal.aborted) fail(e);
      });
    return () => c.abort();
  }, [src, page]);

  const render = useCallback(
    function (mark?: Mark, replace = -1) {
      const canvas = layer.current;
      if (!base || !sheet || !canvas || base.number !== sheet.number) return;
      const ctx = canvas.getContext('2d')!;
      ctx.save();
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((sheet.turn * Math.PI) / 180);
      ctx.drawImage(base.canvas, -base.canvas.width / 2, -base.canvas.height / 2);
      ctx.restore();
      sheet.marks.forEach((m, i) => drawMark(ctx, i === replace && mark ? mark : m));
      if (mark && replace < 0) drawMark(ctx, mark);
    },
    [base, sheet],
  );
  useEffect(() => {
    draft.current = undefined;
    render();
  }, [render]);
  function commit(next: Sheet[], target = index, focus = -1) {
    if (!past.length) record(id, 'completed', sample);
    history([...past.slice(-49), { sheets, index }]);
    redo([]);
    set(next);
    go(target);
    select(focus);
    warn('');
  }
  function change(s: Sheet, focus = -1) {
    commit(
      sheets.map((old, i) => (index === i ? s : old)),
      index,
      focus,
    );
  }
  function travel(back: boolean) {
    const from = back ? past : future,
      last = from.at(-1);
    if (!last) return;
    const now = { index, sheets };
    history(back ? past.slice(0, -1) : [...past, now]);
    redo(back ? [...future, now] : future.slice(0, -1));
    set(last.sheets);
    go(last.index);
    select(-1);
    warn('');
  }
  async function save() {
    if (!src) return;
    wait(true);
    warn('');
    try {
      downloadBlob(await saveEdits(src, sheets), 'edited.pdf');
      record(id, 'exported', sample);
    } catch (e) {
      fail(e);
      record(id, 'failed', sample);
    } finally {
      wait(false);
    }
  }
  async function insert(file: File) {
    wait(true);
    warn('');
    stamp(undefined);
    try {
      const s = await loadSource(file),
        scale = Math.min(1, 1200 / Math.max(s.w, s.h));
      const c = makeCanvas(Math.max(1, Math.round(s.w * scale)), Math.max(1, Math.round(s.h * scale)));
      c.getContext('2d')!.drawImage(s.image, 0, 0, c.width, c.height);
      stamp(c);
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  function navigate(n: number) {
    select(-1);
    go(n);
    warn('');
  }
  const w = base ? (sheet?.turn % 180 ? base.canvas.height : base.canvas.width) : 0;
  const h = base ? (sheet?.turn % 180 ? base.canvas.width : base.canvas.height) : 0;
  return (
    <div className="space-y-4">
      <div className={row}>
        <Choose pdf busy={busy} open={open} sample={() => open()} />
        {src && (
          <Button disabled={busy || !past.length} onClick={save}>
            下载编辑后的 PDF
          </Button>
        )}
      </div>
      <p className={note}>
        限未加密 PDF，最多 50 MB、200 页。新增内容按图层写入，不能直接改写原文或安全涂销信息。
      </p>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">正在本地处理…</p>}
      {sheet && (
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <div className={row}>
            <Button variant="outline" size="sm" disabled={!index} onClick={() => navigate(index - 1)}>
              上一页
            </Button>
            <select
              aria-label="选择页码"
              className="rounded border bg-background p-2"
              value={index}
              onChange={(e) => navigate(+e.target.value)}
            >
              {sheets.map((s, i) => (
                <option key={s.number} value={i}>
                  {i + 1} / {sheets.length}
                  {s.marks.length || s.turn ? ' •' : ''}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              size="sm"
              disabled={index === sheets.length - 1}
              onClick={() => navigate(index + 1)}
            >
              下一页
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!ready}
              onClick={() => change(rotate({ ...sheet, width: w, height: h }))}
            >
              旋转 90°
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={sheets.length === 1}
              onClick={() =>
                commit(
                  sheets.filter((s) => s !== sheet),
                  Math.min(index, sheets.length - 2),
                )
              }
            >
              删除此页
            </Button>
            <Button size="sm" variant="secondary" disabled={!past.length} onClick={() => travel(true)}>
              撤销
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!future.length}
              onClick={() => travel(false)}
            >
              重做
            </Button>
            <select
              className="rounded border bg-background p-2"
              aria-label="预览缩放"
              value={zoom}
              onChange={(e) => magnify(+e.target.value)}
            >
              {[1, 1.5, 2, 3].map((z) => (
                <option key={z} value={z}>
                  {z * 100}%
                </option>
              ))}
            </select>
          </div>
          <div className={frame}>
            <div className="min-h-48 min-w-0 overflow-auto rounded-xl border bg-muted p-3 max-h-[75vh]">
              {base && base.number === page ? (
                <canvas
                  width={w}
                  height={h}
                  ref={layer}
                  aria-label="PDF 编辑区"
                  className="block max-w-none touch-none cursor-crosshair bg-white shadow"
                  style={{ width: zoom * 100 + '%' }}
                  onPointerDown={(e) => {
                    if (!ready || !e.isPrimary) return;
                    warn('');
                    if (mode === 'text' && !text.trim()) {
                      warn('请先输入要添加的文字。');
                      return;
                    }
                    if (mode === 'image' && !image) {
                      warn('请先选择图片。');
                      return;
                    }
                    if (mode === 'move' && !active) {
                      warn('请先选择一条标注。');
                      return;
                    }
                    const p = point(e);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    const mark: Mark =
                      mode === 'move'
                        ? active
                        : {
                            kind: mode,
                            points: [p],
                            size: mode === 'pen' ? size / 6 : mode === 'image' ? size * 7 : size,
                            color: mode === 'highlight' ? '#ffc400' : color,
                            text: mode === 'text' ? text : '',
                            image: mode === 'image' ? image : undefined,
                            angle: 0,
                          };
                    draft.current = { start: p, mark, replace: mode === 'move' ? selected : -1 };
                    render(mark, draft.current.replace);
                  }}
                  onPointerMove={(e) => {
                    const d = draft.current;
                    if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                    const p = point(e);
                    if (d.replace >= 0)
                      d.mark = {
                        ...active,
                        points: active.points.map((pt) => ({
                          x: pt.x + p.x - d.start.x,
                          y: pt.y + p.y - d.start.y,
                        })),
                      };
                    else if (d.mark.kind === 'pen') d.mark.points.push(p);
                    else if (d.mark.kind === 'highlight') d.mark.points[1] = p;
                    else d.mark.points[0] = p;
                    render(d.mark, d.replace);
                  }}
                  onPointerCancel={() => {
                    draft.current = undefined;
                    render();
                  }}
                  onLostPointerCapture={() => {
                    const d = draft.current;
                    draft.current = undefined;
                    if (!d) return;
                    if (d.mark.kind === 'highlight' && d.mark.points.length < 2) {
                      render();
                      return;
                    }
                    const marks =
                      d.replace >= 0
                        ? sheet.marks.map((m, i) => (i === d.replace ? d.mark : m))
                        : [...sheet.marks, d.mark];
                    change(
                      { ...sheet, width: w, height: h, marks },
                      d.replace >= 0 ? d.replace : marks.length - 1,
                    );
                  }}
                />
              ) : (
                <p>{!error && '正在渲染页面…'}</p>
              )}
            </div>
            <div className={panel + ' lg:sticky lg:top-16 max-lg:row-start-1'}>
              <div className={row}>
                {modes.map((m, i) => (
                  <Button
                    size="sm"
                    key={m}
                    variant={mode === m ? 'default' : 'outline'}
                    disabled={m === 'move' && !sheet.marks.length}
                    onClick={() => {
                      tool(m);
                      warn('');
                      if (m === 'move' && selected < 0) select(sheet.marks.length - 1);
                    }}
                  >
                    {labels[i]}
                  </Button>
                ))}
              </div>
              {mode === 'text' && (
                <textarea
                  className={input}
                  maxLength={600}
                  aria-label="标注文字"
                  placeholder="填写文字后，点击页面放置"
                  value={text}
                  onChange={(e) => type(e.target.value)}
                />
              )}
              {mode === 'image' && <Choose busy={busy} open={insert} />}
              {(mode === 'pen' || mode === 'text') && (
                <label className={row}>
                  墨水颜色
                  <input type="color" value={color} onChange={(e) => ink(e.target.value)} />
                </label>
              )}
              {mode !== 'highlight' && mode !== 'move' && (
                <label className="block">
                  大小 {size}
                  <input
                    className="w-full"
                    type="range"
                    value={size}
                    min="12"
                    max="130"
                    onChange={(e) => resize(+e.target.value)}
                  />
                </label>
              )}
              <p className={note}>
                {mode === 'move'
                  ? '选择标注后在页面上拖动。'
                  : mode === 'pen' || mode === 'highlight'
                    ? '在页面上按住拖动绘制。'
                    : '点击页面放置，超出页面的部分会被裁切。'}
              </p>
              {!!sheet.marks.length && (
                <>
                  <label className="block">
                    本页标注
                    <select className={input} value={selected} onChange={(e) => select(+e.target.value)}>
                      <option value={-1}>选择标注</option>
                      {sheet.marks.map((m, i) => (
                        <option key={i} value={i}>
                          {i + 1} · {names(m)} {m.text.slice(0, 15)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {active && (
                    <div className={row}>
                      {active.kind === 'text' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            tool('text');
                            type(active.text);
                            ink(active.color);
                            resize(active.size);
                          }}
                        >
                          载入文字
                        </Button>
                      )}
                      {mode === 'text' && active.kind === 'text' && (
                        <Button
                          size="sm"
                          disabled={!text.trim()}
                          onClick={() =>
                            change(
                              {
                                ...sheet,
                                marks: sheet.marks.map((m) =>
                                  m === active ? { ...m, text, color, size } : m,
                                ),
                              },
                              selected,
                            )
                          }
                        >
                          更新文字
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          change({ ...sheet, marks: sheet.marks.filter((m) => m !== active) });
                          if (mode === 'move') tool('text');
                        }}
                      >
                        删除标注
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </fieldset>
      )}
    </div>
  );
}
