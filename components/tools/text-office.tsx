'use client';

import { useMemo, useState } from 'react';
import { ArrowLeftRight, Copy, Download, LockKeyhole, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  compare,
  defaults,
  lines,
  segments,
  transform,
  type Options,
  type Row,
  type TextMode,
} from '@/lib/text-office';
import { downloadBlob } from '@/lib/icon-extract';
import { track } from '@/lib/analytics';

const labels: Record<keyof Options, string> = {
  trim: '去掉首尾空白',
  fold: '忽略大小写',
  empty: '删除空行',
  spaces: '合并连续空格和制表符',
  blank: '连续空行保留一行',
  width: '全角字母、数字和标点转半角',
  invisible: '清除零宽空格和 BOM',
};
const sample = {
  'text-diff': '项目交付计划\n完成首页优化\n测试日期 6 月 12 日\n整理操作手册',
  'text-clean': '  Ｂａｙａｂａ　工具箱  \n\n  资料    整理\t完成  \n\n\n检查\u200b结果',
  'text-dedupe': '上海\n北京\n 上海 \nBayaba\nbayaba\n北京\n\n杭州',
};
const rightSample = '项目交付计划\n完成首页优化\n测试日期 6 月 15 日\n整理操作手册\n补充验收记录';
function DiffCell({ row, left }: { row: Row; left: boolean }) {
  const value = left ? row.left : row.right;
  if (value === undefined) return <div className="bg-muted/60" />;
  const [before, highlight, after] = row.changed
    ? segments(value, left ? row.right : row.left)
    : [value, '', ''];
  const tint = left ? 'bg-rose-50 dark:bg-rose-950/50' : 'bg-emerald-50 dark:bg-emerald-950/50';
  return (
    <div className={'flex min-w-0 gap-2 p-2 ' + (row.changed ? tint : '')}>
      <span className="shrink-0 select-none text-xs tabular-nums text-muted-foreground">
        {left ? row.a : row.b} {row.changed ? (left ? '−' : '+') : ''}
      </span>
      <span className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
        {before}
        {highlight && (
          <mark className={left ? 'bg-rose-200 text-rose-950' : 'bg-emerald-200 text-emerald-950'}>
            {highlight}
          </mark>
        )}
        {after}
        {!value && <span className="text-muted-foreground">↵</span>}
      </span>
    </div>
  );
}
function TextOffice({ mode }: { mode: TextMode }) {
  const diff = mode === 'text-diff',
    dedup = mode === 'text-dedupe';
  const [left, L] = useState(''),
    [right, R] = useState('');
  const [opt, setOpt] = useState({ ...defaults, trim: !diff });
  const [error, fail] = useState(''),
    [status, notify] = useState('');
  const [only, filter] = useState(false),
    [page, jump] = useState(0);
  const [reading, loading] = useState(false);
  const result = useMemo(() => (diff ? null : transform(left, mode, opt)), [left, mode, opt, diff]);
  const compared = useMemo(() => (diff ? compare(left, right, opt) : null), [left, right, opt, diff]);
  const rows = compared?.rows.filter((r) => !only || r.changed) || [];
  const output =
    result?.result ??
    compared?.rows
      .filter((r) => r.changed)
      .map((r) =>
        [
          r.left !== undefined ? '- ' + r.a + '  ' + r.left : null,
          r.right !== undefined ? '+ ' + r.b + '  ' + r.right : null,
        ]
          .filter((v) => v !== null)
          .join('\n'),
      )
      .join('\n') ??
    '';
  const reset = () => {
    jump(0);
    fail('');
    notify('');
  };
  const event = (action: string, kind: string) =>
    track('tool_' + action, { label: mode, category: 'office', result_type: kind });
  const update = (i: number, text: string) => {
    reset();
    if (text.length > 500000) {
      fail('单栏最多处理 50 万个字符，原文未变。');
      return;
    }
    (i ? R : L)(text);
  };
  async function load(i: number, file?: File) {
    if (!file) return;
    reset();
    loading(true);
    try {
      if (file.size > 2e6) throw Error();
      const contents = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (contents.includes('\0')) throw Error();
      update(i, contents.replace(/\r\n?/g, '\n'));
    } catch {
      fail('请选择 2 MB 以内的 UTF-8 纯文本文件。');
    } finally {
      loading(false);
    }
  }
  async function save(copy: boolean) {
    fail('');
    notify('');
    const kind = copy ? 'clipboard' : 'txt';
    event('started', kind);
    try {
      if (copy) await navigator.clipboard.writeText(output);
      else downloadBlob(new Blob([output], { type: 'text/plain;charset=utf-8' }), mode + '.txt');
      event('completed', kind);
      event('exported', kind);
      notify(copy ? '已复制到剪贴板' : '已发起下载');
    } catch {
      event('failed', kind);
      fail('操作失败，请尝试下载 TXT 或手动复制。');
    }
  }
  const options: (keyof Options)[] = diff
    ? ['trim', 'fold']
    : dedup
      ? ['trim', 'fold', 'empty']
      : ['trim', 'spaces', 'empty', 'blank', 'width', 'invisible'];
  return (
    <fieldset disabled={reading} className="min-w-0 space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Button data-sample=""
          size="sm"
          variant="outline"
          onClick={() => {
            reset();
            L(sample[mode]);
            R(diff ? rightSample : '');
          }}
          disabled={!!left || !!right}
        >
          试用示例
        </Button>
        {diff && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1"
            onClick={() => {
              reset();
              L(right);
              R(left);
            }}
          >
            <ArrowLeftRight size={14} />
            交换文本
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            reset();
            L('');
            R('');
          }}
        >
          清空
        </Button>
        <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
          <LockKeyhole size={13} />
          仅在浏览器内处理
        </span>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-3 rounded-xl bg-muted/60 p-4">
        {options.map((key) => (
          <label key={key} className="flex items-center gap-1.5">
            <input
              type="checkbox"
              className="accent-indigo-600"
              checked={opt[key]}
              onChange={() => {
                reset();
                setOpt({
                  ...opt,
                  [key]: !opt[key],
                  ...(key === 'empty' ? { blank: false } : key === 'blank' ? { empty: false } : {}),
                });
              }}
            />
            {key === 'trim' && (diff || dedup) ? '忽略首尾空白' : labels[key]}
          </label>
        ))}
        {diff && (
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={only}
              onChange={(e) => {
                reset();
                filter(e.target.checked);
              }}
            />
            仅显示差异
          </label>
        )}
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {[left, diff ? right : output].map((value, i) => {
          const title = diff ? (i ? '修改后' : '原文') : i ? '处理结果' : '原文';
          const readonly = !!i && !diff;
          return (
            <section
              key={i}
              className="min-w-0 overflow-hidden rounded-xl border bg-card shadow-sm focus-within:border-indigo-400"
            >
              <div className="flex min-h-12 flex-wrap items-center gap-2 border-b px-3 py-2">
                <h2 className="font-semibold">{title}</h2>
                <span className="text-xs text-muted-foreground">{lines(value).length} 行</span>
                {!readonly && (
                  <label className="ml-auto flex cursor-pointer items-center gap-1 rounded p-1 text-xs text-indigo-600 focus-within:ring-2 dark:text-indigo-300">
                    <Upload size={13} />
                    导入文本
                    <input
                      type="file"
                      className="sr-only"
                      aria-label={'导入' + title}
                      accept=".txt,.md,.csv,.log,.json,text/plain"
                      onChange={(e) => {
                        void load(i, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
              <textarea
                aria-label={title}
                spellCheck={false}
                readOnly={readonly}
                className="block min-h-40 w-full resize-y bg-transparent p-4 font-mono text-sm leading-6 outline-none"
                rows={diff ? 7 : 12}
                value={value}
                placeholder={
                  readonly ? '处理结果将在这里显示' : '粘贴' + title + '或导入 UTF-8 文本文件'
                }
                onChange={(e) => update(i, e.target.value)}
              />
            </section>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {diff && !compared && (
        <p role="alert" className="text-destructive">
          对比内容过长或差异过多。请分段处理，两栏合计不超过 40 万字符、2 万行。
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <p aria-live="polite" className="mr-auto py-1 text-sm">
          {!(left || right)
            ? '等待输入'
            : diff && compared
              ? output
                ? '新增 ' +
                  compared.added +
                  ' 行 · 删除 ' +
                  compared.deleted +
                  ' 行 · 修改 ' +
                  compared.edited +
                  ' 行'
                : '按当前规则，两份文本一致'
              : result
                ? (dedup ? '去重 ' + result.duplicates + ' 行 · ' : '') +
                  '移除空行 ' +
                  result.removed +
                  ' 行 · 保留 ' +
                  result.count +
                  ' 行'
                : ''}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="gap-1"
          disabled={!output}
          onClick={() => save(true)}
        >
          <Copy size={14} />
          {diff ? '复制差异' : '复制结果'}
        </Button>
        <Button
          size="sm"
          className="gap-1 bg-indigo-600 text-white hover:bg-indigo-700"
          disabled={!output}
          onClick={() => save(false)}
        >
          <Download size={14} />
          {diff ? '下载差异 TXT' : '下载 TXT'}
        </Button>
      </div>
      {status && (
        <p role="status" className="text-xs text-indigo-600 dark:text-indigo-300">
          {status}
        </p>
      )}
      {dedup && (
        <p className="text-xs text-muted-foreground">
          保留首次出现的原始行及其顺序。忽略大小写或首尾空白仅影响重复判断。
        </p>
      )}
      {diff && rows.length > 0 && (
        <div className="overflow-hidden rounded-xl border">
          <div className="grid grid-cols-2 divide-x bg-muted text-xs font-medium">
            <span className="p-3">原文</span>
            <span className="p-3">修改后</span>
          </div>
          {rows.slice(page * 100, page * 100 + 100).map((r, i) => (
            <div className="grid grid-cols-2 divide-x border-t font-mono leading-6" key={i}>
              <DiffCell row={r} left />
              <DiffCell row={r} left={false} />
            </div>
          ))}
          {rows.length > 100 && (
            <div className="flex items-center justify-center gap-3 border-t p-2 text-xs">
              <button disabled={!page} onClick={() => jump(page - 1)}>
                上一页
              </button>
              {page + 1} / {Math.ceil(rows.length / 100)}
              <button disabled={(page + 1) * 100 >= rows.length} onClick={() => jump(page + 1)}>
                下一页
              </button>
            </div>
          )}
        </div>
      )}
    </fieldset>
  );
}
export default function TextTool({ mode }: { mode: TextMode }) {
  return <TextOffice key={mode} mode={mode} />;
}
