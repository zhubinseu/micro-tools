'use client';
import { language } from '@/lib/locale';
import { useEffect, useState } from 'react';
import DOMPurify from 'dompurify';
import { Button } from '@/components/ui/button';
import { downloadBlob } from '@/lib/icon-extract';
import { track } from '@/lib/analytics';

const heading = '你好，HTML！';
const intro = '编辑左侧源码，实时查看卡片变化。';
const sample = `<!doctype html>
<html lang="${language}">
<head>
<style>
  body { background:#eff6ff; padding:8%; font:16px system-ui; color:#1e293b }
  article { background:white; padding:2em; border-radius:18px; box-shadow:0 12px 32px #2563eb15 }
  small { color:#4f46e5; font-weight:700; letter-spacing:.12em }
  h1 { font-size:2em }
  progress { accent-color:#4f46e5; width:100% }
</style>
</head>
<body>
  <article>
    <small>BAYABA / STUDIO</small>
    <h1>${heading}</h1>
    <progress value="72" max="100"></progress>
    <p>${intro}</p>
  </article>
</body>
</html>`;

// The preview cannot access the parent, execute scripts, navigate or submit forms.
const policy =
  "<!doctype html><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'\">";
function event(stage: string) {
  track('tool_' + stage, { label: 'html-preview', category: 'formatter' });
}
export default function HtmlPreview() {
  const [source, set] = useState(sample);
  const [html, render] = useState('');
  const [error, fail] = useState('');
  const [mobile, narrow] = useState(false);
  const [busy, loading] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      const custom = source !== sample && !!source.trim();
      if (custom) event('started');
      try {
        if (source.length > 1e6) throw Error();
        const clean = DOMPurify.sanitize(source, {
          WHOLE_DOCUMENT: true,
          USE_PROFILES: { html: true },
          FORBID_TAGS: ['meta', 'link', 'base', 'object', 'iframe', 'embed', 'script', 'noscript'],
          FORBID_ATTR: ['href', 'target', 'action', 'formaction', 'srcset', 'ping', 'autofocus'],
        });
        render(policy + clean);
        fail('');
        if (custom) event('completed');
      } catch {
        render('');
        fail('无法生成预览，请检查源码并限制在 100 万字符以内。');
        event('failed');
      }
    }, 260);
    return () => clearTimeout(timer);
  }, [source]);
  async function open(file: File) {
    loading(true);
    try {
      if (file.size > 3e6) throw Error();
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (text.length > 1e6) throw Error();
      set(text);
      fail('');
    } catch {
      fail('请使用 100 万字符以内的 UTF-8 HTML 文件。');
      event('failed');
    } finally {
      loading(false);
    }
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className="flex flex-wrap gap-2">
        <label className="cursor-pointer rounded-md border px-3 py-2 text-sm focus-within:ring-2">
          打开 HTML
          <input
            type="file"
            accept=".html,.htm,text/html"
            className="sr-only"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.target.value = '';
              if (file) void open(file);
            }}
          />
        </label>
        <Button data-sample=""
          variant="outline"
          onClick={() => {
            set(sample);
            narrow(false);
            fail('');
          }}
        >
          重置示例
        </Button>
        <Button variant="ghost" onClick={() => set('')}>
          清空
        </Button>
        <Button
          className="sm:ml-auto"
          disabled={!source.trim()}
          onClick={() => {
            downloadBlob(new Blob([source], { type: 'text/html;charset=utf-8' }), 'source.html');
            event('exported');
          }}
        >
          下载源码
        </Button>
      </div>
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <label className="flex min-w-0 flex-col overflow-hidden rounded-xl border">
          <span className="bg-muted/60 px-4 py-3 text-sm font-medium">HTML 源码</span>
          <textarea
            spellCheck={false}
            value={source}
            onChange={(e) => set(e.target.value)}
            className="min-h-72 w-full flex-1 bg-background p-4 font-mono text-sm leading-6 lg:min-h-[480px]"
          />
        </label>
        <div className="min-w-0 overflow-hidden rounded-xl border bg-muted/50">
          <div className="flex justify-between px-4 py-3 text-sm font-medium">
            实时预览
            <button
              aria-pressed={mobile}
              onClick={() => narrow(!mobile)}
              className="text-indigo-600 dark:text-indigo-300"
            >
              {mobile ? '适应宽度' : '手机宽度'}
            </button>
          </div>
          <iframe
            sandbox=""
            referrerPolicy="no-referrer"
            title="HTML 预览"
            className="mx-auto block h-[480px] w-full border-0 bg-white"
            style={{ maxWidth: mobile ? 375 : '100%' }}
            srcDoc={html}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p className="text-xs leading-5 text-muted-foreground">
        预览仅显示静态 HTML、内联 CSS
        和内嵌图片，禁用脚本、外部资源和链接跳转。下载保留原始源码，请勿直接运行不可信文件。
      </p>
    </fieldset>
  );
}
