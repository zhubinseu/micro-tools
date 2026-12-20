'use client';

import * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  X,
  Download,
  Loader2,
  ImageDown,
  AlertCircle,
  Lock,
  Unlock,
  Images,
  Trash2,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Workspace, type WorkspaceController } from '@/components/workspace';
import { downloadImages, encodeImage, mediaEvent } from '@/lib/image-output';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// 类型定义
// ---------------------------------------------------------------------------

type OutputFormat = 'image/jpeg' | 'image/webp' | 'image/png' | 'original';

interface SourceImage {
  id: string;
  file: File;
  name: string;
  originalType: string;
  originalSize: number;
  width: number;
  height: number;
  url: string; // object URL
}

interface ProcessedItem {
  sourceId: string;
  limit: number;
  name: string;
  blob: Blob;
  size: number;
  width: number;
  height: number;
  url: string;
  type: string;
  originalSize: number;
  originalWidth: number;
  originalHeight: number;
}

interface CompressOptions {
  format: OutputFormat;
  limit: number;
  shrink: boolean;
  quality: number;
  targetWidth: number | null;
  targetHeight: number | null;
  maintainAspect: boolean;
}

const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_FILES = 20;

// ---------------------------------------------------------------------------
// 主组件
// ---------------------------------------------------------------------------

