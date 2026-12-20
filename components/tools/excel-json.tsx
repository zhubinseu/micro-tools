'use client';
import { useMemo, useState } from 'react';
import type { Worksheet } from 'exceljs';
import { Button } from '@/components/ui/button';
import { downloadBlob } from '@/lib/icon-extract';
import { track } from '@/lib/analytics';
import { fromJSON, fromSheet, readBook, toExcel, toJSON } from '@/lib/excel-json';
import { LocalizedError } from '@/lib/localized-error';

const sample =
  '[\n  {"id":"00127","order":"123456789012345678","name":"Alice","count":3},\n  {"id":"00128","order":"123456789012345679","name":"Bob","count":5}\n]';
export default function ExcelJson() {
  const [json, setJson] = useState(sample);
  const [sheets, setSheets] = useState<Worksheet[]>([]);
  const [sheet, index] = useState(0);
  const [excel, mode] = useState(true);
  const [keep, preserve] = useState(true);
  const [busy, loading] = useState(false);
  const [message, report] = useState('');
  const [filename, name] = useState('');
  const { grid, error } = useMemo(() => {
    try {
      return {
        grid: excel ? (sheets[sheet] ? fromSheet(sheets[sheet], keep) : null) : fromJSON(json, keep),
      };
    } catch (e) {
      return { error: e instanceof LocalizedError ? e.message : '无法解析，请检查 JSON 格式或表头。' };
    }
  }, [excel, sheets, sheet, keep, json]);
  const output = useMemo(() => (excel && grid ? toJSON(grid) : ''), [grid, excel]);
  function event(stage: string) {
    track('tool_' + stage, {
      category: 'office',
      label: 'excel-json',
      result_type: excel ? 'json' : 'xlsx',
    });
  }
  async function act(task: () => Promise<void>) {
    loading(true);
    report('');
    event('started');
    try {
      await task();
      event('completed');
    } catch (e) {
      report(e instanceof LocalizedError ? e.message : '操作失败，请检查文件、内容或浏览器权限。');
      event('failed');
    } finally {
      loading(false);
    }
  }
  async function load(file: File) {
    await act(async () => {
      if (excel) {
        setSheets([]);
        name('');
        const wb = await readBook(file);
        setSheets(wb);
        index(0);
        name(file.name);
        fromSheet(wb[0], keep);
      } else {
        if (file.size > 4e6) throw new LocalizedError('请使用 4 MB 以内的 UTF-8 JSON 文件。');
        const value = await file.text();
        setJson(value);
        fromJSON(value, keep);
      }
    });
  }
  async function save() {
    if (!grid) return;
    await act(async () => {
      downloadBlob(
        excel ? new Blob([output], { type: 'application/json;charset=utf-8' }) : await toExcel(grid),
        excel ? 'data.json' : 'data.xlsx',
      );
      event('exported');
      report('已发起下载');
    });
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4 text-sm">
      <div className="flex flex-wrap gap-2">
        {[true, false].map((v) => (
          <Button
            key={String(v)}
            aria-pressed={excel === v}
            variant={excel === v ? 'default' : 'outline'}
            onClick={() => {
              mode(v);
              report('');
            }}
          >
            {v ? 'Excel → JSON' : 'JSON → Excel'}
          </Button>
        ))}
        <label className="cursor-pointer rounded-md border px-3 py-2 font-medium focus-within:ring-2 sm:ml-auto">
          {excel ? '选择 XLSX' : '导入 JSON'}
          <input
            className="sr-only"
            type="file"
            accept={excel ? '.xlsx' : '.json'}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void load(f);
            }}
          />
        </label>
        <Button data-sample=""
          variant="outline"
          onClick={() =>
            void act(async () => {
              if (excel) {
                const blob = await toExcel(fromJSON(sample, true));
                setSheets(await readBook(new File([blob], 'sample.xlsx')));
                name('sample.xlsx');
                index(0);
              } else setJson(sample);
            })
          }
        >
          试用示例
        </Button>
      </div>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={keep}
          onChange={(e) => {
            preserve(e.target.checked);
            report('');
          }}
        />
        保留数字文本和前导零
      </label>
      <p className="text-xs leading-5 text-muted-foreground">
        长编号始终按文本处理。取消勾选后，最多 15 位的整数字符串转为数字。Excel
        已丢失的精度无法恢复。第一行作为表头，公式仅读取缓存值，嵌套对象转为文本。
      </p>
      {excel && sheets.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate">{filename}</span>
          <select
            aria-label="工作表"
            className="max-w-full rounded border bg-background p-2"
            value={sheet}
            onChange={(e) => {
              index(+e.target.value);
              report('');
            }}
          >
            {sheets.map((s, i) => (
              <option key={i} value={i}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 overflow-hidden rounded-xl border">
          <h2 className="border-b bg-muted/50 p-3 font-medium">
            字段预览 {grid && ' · ' + grid.rows.length + ' × ' + grid.fields.length}
          </h2>
          {grid ? (
            <div className="max-h-80 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    {grid.fields.map((k) => (
                      <th className="max-w-56 truncate border-b p-3" key={k}>
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {grid.rows.slice(0, 20).map((row, i) => (
                    <tr key={i} className="even:bg-muted/40">
                      {row.map((v, j) => (
                        <td className="max-w-56 truncate border-b p-3" key={j}>
                          {String(v ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="p-6 text-muted-foreground">{error || '选择 Excel 工作簿或点击试用示例。'}</p>
          )}
        </div>
        <textarea
          className="min-h-72 w-full rounded-xl border bg-background p-4 font-mono text-sm"
          aria-label="JSON"
          readOnly={excel}
          value={excel ? output : json}
          placeholder={excel ? 'JSON 输出' : '粘贴 JSON 对象数组'}
          onChange={(e) => {
            setJson(e.target.value);
            report('');
          }}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span role="status" className="mr-auto">
          {busy ? '处理中…' : message || '预览前 20 行，导出全部数据。'}
        </span>
        {excel && (
          <Button
            disabled={!grid}
            variant="outline"
            onClick={() =>
              void act(async () => {
                await navigator.clipboard.writeText(output);
                report('已复制');
              })
            }
          >
            复制 JSON
          </Button>
        )}
        <Button disabled={!grid} onClick={save}>
          {excel ? '下载 JSON' : '下载 XLSX'}
        </Button>
      </div>
    </fieldset>
  );
}
