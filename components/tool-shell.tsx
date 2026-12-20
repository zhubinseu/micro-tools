import { ToolHelp } from '@/components/seo-links';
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
  const related = TOOL_REGISTRY.filter(t => t.id !== tool.id && (t.category === tool.category ||
    [t.id, tool.id].sort().join('/') === 'icon-extractor/icon-organizer' ||
    (t.id.startsWith('markdown-') && tool.id.startsWith('markdown-'))));
  const Icon = resolveIcon(tool.icon);

  return (
    <div className="container max-w-6xl py-10">
      <Link
        href="/tools/"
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

      <div data-visit-tool={tool.id} data-visit-category={tool.category} className="space-y-6">{children}</div>
      <ToolHelp id={tool.id} />
      {tool.id === 'image-compressor' && (
        <section className="mt-8 space-y-2 text-sm leading-6">
          <h2 className="text-lg font-semibold">怎样把报名照片压到 200 KB 以内？</h2>
          <p>选择照片，设置每张上限为 200 KB，按报名要求选择 JPEG 或其他格式。先保留原尺寸，核对结果栏中的字节数和尺寸后再下载。</p>
          <p>若仍超限且允许改变尺寸，可勾选自动缩小。PNG 无法调节画质，需要保留透明区域时也可以选择 WebP。导出 JPEG 会把透明区域填为白色。</p>
        </section>
      )}
      {tool.id === 'id-photo' && (
        <section className="mt-8 space-y-2 text-sm leading-6">
          <h2 className="text-lg font-semibold">怎样制作报名照和打印版？</h2>
          <p>选择光线均匀、背景单一的正面照。按报名页面给出的像素选规格或自定义宽高，放大后拖动定位。若换底时衣领或头发边缘变色，请降低容差或保留原背景。</p>
          <p>电子版可选 JPG 并填写 KB 上限，1 KB 按 1000 字节计算。6 寸打印版独立导出为 1800 × 1200 像素、300 dpi 的 JPG，不应用单张大小限制。打印时使用 6 × 4 英寸相纸，按原尺寸输出并关闭自动裁切。</p>
          <p>此工具不审核证件规范。请核实接收方对底色、留白、头部比例和是否允许换底的要求。</p>
        </section>
      )}
      {tool.id.startsWith('pdf-') && (
        <section className="mt-8 space-y-2 text-sm leading-6 text-muted-foreground">
          <h2 className="text-base font-semibold text-foreground">处理前请确认</h2>
          <p>可先试用示例，再选择自己的 PDF。页码按文件中的实际顺序从 1 算起，与印刷页码可能不同。点击放大镜可以逐页核对。</p>
          <p>导出会生成新文件。书签、表单、附件及数字签名可能无法保留，请保存原件并核验结果。删除页面不适用于敏感信息脱敏。</p>
          <Link className="inline-block underline" href="/tools/image-to-pdf/">需要把图片合并为 PDF？</Link>
        </section>
      )}
      {related.length > 0 && (
        <nav aria-label="相关工具" className="mt-8 flex flex-wrap gap-4 border-t pt-5 text-sm">
          <h2 className="font-medium">相关工具</h2>
          {tool.id === 'image-to-pdf' && <Link href="/tools/pdf-to-image/" className="hover:underline">PDF 转图片</Link>}
          {related.map(t => <Link key={t.id} className="hover:underline" href={`/tools/${t.id}/`}>{t.name}</Link>)}
        </nav>
      )}
    </div>
  );
}
