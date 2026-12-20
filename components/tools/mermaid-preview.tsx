'use client';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { canvasToPngBlob, downloadBlob } from '@/lib/icon-extract';
import { track } from '@/lib/analytics';

const samples = [
  ['流程图', 'flowchart LR\n  A[Draft] --> B{Review}\n  B -->|Revise| A\n  B -->|Approve| C[Publish]'],
  [
    '时序图',
    'sequenceDiagram\n  participant Alice\n  participant Bob\n  Alice->>Bob: Send draft\n  Bob-->>Alice: Approved',
  ],
  [
    '甘特图',
    'gantt\n  title Release plan\n  dateFormat YYYY-MM-DD\n  section Project\n  Design :a, 2026-06-01, 3d\n  Build :after a, 5d',
  ],
  ['饼图', 'pie title Weekly hours\n  "Research" : 10\n  "Design" : 15\n  "Testing" : 5'],
];

export default function MermaidPreview() {
  const [source, edit] = useState(samples[0][1]);
  const [image, show] = useState('');
  const [status, report] = useState('');
  const editor = useRef<HTMLTextAreaElement>(null);
  const [line, setLine] = useState(0);
  const [zoom, setZoom] = useState(100);
  useEffect(() => {
    show('');
    setLine(0);
    const event = (stage: string) => {
      if (!samples.some(([, value]) => value === source))
        track('tool_' + stage, { label: 'mermaid-preview', category: 'ai' });
    };
    report('');
    const code = source.trim().replace(/^```mermaid\s*\n([\s\S]*?)\n```$/i, '$1');
    if (!code) return;
    if (code.length > 20000 || /^---|%%\s*\{/.test(code)) {
      event('started');
      event('failed');
      report('请移除配置指令，并将图表限制在 2 万字符以内。');
      return;
    }
    report('正在渲染…');
    let url = '';
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.title = 'Mermaid';
    frame.style.cssText =
      'position:fixed;left:-5000px;top:0;width:1200px;height:800px;visibility:hidden';
    function stop() {
      clearTimeout(timeout);
      window.removeEventListener('message', receive);
      frame.remove();
    }
    function receive(e: MessageEvent) {
      if (e.source !== frame.contentWindow || e.origin !== 'null' || !e.data) return;
      if (e.data.ready) {
        frame.contentWindow?.postMessage(code, '*');
        return;
      }
      if (typeof e.data.svg === 'string') {
        url = URL.createObjectURL(new Blob([e.data.svg], { type: 'image/svg+xml' }));
        show(url);
        event('completed');
        report('');
      } else {
        event('failed');
        const offset = source.slice(0, source.indexOf(code)).split('\n').length - 1;
        setLine(e.data.line > 0 ? Number(e.data.line) + offset : 0);
        report(
          '语法错误，请检查图表。' +
            (Number.isInteger(e.data.line) && e.data.line ? ' #' + (e.data.line + offset) : ''),
        );
      }
      stop();
    }
    const timer = setTimeout(() => {
      event('started');
      window.addEventListener('message', receive);
      const base = location.origin;
      frame.srcdoc =
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src ' +
        base +
        '/mermaid/mermaid.min.js ' +
        base +
        '/diagram-frame.js; style-src \'unsafe-inline\'; img-src data:"><body><script src="/mermaid/mermaid.min.js"></script><script src="/diagram-frame.js"></script>';
      document.body.append(frame);
    }, 420);
    const timeout = setTimeout(() => {
      event('failed');
      report('渲染超时，请精简图表再试。');
      stop();
    }, 15000);
    return () => {
      clearTimeout(timer);
      stop();
      if (url) URL.revokeObjectURL(url);
    };
  }, [source]);
  async function download() {
    try {
      const img = new Image();
      img.src = image;
      await img.decode();
      const scale = Math.min(3, 4096 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, img.naturalWidth * scale);
      c.height = Math.max(1, img.naturalHeight * scale);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      downloadBlob(await canvasToPngBlob(c), 'diagram.png');
      track('tool_exported', { category: 'ai', label: 'mermaid-preview' });
    } catch {
      report('导出失败，请检查内容或缩小文稿。');
    }
  }
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {samples.map(([label, value]) => (
          <Button data-sample="" key={label} size="sm" variant="outline" onClick={() => edit(value)}>
            {label}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={() => edit('')}>
          清空
        </Button>
        <Button size="sm" className="sm:ml-auto" disabled={!image} onClick={download}>
          下载 PNG
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <textarea
          ref={editor}
          value={source}
          spellCheck={false}
          aria-label="Mermaid 源码"
          placeholder="粘贴 Mermaid 源码或代码块"
          className="min-h-56 w-full rounded-xl border bg-muted/30 p-4 font-mono text-sm leading-7 lg:min-h-96"
          onChange={(e) => edit(e.target.value)}
        />
        <div className="min-w-0 overflow-hidden rounded-xl border">
          <div className="flex items-center justify-between gap-2 border-b px-4 py-2 text-sm">
            预览
            <input
              type="range"
              min="50"
              max="300"
              step="25"
              aria-label="缩放"
              value={zoom}
              onChange={(e) => setZoom(+e.target.value)}
            />
            {zoom}%
          </div>
          <div className="max-h-[65vh] min-h-56 overflow-auto bg-white p-4 text-slate-700">
            <p role="status">{status || (!source.trim() ? '等待输入' : '')}</p>
            {line > 0 && (
              <button
                className="mt-3 rounded border px-3 py-2"
                onClick={() => {
                  const el = editor.current;
                  if (!el) return;
                  const lines = source.split('\n');
                  const row = Math.min(line, lines.length) - 1;
                  const start = lines.slice(0, row).reduce((n, s) => n + s.length + 1, 0);
                  el.focus();
                  el.setSelectionRange(start, start + lines[row].length);
                  el.scrollTop = Math.max(
                    0,
                    row * parseFloat(getComputedStyle(el).lineHeight) - el.clientHeight / 2,
                  );
                }}
              >
                定位错误行
              </button>
            )}
            {image && (
              <img
                alt="Mermaid"
                className="mx-auto max-w-none"
                style={{ width: zoom + '%' }}
                src={image}
                onError={() => report('语法错误，请检查图表。')}
              />
            )}
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">图表在本地隔离环境中生成。点击示例会替换当前代码。</p>
    </section>
  );
}
