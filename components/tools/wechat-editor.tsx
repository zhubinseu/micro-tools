'use client';
import { useMemo, useRef, useState } from 'react';
import { Workspace, Output, Theme, colors, row, hint } from './writing';
import { renderMarkdown } from '@/lib/markdown';
import { downloadBlob } from '@/lib/icon-extract';

function format(text: string, color: string, size: number) {
  const root = document.createElement('section');
  root.style.cssText =
    'padding:16px;background:white;color:#293544;line-height:1.85;overflow-wrap:anywhere;font-size:' +
    size +
    'px';
  root.innerHTML = renderMarkdown(text, true);
  const styles: Record<string, string> = {
    P: 'margin:14px 0',
    STRONG: 'color:' + color,
    A: 'text-decoration:underline;color:' + color,
    BLOCKQUOTE: 'padding:4px 14px;border-left:4px solid ' + color + ';background:#f5f7fa;margin:16px 0',
    UL: 'list-style:disc;padding-left:24px',
    OL: 'list-style:decimal;padding-left:24px',
    TABLE: 'border-collapse:collapse;width:100%;font-size:0.9em',
    TH: 'padding:6px;border:1px solid #ddd;color:white;background:' + color,
    TD: 'padding:6px;border:1px solid #ddd',
    IMG: 'max-width:100%',
    PRE: 'white-space:pre-wrap;background:#eef2f6;padding:12px;border-radius:6px',
    CODE: 'background:#eef2f6;font-family:monospace',
  };
  root.querySelectorAll<HTMLElement>('*').forEach((el) => {
    el.removeAttribute('id');
    if (/^H[1-6]$/.test(el.tagName)) {
      const h = document.createElement('h2');
      h.style.cssText =
        'margin:24px 0 12px;font-weight:700;line-height:1.5;color:' +
        color +
        (el.tagName === 'H1'
          ? ';font-size:1.5em'
          : ';font-size:1.15em;padding-left:10px;border-left:4px solid');
      h.append(...Array.from(el.childNodes));
      el.replaceWith(h);
    } else el.style.cssText = styles[el.tagName] || '';
  });
  return root.outerHTML;
}
export function Layout({ text, id }: { text: string; id: string }) {
  const [theme, set] = useState(0);
  const [size, resize] = useState(16);
  const preview = useRef<HTMLDivElement>(null);
  const html = useMemo(() => {
    try {
      return text.trim() ? format(text, colors[theme], size) : '';
    } catch {
      return '';
    }
  }, [text, theme, size]);
  return (
    <>
      <Theme index={theme} change={set} />
      <label className={row}>
        正文字号{' '}
        <input type="range" min="14" max="20" value={size} onChange={(e) => resize(+e.target.value)} />
        {size}px
      </label>
      <div
        className="max-h-[30rem] min-h-56 overflow-auto rounded-lg border bg-white"
        ref={preview}
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {!html && text.trim() && <p role="alert">无法排版，请检查 Markdown。</p>}
      <p className={hint}>外链图片需在公众号后台另行添加。</p>
      <div className={row} key={html}>
        <Output
          id={id}
          format="rich"
          label="复制富文本"
          disabled={!html}
          run={() =>
            navigator.clipboard.write([
              new ClipboardItem({
                'text/html': new Blob([html], { type: 'text/html' }),
                'text/plain': new Blob([preview.current?.innerText || ''], { type: 'text/plain' }),
              }),
            ])
          }
        />
        <Output
          id={id}
          format="html"
          label="下载 HTML"
          disabled={!html}
          run={() =>
            downloadBlob(
              new Blob(['<!doctype html><meta charset="utf-8">', html], { type: 'text/html' }),
              'article.html',
            )
          }
        />
      </div>
    </>
  );
}
export default function Wechat() {
  return <Workspace id="wechat-editor">{(text) => <Layout text={text} id="wechat-editor" />}</Workspace>;
}
