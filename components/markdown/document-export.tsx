'use client';
import { useState, useRef } from 'react';
import { ImagePlus, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMarkdownStore } from '@/store/markdown-store';
import { deriveFileName } from '@/lib/markdown';
import { manuscript, renderPages } from '@/lib/manuscript';
import { downloadBlob } from '@/lib/icon-extract';
import { LocalizedError } from '@/lib/localized-error';
import { track } from '@/lib/analytics';

const labels = { docx: 'Word', png: 'PNG', pdf: 'PDF' };
export type Format = keyof typeof labels;
export function DocumentExport({ initial = 'docx' }: { initial?: Format }) {
  const [format, setFormat] = useState(initial);
  const [width, setWidth] = useState(1200);
  const [theme, setTheme] = useState('paper');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  async function insert(file: File) {
    setMessage('');
    try {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 2e6) throw Error();
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const img = new Image();
      img.src = data;
      await img.decode();
      const store = useMarkdownStore.getState();
      if (store.content.length + data.length > 4000000 || img.naturalHeight * img.naturalWidth > 16e6)
        throw Error();
      store.setContent(store.content + '\n\n![](' + data + ')\n');
      setMessage('图片已追加到文末，请及时导出源文件。');
    } catch {
      setMessage('请使用 2 MB 以内的 PNG、JPG 或 WebP，并检查文稿大小。');
    }
  }
  async function save() {
    const label = location.pathname.split('/').filter(Boolean).pop() || 'markdown-editor';
    const event = (stage: string) =>
      track('tool_' + stage, {
        category: label === 'markdown-editor' ? 'editor' : 'ai',
        label,
        result_type: format,
      });
    event('started');
    setBusy(true);
    setMessage('');
    try {
      const { content, fileName } = useMarkdownStore.getState();
      const name =
        (fileName === 'untitled.md' ? deriveFileName(content) : fileName)
          .replace(/\.[^.]+$/, '')
          .slice(0, 80) || 'document';
      const root = await manuscript(content);
      const blob =
        format === 'docx'
          ? await (await import('@/lib/word-export')).word(root)
          : await renderPages(root, format === 'pdf', width, theme);
      downloadBlob(blob, name + '.' + (blob.type === 'application/zip' ? 'zip' : format));
      event('completed');
      event('exported');
      setMessage('已发起下载');
    } catch (e) {
      event('failed');
      setMessage(e instanceof LocalizedError ? e.message : '导出失败，请检查内容或缩小文稿。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-xl border bg-muted/30 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={picker}
          hidden
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void insert(file);
          }}
        />
        <Button variant="outline" size="sm" disabled={busy} onClick={() => picker.current?.click()}>
          <ImagePlus size={16} className="mr-2" />
          添加图片
        </Button>
        <div className="flex rounded-lg border bg-background p-1 sm:ml-auto">
          {(Object.keys(labels) as Format[]).map((f) => (
            <button
              key={f}
              disabled={busy}
              className="rounded px-3 py-1 aria-pressed:bg-indigo-100 aria-pressed:text-indigo-900"
              aria-pressed={f === format}
              onClick={() => {
                setFormat(f);
                setMessage('');
              }}
            >
              {labels[f]}
            </button>
          ))}
        </div>
        <Button disabled={busy} size="sm" onClick={save}>
          <Download size={16} className="mr-2" />
          {busy ? '正在生成…' : '下载'} {labels[format]}
        </Button>
      </div>
      {format === 'png' && (
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          <label>
            长图宽度{' '}
            <select
              className="rounded border bg-background p-1"
              disabled={busy}
              value={width}
              onChange={(e) => setWidth(+e.target.value)}
            >
              {[800, 1080, 1200, 1600].map((w) => (
                <option key={w} value={w}>
                  {w} px
                </option>
              ))}
            </select>
          </label>
          <label>
            排版样式{' '}
            <select
              className="rounded border bg-background p-1"
              disabled={busy}
              value={theme}
              onChange={(e) => setTheme(e.target.value)}
            >
              <option value="paper">简洁白</option>
              <option value="warm">暖色阅读</option>
              <option value="blue">商务蓝</option>
            </select>
          </label>
        </div>
      )}
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        {format === 'docx'
          ? 'Word 保留可编辑的标题、表格和代码。'
          : format === 'png'
            ? '超长内容会自动分段为连续编号的 PNG 并打包下载。'
            : 'A4 自动分页，PDF 为图片版。'}{' '}
        导出仅支持内嵌图片，忽略原始 HTML。各格式共用本地草稿。
      </p>
      <p role="status" className="text-sm font-medium">
        {message}
      </p>
    </section>
  );
}
