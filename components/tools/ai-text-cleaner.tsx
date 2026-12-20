'use client';
import { useState } from 'react';
import { Workspace, TextResult, Output, article, row } from './writing';
import { downloadBlob } from '@/lib/icon-extract';
import dynamic from 'next/dynamic';
const Layout = dynamic(() => import('./wechat-editor').then((m) => m.Layout), { ssr: false });
const id = 'ai-text-cleaner';
function clean(raw: string, [unwrap, thoughts, spaces, refs]: boolean[]) {
  let text = raw.replace(/\r\n?/g, '\n');
  if (unwrap)
    text = text.replace(/^\s*(\x60{3,}|~{3,})[ \t]*(?:markdown|md)[ \t]*\n([\s\S]*?)\n\1\s*$/i, '$2');
  const lines: string[] = [];
  let fence = '';
  let thinking = false;
  for (let line of text.split('\n')) {
    if (fence) {
      lines.push(line);
      if (line.trim().startsWith(fence) && !line.trim().split(fence[0]).join('')) fence = '';
      continue;
    }
    const start = !thinking && line.match(/^ {0,3}(\x60{3,}|~{3,})/);
    if (start) {
      fence = start[1];
      lines.push(line);
      continue;
    }
    if (thoughts) {
      if (thinking) {
        if (!line.includes('</think>')) continue;
        line = line.slice(line.indexOf('</think>') + 8);
        thinking = false;
      }
      line = line.replace(/<think>.*?<\/think>/g, '');
      if (line.includes('<think>')) {
        thinking = true;
        line = line.split('<think>')[0];
      }
    }
    if (refs) line = line.replace(/\[\d+\](?![(:])/g, '');
    if (spaces && !line.trim()) {
      if (!lines.length || !lines.at(-1)) continue;
      line = '';
    }
    lines.push(line);
  }
  if (thinking) return clean(raw, [unwrap, false, spaces, refs]);
  if (spaces && !fence && lines.at(-1) === '') lines.pop();
  return lines.join('\n');
}
function Result({ text }: { text: string }) {
  const [options, set] = useState([true, true, true, false]);
  const [layout, show] = useState(false);
  const value = clean(text, options);
  return (
    <>
      <div className={row}>
        {['去掉外层 Markdown 围栏', '移除思考标签及内容', '合并空行', '删除数字引用 [1]'].map(
          (label, i) => (
            <label key={label} className="text-sm">
              <input
                type="checkbox"
                checked={options[i]}
                onChange={() => set(options.map((v, j) => (i === j ? !v : v)))}
              />{' '}
              {label}
            </label>
          ),
        )}
      </div>
      <TextResult id={id} value={value}>
        <Output
          id={id}
          format="docx"
          disabled={!value.trim()}
          label="下载 Word"
          run={async () => {
            const root = await (await import('@/lib/manuscript')).manuscript(value);
            downloadBlob(await (await import('@/lib/word-export')).word(root), 'clean.docx');
          }}
        />
      </TextResult>
      <label className="block text-sm">
        <input type="checkbox" checked={layout} onChange={() => show(!layout)} /> 继续公众号排版
      </label>
      {layout && <Layout text={value} id={id} />}
    </>
  );
}
export default function Cleaner() {
  return (
    <Workspace
      id={id}
      sample={['~~~markdown', '<think>...</think>', article, '', '', '[1]', '~~~'].join('\n')}
    >
      {(text) => <Result text={text} />}
    </Workspace>
  );
}