export default function ImageCompressor() {
  const [sources, setSources] = useState<SourceImage[]>([]);
  const [results, setResults] = useState<ProcessedItem[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 压缩参数
  const [format, setFormat] = useState<OutputFormat>('image/jpeg');
  const [target, setTarget] = useState('');
  const [shrink, setShrink] = useState(false);
  const limit = Number(target) * 1000;
  const invalid = target !== '' && (!Number.isInteger(Number(target)) || limit < 1000 || limit > 100000000);
  const [processingError, setProcessingError] = useState('');
  const [quality, setQuality] = useState(0.8);
  const [targetWidth, setTargetWidth] = useState<number | ''>('');
  const [targetHeight, setTargetHeight] = useState<number | ''>('');
  const [maintainAspect, setMaintainAspect] = useState(true);

  // 拖拽状态
  const [isDragging, setIsDragging] = useState(false);

  // 捕获 Workspace controller（在 children 渲染函数中设置）
  // 用于在 useEffect / 事件处理器中调用 setOutput / commitHistory
  const controllerRef = useRef<WorkspaceController | null>(null);

  const sourceUrls = useRef(new Set<string>());
  const generation = useRef({ id: 0 });
  useEffect(() => {
    const urls = sourceUrls.current;
    const batch = generation.current;
    return () => {
      batch.id++;
      urls.forEach(url => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  // ---- 文件处理 ----
  const addFiles = useCallback(async (fileList: FileList | File[]) => {
    const version = generation.current.id;
    const files = Array.from(fileList);
    let rejected = 0;
    for (const file of files) {
      if (generation.current.id !== version) return;
      if (!ACCEPTED_TYPES.includes(file.type) || sourceUrls.current.size >= MAX_FILES) {
        rejected++;
        continue;
      }
      try {
        const { width, height, url } = await loadImage(file);
        if (generation.current.id !== version || sourceUrls.current.size >= MAX_FILES) {
          URL.revokeObjectURL(url);
          rejected++;
          continue;
        }
        sourceUrls.current.add(url);
        setSources(prev => [...prev, {
          id: url, file, name: file.name, originalType: file.type, originalSize: file.size,
          width, height, url,
        }]);
      } catch {
        rejected++;
      }
    }
    if (generation.current.id !== version) return;
    setError(rejected ? `${rejected} 张未导入，请检查文件是否有效或超过 20 张上限。` : null);
    if (rejected) mediaEvent('image-compressor', 'failed', 'import');
  }, []);

  const removeSource = useCallback((id: string) => {
    URL.revokeObjectURL(id);
    sourceUrls.current.delete(id);
    setSources(prev => prev.filter(item => item.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    generation.current.id++;
    sourceUrls.current.forEach(url => URL.revokeObjectURL(url));
    sourceUrls.current.clear();
    setSources([]);
    setError(null);
  }, []);

  // ---- 压缩参数 memo ----
  const options: CompressOptions = useMemo(
    () => ({
      format,
      limit,
      shrink,
      quality,
      targetWidth: targetWidth === '' ? null : targetWidth,
      targetHeight: targetHeight === '' ? null : targetHeight,
      maintainAspect,
    }),
    [format, limit, shrink, quality, targetWidth, targetHeight, maintainAspect],
  );

  // ---- 压缩处理（防抖 250ms）----
  useEffect(() => {
    setResults([]);
    setProcessingError('');
    setIsProcessing(false);
    if (!sources.length || invalid) return;
    setIsProcessing(true);
    const abort = new AbortController();
    const out: ProcessedItem[] = [];
    const timer = setTimeout(async () => {
      const failed: string[] = [];
      mediaEvent('image-compressor', 'started', limit ? 'target' : 'manual');
      for (const src of sources) {
        if (abort.signal.aborted) return;
        try {
          const processed = await compressImage(src, options, abort.signal);
          if (abort.signal.aborted) {
            URL.revokeObjectURL(processed.url);
            return;
          }
          out.push({
            sourceId: src.id,
            limit,
            name: buildOutputName(src.name, options.format),
            blob: processed.blob,
            size: processed.size,
            width: processed.width,
            height: processed.height,
            url: processed.url,
            type: processed.type,
            originalSize: src.originalSize,
            originalWidth: src.width,
            originalHeight: src.height,
          });
        } catch {
          if (abort.signal.aborted) return;
          failed.push(src.name);
        }
      }
      setResults(out);
      setIsProcessing(false);
      if (failed.length) setProcessingError(`处理失败：${failed.join('、')}。请减小尺寸或更换输出格式。`);
      const over = limit && out.some(item => item.size > limit);
      mediaEvent('image-compressor', failed.length || over ? 'failed' : 'completed',
        failed.length ? 'encode' : over ? 'over_limit' : limit ? 'target' : 'manual');
    }, 250);
    return () => {
      abort.abort();
      clearTimeout(timer);
      out.forEach(item => URL.revokeObjectURL(item.url));
    };
  }, [sources, options, invalid, limit]);

  const handleDownload = useCallback((item: ProcessedItem) => {
    downloadBlob(item.blob, item.name);
    mediaEvent('image-compressor', 'exported', 'single');
  }, []);

  const handleDownloadAll = useCallback(async () => {
    try {
      const valid = results.filter(r => !r.limit || r.size <= r.limit);
      if (!valid.length) return;
      await downloadImages(valid, 'bayaba-images.zip');
      mediaEvent('image-compressor', 'exported', 'zip');
    } catch {
      setProcessingError('打包失败，请减少文件数量或逐张下载。');
      mediaEvent('image-compressor', 'failed', 'zip');
    }
  }, [results]);

  // ---- 记录到历史 ----
  const handleCommitHistory = useCallback(() => {
    const summary = outputSummaryFor(results);
    if (summary) {
      controllerRef.current?.commitHistory({
        input: `${results.length} 张图片`,
        output: summary,
        label: 'compress',
      });
    }
  }, [results]);

  // ---- 同步压缩结果摘要到 Workspace output（使工具栏"复制输出"可用）----
  const outputSummary = useMemo(() => outputSummaryFor(results), [results]);

  useEffect(() => {
    controllerRef.current?.setOutput(outputSummary);
  }, [outputSummary]);

  // ---- Workspace 渲染函数 ----
  const renderInput = useCallback(() => {
    return (
      <Dropzone
        isDragging={isDragging}
        setIsDragging={setIsDragging}
        onFiles={addFiles}
        sources={sources}
        onRemove={removeSource}
        error={error || processingError}
      />
    );
  }, [isDragging, addFiles, sources, removeSource, error, processingError]);

  const renderOutput = useCallback(() => {
    return (
      <ResultsPanel
        results={results}
        isProcessing={isProcessing}
        onDownload={handleDownload}
        onDownloadAll={handleDownloadAll}
      />
    );
  }, [results, isProcessing, handleDownload, handleDownloadAll]);

  const renderChildren = useCallback(
    (controller: WorkspaceController) => {
      // 捕获 controller 供 useEffect / 事件处理器使用
      controllerRef.current = controller;
      return (
        <ControlsDock
          target={target}
          setTarget={setTarget}
          shrink={shrink}
          setShrink={setShrink}
          invalid={invalid}
          format={format}
          setFormat={setFormat}
          quality={quality}
          setQuality={setQuality}
          targetWidth={targetWidth}
          setTargetWidth={setTargetWidth}
          targetHeight={targetHeight}
          setTargetHeight={setTargetHeight}
          maintainAspect={maintainAspect}
          setMaintainAspect={setMaintainAspect}
          hasSources={sources.length > 0}
          onClear={clearAll}
          onCommitHistory={handleCommitHistory}
          canCommit={outputSummary.length > 0}
        />
      );
    },
    [
      format, target, shrink, invalid,
      quality,
      targetWidth,
      targetHeight,
      maintainAspect,
      sources.length,
      clearAll,
      handleCommitHistory,
      outputSummary,
    ],
  );

  return (
    <Workspace
      toolId="image-compressor"
      onClearInput={sources.length ? clearAll : undefined}
      inputTitle="源图片"
      outputTitle="压缩结果"
      splitView={true}
      renderInput={renderInput}
      renderOutput={renderOutput}
    >
      {renderChildren}
    </Workspace>
  );
}

// ---------------------------------------------------------------------------
// 拖拽区 + 源图片列表
// ---------------------------------------------------------------------------

interface DropzoneProps {
  isDragging: boolean;
  setIsDragging: (v: boolean) => void;
  onFiles: (files: FileList | File[]) => void;
  sources: SourceImage[];
  onRemove: (id: string) => void;
  error: string | null;
}

function Dropzone({
  isDragging,
  setIsDragging,
  onFiles,
  sources,
  onRemove,
  error,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files.length > 0) onFiles(e.dataTransfer.files);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      inputRef.current?.click();
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      {/* 拖拽区 */}
      <div
        role="button"
        tabIndex={0}
        aria-label="拖拽图片到此处或点击选择文件，支持 PNG、JPEG、WebP"
        onClick={() => inputRef.current?.click()}
        onKeyDown={handleKeyDown}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center transition-colors',
          isDragging
            ? 'border-primary bg-primary/5'
            : 'border-muted-foreground/30 hover:border-primary/50 hover:bg-muted/30',
        )}
      >
        <Upload
          className={cn(
            'h-8 w-8 transition-colors',
            isDragging ? 'text-primary' : 'text-muted-foreground',
          )}
        />
        <div>
          <p className="text-sm font-medium">拖拽图片到此处，或点击选择</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            支持 PNG / JPEG / WebP，最多 {MAX_FILES} 张
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) onFiles(e.target.files);
            e.target.value = ''; // 允许重复选择同一文件
          }}
        />
      </div>

      {!sources.length && (
        <button data-sample="" type="button" className="text-sm font-medium text-primary hover:underline"
          onClick={async () => {
            const { examples } = await import('@/lib/studio-example');
            const { image } = examples('image-crop')[0];
            if (image instanceof HTMLCanvasElement) {
              image.toBlob(blob => {
                if (blob) onFiles([new File([blob], 'sample.png', { type: 'image/png' })]);
              });
            }
          }}>
          试用示例
        </button>
      )}

      {/* 错误提示 */}
      {error && (
        <div
          role="alert"
          className="flex animate-fade-in items-center gap-2 rounded-md border border-destructive/50 bg-destructive/10 p-2.5 text-xs text-destructive"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      )}

      {/* 源图片列表 */}
      {sources.length > 0 && (
        <ul
          className="flex-1 space-y-2 overflow-auto"
          aria-label="源图片列表"
        >
          {sources.map((src) => (
            <li
              key={src.id}
              className="flex items-center gap-3 rounded-md border bg-card p-2"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src.url}
                alt={src.name}
                className="h-12 w-12 shrink-0 rounded object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium" title={src.name}>
                  {src.name}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {src.width}×{src.height} · {formatBytes(src.originalSize)}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0"
                onClick={() => onRemove(src.id)}
                aria-label={`移除 ${src.name}`}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 控制台（滑块 + 格式 + 操作）
// ---------------------------------------------------------------------------

interface ControlsDockProps {
  target: string;
  setTarget: (value: string) => void;
  shrink: boolean;
  setShrink: (value: boolean) => void;
  invalid: boolean;
  format: OutputFormat;
  setFormat: (f: OutputFormat) => void;
  quality: number;
  setQuality: (q: number) => void;
  targetWidth: number | '';
  setTargetWidth: (v: number | '') => void;
  targetHeight: number | '';
  setTargetHeight: (v: number | '') => void;
  maintainAspect: boolean;
  setMaintainAspect: (v: boolean) => void;
  hasSources: boolean;
  onClear: () => void;
  onCommitHistory: () => void;
  canCommit: boolean;
}

function ControlsDock({
  target, setTarget, shrink, setShrink, invalid,
  format,
  setFormat,
  quality,
  setQuality,
  targetWidth,
  setTargetWidth,
  targetHeight,
  setTargetHeight,
  maintainAspect,
  setMaintainAspect,
  hasSources,
  onClear,
  onCommitHistory,
  canCommit,
}: ControlsDockProps) {
  const qualityDisabled = format === 'image/png' || target !== '';

  const formatOptions: { value: OutputFormat; label: string; hint: string }[] = [
    { value: 'image/jpeg', label: 'JPEG', hint: '有损·体积小' },
    { value: 'image/webp', label: 'WebP', hint: '有损·更优压缩' },
    { value: 'image/png', label: 'PNG', hint: '无损·质量不可调' },
    { value: 'original', label: '保留原格式', hint: '按源格式输出' },
  ];

  return (
    <div
      role="group"
      aria-label="压缩参数设置"
      className="space-y-4 rounded-lg border bg-card p-4"
    >
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">每张大小上限 <span className="text-xs font-normal text-muted-foreground">1 KB = 1,000 字节</span></legend>
        <div className="flex flex-wrap items-center gap-2">
          {['', '20', '50', '100', '200', '500', '1000'].map(kb => (
            <button key={kb} type="button" aria-pressed={target === kb} onClick={() => setTarget(kb)}
              className="rounded-lg border px-3 py-2 text-xs hover:border-indigo-500 aria-pressed:bg-indigo-600 aria-pressed:text-white">
              {kb === '' ? '手动调节' : kb === '1000' ? '1 MB' : kb + ' KB'}
            </button>
          ))}
          <input type="number" min="1" max="100000" step="1" value={target} onChange={e => setTarget(e.target.value)}
            className="w-32 rounded-lg border bg-background px-3 py-2 text-xs" aria-invalid={invalid}
            aria-label="自定义大小上限（KB）" placeholder="自定义 KB" />
        </div>
        {invalid && <p role="alert" className="text-xs text-destructive">请输入 1 到 100000 之间的整数 KB。</p>}
        {target && !invalid && (
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={shrink} onChange={e => setShrink(e.target.checked)} />
            仍超限时允许等比缩小尺寸（默认保持所设尺寸）
          </label>
        )}
        <p className="text-xs text-muted-foreground">JPEG 会将透明区域填白。透明图片建议使用 WebP 或 PNG。PNG 仅能通过改变尺寸进一步压缩。</p>
      </fieldset>
      {/* 格式选择 */}
      <div className="space-y-2">
        <label className="text-xs font-semibold text-muted-foreground">
          输出格式
        </label>
        <div
          className="flex flex-wrap gap-1.5"
          role="radiogroup"
          aria-label="输出格式"
        >
          {formatOptions.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={format === opt.value}
              onClick={() => setFormat(opt.value)}
              className={cn(
                'rounded-md border px-3 py-1.5 text-xs transition-colors',
                format === opt.value
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input bg-background hover:bg-muted',
              )}
            >
              <span className="font-medium">{opt.label}</span>
              <span className="ml-1.5 text-[10px] opacity-70">{opt.hint}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 质量滑块 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="quality-slider"
            className="text-xs font-semibold text-muted-foreground"
          >
            压缩质量
          </label>
          <span className="font-mono text-xs tabular-nums">
            {format === 'image/png' ? 'PNG 无损' : target ? '自动' : quality.toFixed(2)}
          </span>
        </div>
        <input
          id="quality-slider"
          type="range"
          min={0.1}
          max={1.0}
          step={0.05}
          value={quality}
          disabled={qualityDisabled}
          onChange={(e) => setQuality(parseFloat(e.target.value))}
          aria-label="压缩质量，范围 0.1 到 1.0"
          aria-valuemin={0.1}
          aria-valuemax={1.0}
          aria-valuenow={quality}
          className={cn(
            'h-2 w-full cursor-pointer appearance-none rounded-lg bg-muted accent-primary',
            qualityDisabled && 'cursor-not-allowed opacity-50',
          )}
        />
      </div>

      {/* 目标尺寸 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-muted-foreground">
            目标尺寸（留空保持原尺寸）
          </label>
          <button
            type="button"
            onClick={() => setMaintainAspect(!maintainAspect)}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-pressed={maintainAspect}
            aria-label={maintainAspect ? '关闭锁定纵横比' : '开启锁定纵横比'}
          >
            {maintainAspect ? (
              <Lock className="h-3 w-3" />
            ) : (
              <Unlock className="h-3 w-3" />
            )}
            {maintainAspect ? '锁定比例' : '自由比例'}
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs" role="group" aria-label="像素预设">
          {[640, 1080, 1920, 0].map(px => <button type="button" className="rounded-md border px-2 py-1 hover:bg-muted" key={px}
            onClick={() => { setMaintainAspect(true); setTargetWidth(px || ''); setTargetHeight(px || ''); }}>
            {px ? '长边 ' + px + ' px' : '原始尺寸'}
          </button>)}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex-1">
            <label htmlFor="width-input" className="sr-only">
              目标宽度（像素）
            </label>
            <input
              id="width-input"
              type="number"
              min={1}
              placeholder="宽"
              value={targetWidth}
              onChange={(e) =>
                setTargetWidth(
                  e.target.value === ''
                    ? ''
                    : Math.max(1, parseInt(e.target.value) || 1),
                )
              }
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <span className="text-xs text-muted-foreground">×</span>
          <div className="flex-1">
            <label htmlFor="height-input" className="sr-only">
              目标高度（像素）
            </label>
            <input
              id="height-input"
              type="number"
              min={1}
              placeholder="高"
              value={targetHeight}
              onChange={(e) =>
                setTargetHeight(
                  e.target.value === ''
                    ? ''
                    : Math.max(1, parseInt(e.target.value) || 1),
                )
              }
              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <span className="text-[11px] text-muted-foreground">px</span>
        </div>
      </div>

      {/* 操作按钮 */}
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        <Button
          variant="outline"
          size="sm"
          onClick={onClear}
          disabled={!hasSources}
          aria-label="清空所有图片"
        >
          <Trash2 className="mr-1.5 h-3.5 w-3.5" />
          清空全部
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={!canCommit}
          onClick={onCommitHistory}
          aria-label="保存当前压缩结果到历史记录"
        >
          <ImageDown className="mr-1.5 h-3.5 w-3.5" />
          记录结果
        </Button>
      </div>

      <p className="text-[11px] text-muted-foreground">
        所有处理在浏览器本地完成，图片不会上传到任何服务器。
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 结果面板
// ---------------------------------------------------------------------------

interface ResultsPanelProps {
  results: ProcessedItem[];
  isProcessing: boolean;
  onDownload: (item: ProcessedItem) => void;
  onDownloadAll: () => void;
}

function ResultsPanel({
  results,
  isProcessing,
  onDownload,
  onDownloadAll,
}: ResultsPanelProps) {
  if (isProcessing && results.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin" />
        <span className="text-sm">正在压缩...</span>
      </div>
    );
  }

  if (results.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-muted-foreground">
        <Images className="h-10 w-10 opacity-40" />
        <span className="text-sm">添加图片后，压缩结果将在此显示</span>
      </div>
    );
  }

  const totalBefore = results.reduce((s, r) => s + r.originalSize, 0);
  const totalAfter = results.reduce((s, r) => s + r.size, 0);
  const downloadable = results.filter(r => !r.limit || r.size <= r.limit);
  const totalSaved = totalBefore - totalAfter;
  const savedPercent =
    totalBefore > 0 ? Math.round((totalSaved / totalBefore) * 100) : 0;

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      {/* 汇总栏 */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-muted/30 p-3">
        <div className="flex items-baseline gap-2">
          <span className="text-xs text-muted-foreground">总计</span>
          <span className="font-mono text-sm font-semibold tabular-nums">
            {formatBytes(totalBefore)}
          </span>
          <span className="text-xs text-muted-foreground">→</span>
          <span className="font-mono text-sm font-semibold tabular-nums text-green-600 dark:text-green-400">
            {formatBytes(totalAfter)}
          </span>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 text-[11px] font-medium',
              totalSaved >= 0
                ? 'bg-green-500/15 text-green-600 dark:text-green-400'
                : 'bg-red-500/15 text-red-600 dark:text-red-400',
            )}
          >
            {totalSaved >= 0 ? `省 ${savedPercent}%` : `大 ${Math.abs(savedPercent)}%`}
          </span>
        </div>
        <Button
          size="sm"
          onClick={onDownloadAll}
          className="ml-auto"
          disabled={!downloadable.length}
          aria-label="下载符合条件的图片 ZIP"
        >
          <Download className="mr-1.5 h-3.5 w-3.5" />
          {results[0].limit ? `达标 ${downloadable.length}/${results.length}` : "全部下载"} ZIP
        </Button>
      </div>

      {/* 结果列表 */}
      <ul
        className="flex-1 space-y-2 overflow-auto"
        aria-label="压缩结果列表"
      >
        {results.map((item) => {
          const ratio =
            item.originalSize > 0 ? item.size / item.originalSize : 1;
          const itemSaved = item.originalSize - item.size;
          const itemSavedPct =
            item.originalSize > 0
              ? Math.round((itemSaved / item.originalSize) * 100)
              : 0;
          const dimsChanged =
            item.width !== item.originalWidth ||
            item.height !== item.originalHeight;

          return (
            <li
              key={item.sourceId}
              className="flex items-center gap-3 rounded-md border bg-card p-2.5"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.url}
                alt={item.name}
                className="h-14 w-14 shrink-0 rounded border object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium" title={item.name}>
                  {item.name}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {dimsChanged ? (
                    <>
                      {item.originalWidth}×{item.originalHeight}
                      <span className="mx-1">→</span>
                      {item.width}×{item.height}
                    </>
                  ) : (
                    <>{item.width}×{item.height}</>
                  )}
                  <span className="mx-1.5">·</span>
                  <span className="font-mono">
                    {item.type.split('/')[1].toUpperCase()}
                  </span>
                </p>
                {!!item.limit && (
                  <p className={cn('text-xs', item.size <= item.limit ? 'text-emerald-600' : 'text-amber-700 dark:text-amber-300')}>
                    {item.size <= item.limit ? '已达标' : '超限，请降低尺寸或更改格式'} · {item.size} 字节
                  </p>
                )}
                {/* 大小对比条 */}
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {formatBytes(item.originalSize)}
                  </span>
                  <div
                    className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"
                    role="img"
                    aria-label={`压缩后体积为原来的 ${Math.round(ratio * 100)}%`}
                  >
                    <div
                      className={cn(
                        'h-full rounded-full',
                        itemSaved >= 0 ? 'bg-green-500' : 'bg-red-500',
                      )}
                      style={{ width: `${Math.min(100, ratio * 100)}%` }}
                    />
                  </div>
                  <span
                    className={cn(
                      'font-mono text-[11px] font-semibold tabular-nums',
                      itemSaved >= 0
                        ? 'text-green-600 dark:text-green-400'
                        : 'text-red-600 dark:text-red-400',
                    )}
                  >
                    {formatBytes(item.size)}
                  </span>
                  <span
                    className={cn(
                      'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium',
                      itemSaved >= 0
                        ? 'bg-green-500/15 text-green-600 dark:text-green-400'
                        : 'bg-red-500/15 text-red-600 dark:text-red-400',
                    )}
                  >
                    {itemSaved >= 0
                      ? `-${itemSavedPct}%`
                      : `+${Math.abs(itemSavedPct)}%`}
                  </span>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={!!item.limit && item.size > item.limit}
                onClick={() => onDownload(item)}
                className="shrink-0"
                aria-label={`下载 ${item.name}`}
              >
                <Download className="h-3.5 w-3.5" />
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 工具函数
// ---------------------------------------------------------------------------

/** 格式化字节数为人类可读字符串 */
function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1000;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

/** 根据结果列表生成摘要字符串 */
function outputSummaryFor(results: ProcessedItem[]): string {
  if (results.length === 0) return '';
  const totalBefore = results.reduce((s, r) => s + r.originalSize, 0);
  const totalAfter = results.reduce((s, r) => s + r.size, 0);
  const saved =
    totalBefore > 0 ? Math.round((1 - totalAfter / totalBefore) * 100) : 0;
  return `已压缩 ${results.length} 张图片：${formatBytes(totalBefore)} → ${formatBytes(totalAfter)}（节省 ${saved}%）`;
}

/** 加载图片并获取尺寸 */
function loadImage(
  file: File,
): Promise<{ width: number; height: number; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth,
        height: img.naturalHeight,
        url,
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('图片加载失败'));
    };
    img.src = url;
  });
}

/** 计算目标尺寸 */
function calcDimensions(
  origW: number,
  origH: number,
  targetW: number | null,
  targetH: number | null,
  maintainAspect: boolean,
): { w: number; h: number } {
  if (!targetW && !targetH) return { w: origW, h: origH };

  if (maintainAspect) {
    // 等比缩放，适配目标框（contain）
    const scaleX = targetW ? targetW / origW : Infinity;
    const scaleY = targetH ? targetH / origH : Infinity;
    const scale = Math.min(scaleX, scaleY);
    if (!isFinite(scale)) {
      // 只有一个维度，按该维度缩放
      const s = isFinite(scaleX) ? scaleX : scaleY;
      return {
        w: Math.max(1, Math.round(origW * s)),
        h: Math.max(1, Math.round(origH * s)),
      };
    }
    return {
      w: Math.max(1, Math.round(origW * scale)),
      h: Math.max(1, Math.round(origH * scale)),
    };
  }

  // 自由比例
  return {
    w: targetW ?? origW,
    h: targetH ?? origH,
  };
}

/** 使用 Canvas 压缩图片 */
async function compressImage(
  source: SourceImage,
  opts: CompressOptions,
  signal: AbortSignal,
): Promise<{
  blob: Blob;
  size: number;
  width: number;
  height: number;
  url: string;
  type: string;
}> {
  const img = new Image();
  img.src = source.url;
  await img.decode();

  let { w, h } = calcDimensions(
    img.naturalWidth,
    img.naturalHeight,
    opts.targetWidth,
    opts.targetHeight,
    opts.maintainAspect,
  );

  if (w < 1 || h < 1 || w * h > 40000000 || Math.max(w, h) > 16384) {
    throw new Error('目标尺寸超出限制');
  }
  const canvas = document.createElement('canvas');
  const outType = opts.format === 'original' ? source.originalType : opts.format;
  let blob: Blob;
  const same = outType === source.originalType && w === source.width && h === source.height;
  for (let step = 0; ; step++) {
    signal.throwIfAborted();
    if (step === 0 && same && opts.limit && source.originalSize <= opts.limit) {
      blob = source.file;
      break;
    }
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法获取 Canvas 2D 上下文');
    if (outType === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    blob = await encodeImage(canvas, outType, opts.quality, opts.limit, signal);
    if (!opts.limit || blob.size <= opts.limit || !opts.shrink || step >= 10 || (w === 1 && h === 1)) break;
    const factor = Math.min(0.9, Math.sqrt(opts.limit / blob.size) * 0.95);
    w = Math.max(1, Math.floor(w * factor));
    h = Math.max(1, Math.floor(h * factor));
  }
  canvas.width = canvas.height = 0;
  return {
    blob,
    size: blob.size,
    width: w,
    height: h,
    url: URL.createObjectURL(blob),
    type: outType,
  };
}

/** 构建输出文件名 */
function buildOutputName(
  originalName: string,
  format: OutputFormat,
): string {
  const dotIdx = originalName.lastIndexOf('.');
  const base = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  if (format === 'original') return originalName;
  const ext = format.split('/')[1];
  return `${base}.${ext}`;
}

/** 触发文件下载 */
function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // 延迟撤销，确保下载已触发
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
