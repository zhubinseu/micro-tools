import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';

import { Separator } from '@/components/ui/separator';
import { resolveIcon } from '@/components/icon-resolver';
import { TOOL_REGISTRY, type ToolMeta } from '@/lib/registry';

interface ToolShellProps {
  tool: ToolMeta;
  children: React.ReactNode;
}

/**
 * 单个工具页面的通用外壳：返回链接 + 图标 + 标题 + 描述 + 内容区
 *
 * 由动态路由 app/tools/[slug]/page.tsx 调用，
 * 所有工具共享此布局，工具组件只负责渲染交互 UI。
 */
export function ToolShell({ tool, children }: ToolShellProps) {
  const related = TOOL_REGISTRY.filter(t => t.id !== tool.id && t.category === tool.category);
  const Icon = resolveIcon(tool.icon);

  return (
    <div className="container max-w-6xl py-10">
      <Link
        href="/tools"
        className="mb-6 inline-flex items-center text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="mr-1 h-4 w-4" />
        返回工具列表
      </Link>

      <div className="mb-8 flex items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10">
          <Icon className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{tool.name}</h1>
          <p className="mt-1 text-muted-foreground">{tool.description}</p>
        </div>
      </div>

      <Separator className="mb-8" />

      <div className="space-y-6">{children}</div>
      {tool.id === 'image-compressor' && (
        <section className="mt-8 space-y-2 text-sm leading-6">
          <h2 className="text-lg font-semibold">怎样把报名照片压到 200 KB 以内？</h2>
          <p>选择照片，设置每张上限为 200 KB，按报名要求选择 JPEG 或其他格式。先保留原尺寸，核对结果栏中的字节数和尺寸后再下载。</p>
          <p>若仍超限且允许改变尺寸，可勾选自动缩小。PNG 无法调节画质，需要保留透明区域时也可以选择 WebP。导出 JPEG 会把透明区域填为白色。</p>
        </section>
      )}
      {related.length > 0 && (
        <nav aria-label="相关工具" className="mt-8 flex flex-wrap gap-4 border-t pt-5 text-sm">
          <span className="text-muted-foreground">相关工具</span>
          {related.map(t => <Link key={t.id} className="hover:underline" href={`/tools/${t.id}/`}>{t.name}</Link>)}
        </nav>
      )}
    </div>
  );
}
