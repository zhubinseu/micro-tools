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
          : await renderPages(root, format === 'pdf');
      downloadBlob(blob, name + '.' + format);
      track('tool_exported', { category: 'ai', label: 'markdown', result_type: format });
      setMessage('已发起下载');
    } catch (e) {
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
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        {format === 'docx'
          ? 'Word 保留可编辑的标题、表格和代码。'
          : format === 'png'
            ? '整篇导出为 1200 像素宽的白底长图。'
            : 'A4 自动分页，PDF 为图片版。'}{' '}
        导出仅支持内嵌图片，忽略原始 HTML。各格式共用本地草稿。
      </p>
      <p role="status" className="text-sm font-medium">
        {message}
      </p>
    </section>
  );
}
