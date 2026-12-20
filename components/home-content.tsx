'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ArrowRight, Search, Star, History } from 'lucide-react';
import { useCommandPalette } from '@/components/command-palette';
import { resolveIcon } from '@/components/icon-resolver';
import { TrackableLink } from '@/components/trackable-link';
import { getToolById, getToolsByCategory, TOOL_CATEGORIES, type ToolCategory } from '@/lib/registry';
import { useToolStore } from '@/store/tool-store';

const featured = [
  ['image-compressor', '按大小压缩，批量转换格式。', 'bg-indigo-100 text-indigo-700'],
  ['icon-extractor', '从截图批量提取透明图标。', 'bg-teal-100 text-teal-800'],
  ['json-formatter', '美化、压缩并校验 JSON。', 'bg-amber-100 text-amber-800'],
  ['markdown-editor', '分屏预览，自动保存草稿。', 'bg-sky-100 text-sky-800'],
  ['word-counter', '统计字数，估算阅读时间。', 'bg-rose-100 text-rose-700'],
  ['mbti-test', '用 20 或 60 题了解性格偏好。', 'bg-violet-100 text-violet-700'],
];

function PersonalLinks() {
  const { recent, favorites, clearRecent } = useToolStore();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;
  const groups = [
    { label: '我的收藏', icon: Star, ids: favorites },
    { label: '最近打开', icon: History, ids: recent.map(t => t.slug), clear: clearRecent },
  ];
  return groups.map(({ label, icon: Icon, ids, clear }) => ids.length > 0 && (
    <section key={label} className="mt-5 flex flex-wrap items-center gap-2 text-sm">
      <h2 className="mr-2 flex items-center gap-2 font-medium"><Icon size={16} />{label}</h2>
      {ids.map(id => {
        const tool = getToolById(id);
        return tool && <Link key={id} className="rounded-lg bg-muted px-3 py-2 hover:underline" href={`/tools/${id}/`}>{tool.name}</Link>;
      })}
      {clear && <button onClick={clear} className="px-2 text-xs text-muted-foreground hover:underline">清空记录</button>}
    </section>
  ));
}

export default function HomeContent({children, categories}: {children: React.ReactNode; categories: Record<string,string>}) {
  const { setOpen } = useCommandPalette();
  const groups = getToolsByCategory();
  return (
    <div className="container max-w-6xl px-4 py-6 sm:px-8 sm:py-9">
      <section className="relative isolate overflow-hidden rounded-3xl bg-indigo-50 px-5 py-9 text-center dark:bg-slate-900 sm:py-12">
        <div aria-hidden className="absolute -left-28 -top-44 -z-10 h-96 w-96 rounded-full border-[60px] border-indigo-200/40 dark:border-indigo-800/20" />
        <div aria-hidden className="absolute -bottom-40 -right-20 -z-10 h-80 w-80 rotate-12 rounded-[5rem] border-[54px] border-teal-200/40 dark:border-teal-800/20" />
        <h1 className="text-xl font-bold tracking-tight sm:text-4xl">免费在线工具，<span className="text-indigo-600 dark:text-indigo-300">打开即用</span></h1>
        <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 sm:text-base">压缩报名照片、拆分 A3 试卷、将 Markdown 转为 Word。无需注册，文件在浏览器本地处理。</p>
        <button onClick={() => setOpen(true)} aria-label="搜索工具" className="mx-auto mt-7 flex h-14 w-full max-w-xl items-center gap-3 rounded-2xl border bg-background px-4 text-left text-sm text-muted-foreground shadow-md shadow-indigo-900/5 transition hover:border-indigo-400">
          <Search size={20} />搜索 PDF 合并、证件照、JSON…
          <ArrowRight size={18} className="ml-auto shrink-0" />
        </button>
      </section>
      <PersonalLinks />
      <div className="mt-6 divide-y rounded-2xl border bg-card px-4">
        {(['media', 'office', 'ai', 'formatter'] as const).map(key => (
          <nav key={key} aria-label={key === 'ai' ? 'AI 内容处理' : key === 'formatter' ? '开发辅助' : key === 'media' ? '图片处理工具' : 'PDF 与办公工具'}
            className="flex flex-wrap items-center gap-2 py-3 text-sm">
            <h2 className="w-full font-semibold md:w-24">{key === 'ai' ? 'AI 内容处理' : key === 'formatter' ? '开发辅助' : key === 'media' ? '图片处理' : 'PDF 与办公'}</h2>
            {groups[key].map(tool => (
              <Link key={tool.id} href={`/tools/${tool.id}/`} className="rounded-lg bg-muted px-2.5 py-2 hover:bg-indigo-100 hover:text-indigo-800">
                {tool.id === 'image-compressor' ? '压缩转换' : tool.name}
              </Link>
            ))}
          </nav>
        ))}
      </div>
      <section className="mt-8">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold">精选工具</h2>
          <Link href="/tools/" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">全部工具 <ArrowRight size={15} /></Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {featured.map(([id, hint, color]) => {
            const tool = getToolById(id);
            if (!tool) return null;
            const Icon = resolveIcon(tool.icon);
            return (
              <TrackableLink key={id} href={`/tools/${id}/`} toolId={id} category={tool.category}
                className="group flex items-start gap-3 rounded-2xl border bg-card p-5 transition hover:border-indigo-400 hover:shadow-md">
                <span className={`rounded-xl p-2.5 ${color}`}><Icon size={21} /></span>
                <div className="flex-1">
                  <h3 className="font-semibold">{tool.name}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-muted-foreground">{hint}</p>
                </div>
                <ArrowUpRight size={16} className="text-muted-foreground group-hover:text-indigo-500" />
              </TrackableLink>
            );
          })}
        </div>
      </section>
      {children}
      <section className="mt-8">
        <h2 className="mb-4 text-xl font-bold">按分类浏览</h2>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(groups) as ToolCategory[]).filter(k => groups[k].length > 0).map(k => (
            <Link className="rounded-lg border px-3 py-2 text-sm hover:bg-muted" href={categories[k] ?? `/tools/#${k}`} key={k}>
              {TOOL_CATEGORIES[k].label} <span className="ml-1 text-xs text-muted-foreground">{groups[k].length}</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
