'use client';
import { useState, useRef, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { downloadBlob } from '@/lib/icon-extract';
import { track } from '@/lib/analytics';
import { useToolAction } from '@/hooks/use-tool-action';

export const field = 'w-full min-w-0 rounded-lg border bg-background p-3 text-sm leading-6';
export const panel = 'min-w-0 space-y-4 rounded-xl border bg-card p-4';
export const row = 'flex flex-wrap items-center gap-2';
export const columns = 'grid gap-4 lg:grid-cols-2';
export const hint = 'text-sm text-muted-foreground';
export const article = [
  '# 城市漫步指南',
  '',
  '周末，沿着河岸走一走。',
  '',
  '## 清晨出发',
  '',
  '- 从老桥出发，沿河向东。',
  '- 在街角的茶馆休息。',
  '',
  '## 随身物品',
  '',
  '记得带上水和相机。',
].join('\n');
export function Workspace({
  id,
  sample = article,
  children,
}: {
  id: string;
  sample?: string;
  children: (text: string) => ReactNode;
}) {
  const [text, set] = useState('');
  const [error, warn] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const rev = useRef(0);
  function update(value: string) {
    rev.current++;
    warn('');
    set(value);
  }
  const large = text.length > 50000;
  useToolAction(id, text === sample ? '' : text, large);
  return (
    <div className={columns}>
      <section className={panel}>
        <div className={row}>
          <Button variant="outline" size="sm" onClick={() => file.current?.click()}>
            导入文本
          </Button>
          <input
            type="file"
            hidden
            ref={file}
            accept=".md,.txt,.markdown"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              const n = ++rev.current;
              try {
                if (f.size > 200000) throw Error();
                const content = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer());
                if (n === rev.current) update(content);
              } catch {
                if (n === rev.current) warn('请导入不超过 200 KB 的 UTF-8 文本。');
              }
            }}
          />
          <Button
            size="sm"
            variant="secondary"
            data-sample=""
            disabled={!!text && text !== sample}
            onClick={() => update(sample)}
          >
            试用示例
          </Button>
          <Button size="sm" variant="ghost" onClick={() => update('')}>
            清空
          </Button>
        </div>
        <textarea
          className={field + ' min-h-[22rem]'}
          value={text}
          onChange={(e) => update(e.target.value)}
          aria-label="输入原文"
          placeholder="粘贴内容，或导入 TXT、Markdown 文件"
        />
        <p className={hint}>{text.length} / 50000 · 仅在本机处理</p>
        {(large || error) && <p role="alert">{large ? '文稿过长，请分段处理。' : error}</p>}
      </section>
      <section className={panel}>{children(large ? '' : text)}</section>
    </div>
  );
}

export function Output({
  label,
  run,
  disabled = false,
  id,
  format,
}: {
  label: string;
  run: () => Promise<void> | void;
  disabled?: boolean;
  id: string;
  format: string;
}) {
  const [status, set] = useState('');
  const busy = status === 'busy';
  return (
    <div className="max-w-full">
      <Button
        size="sm"
        disabled={disabled || busy}
        onClick={async () => {
          set('busy');
          try {
            await run();
            set('ok');
            track('tool_exported', { label: id, category: 'ai', result_type: format });
          } catch {
            set('error');
          }
        }}
      >
        {busy ? '处理中…' : label}
      </Button>
      {status === 'error' && (
        <p className={hint} role="alert">
          操作失败，请检查内容或浏览器权限后重试。
        </p>
      )}
      {status === 'ok' && (
        <span role="status" className="ml-1 text-emerald-600">
          ✓
        </span>
      )}
    </div>
  );
}
export function TextResult({
  id,
  value,
  children,
}: {
  id: string;
  value: string;
  children?: ReactNode;
}) {
  return (
    <>
      <textarea readOnly aria-label="处理结果" className={field + ' min-h-64'} value={value} />
      <div className={row} key={value}>
        <Output
          id={id}
          format="copy"
          disabled={!value.trim()}
          label="复制结果"
          run={() => navigator.clipboard.writeText(value)}
        />
        <Output
          id={id}
          format="md"
          disabled={!value.trim()}
          label="下载 Markdown"
          run={() => downloadBlob(new Blob([value], { type: 'text/markdown' }), id + '.md')}
        />
        {children}
      </div>
    </>
  );
}
export const colors = ['#147763', '#2855ad', '#a04c2d'];
export function Theme({ index, change }: { index: number; change: (i: number) => void }) {
  return (
    <div className={row}>
      {['松绿', '靛蓝', '陶土'].map((name, i) => (
        <Button
          size="sm"
          variant="outline"
          key={name}
          aria-pressed={index === i}
          style={index === i ? { background: colors[i], color: 'white' } : {}}
          onClick={() => change(i)}
        >
          {name}
        </Button>
      ))}
    </div>
  );
}
