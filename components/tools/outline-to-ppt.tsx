'use client';
import { useState } from 'react';
import type Presentation from 'pptxgenjs';
import { Workspace, Output, colors, Theme, row, hint } from './writing';
import { downloadBlob } from '@/lib/icon-extract';
import { pageNumber } from '@/lib/locale';
type Page = { title: string; body: string[] };
function split(text: string) {
  const pages: Page[] = [];
  let title = '',
    body: string[] = [],
    fence = '';
  function flush() {
    if (title || body.length) pages.push({ title: title || pageNumber(pages.length + 1), body });
    body = [];
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (fence) {
      if (line.startsWith(fence) && !line.split(fence[0]).join('')) {
        fence = '';
        continue;
      }
    } else {
      const marker = line.match(/^(\x60{3,}|~{3,})/);
      if (marker) {
        fence = marker[1];
        continue;
      }
      const heading = line.match(/^#{1,2}\s+(.+)/);
      if (heading || line === '---') {
        flush();
        title = heading?.[1] || '';
        continue;
      }
    }
    const content = fence ? raw : line.replace(/^([-*+] |### +)/, '');
    const chars = Array.from(content);
    for (let i = 0; i < chars.length; ) {
      if (body.length === 6) flush();
      let end = i + 36;
      if (end < chars.length && /[a-z]/i.test(chars[end - 1] + chars[end])) {
        const space = chars.slice(i, end).lastIndexOf(' ');
        if (space >= 18) end = i + space + 1;
      }
      body.push(chars.slice(i, end).join(''));
      i = end;
    }
  }
  flush();
  return pages;
}
async function save(pages: Page[], color: string) {
  const host = window as unknown as Window & { PptxGenJS?: typeof Presentation };
  if (!host.PptxGenJS)
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = '/pptx/pptxgen.bundle.js';
      script.onload = () => resolve();
      script.onerror = reject;
      document.head.append(script);
    });
  const ppt = new host.PptxGenJS!();
  ppt.layout = 'LAYOUT_WIDE';
  pages.forEach(({ title, body }, i) => {
    const slide = ppt.addSlide();
    const ink = color.slice(1);
    slide.background = { color: body.length ? 'FFFFFF' : ink };
    const style = {
      fontFace: 'Microsoft YaHei',
      fit: 'shrink' as const,
      color: body.length ? ink : 'FFFFFF',
    };
    slide.addText(title, {
      ...style,
      x: 0.8,
      y: body.length ? 0.36 : 2,
      w: 11.7,
      h: body.length ? 1.1 : 3,
      fontSize: 32,
      bold: true,
    });
    body.forEach((s, j) =>
      slide.addText(s, {
        ...style,
        x: 0.8,
        y: 1.65 + j * 0.8,
        w: 11.7,
        h: 0.75,
        color: '253347',
        fontSize: 20,
      }),
    );
    slide.addText(String(i + 1), { ...style, x: 12, y: 6.85, w: 0.8, h: 0.35, fontSize: 12 });
  });
  downloadBlob((await ppt.write({ outputType: 'blob' })) as Blob, 'slides.pptx');
}
export default function Slides() {
  const [theme, set] = useState(1);
  const [index, go] = useState(0);
  return (
    <Workspace id="outline-to-ppt">
      {(text) => {
        const pages = split(text),
          i = Math.max(0, Math.min(index, pages.length - 1)),
          page = pages[i],
          color = colors[theme];
        const invalid = pages.length > 100 || pages.some((p) => Array.from(p.title).length > 60);
        return (
          <>
            <Theme index={theme} change={set} />
            <p className={hint}>用 # 或 ## 设置每页标题，单独一行 --- 也可分页。</p>
            <div className="rounded-lg border [container-type:inline-size]">
              <div
                className="aspect-video overflow-hidden rounded-lg p-[5%] [overflow-wrap:anywhere]"
                style={{
                  background: !page || page.body.length ? 'white' : color,
                  color: !page || page.body.length ? color : 'white',
                }}
              >
                <h2
                  className={
                    page?.body.length
                      ? 'mb-[3%] text-[3.5cqw] font-bold leading-tight'
                      : 'flex h-full items-center text-[4cqw] font-bold'
                  }
                >
                  {page?.title || 'PPTX'}
                </h2>
                {page?.body.map((s, j) => (
                  <p key={j} className="whitespace-pre text-[2.3cqw] leading-[1.65] text-slate-800">
                    {s}
                  </p>
                ))}
              </div>
            </div>
            <div className={row}>
              <button disabled={!i} onClick={() => go(i - 1)}>
                上一页
              </button>
              {page ? i + 1 : 0} / {pages.length}
              <button disabled={i + 1 >= pages.length} onClick={() => go(i + 1)}>
                下一页
              </button>
            </div>
            {invalid && <p role="alert">最多 100 页，单个标题最多 60 个字符。</p>}
            <Output
              key={theme + text}
              id="outline-to-ppt"
              format="pptx"
              label="下载 PPTX"
              disabled={!page || invalid}
              run={() => save(pages, color)}
            />
          </>
        );
      }}
    </Workspace>
  );
}
