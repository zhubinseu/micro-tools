import { VisitPreference } from '@/components/visit-analytics';
import Link from 'next/link';
import { SITE_GITHUB_URL, SITE_NAME } from '@/lib/seo';

export function SiteFooter() {
  return (
    <footer className="mt-8 border-t py-6 text-sm text-muted-foreground">
      <div className="container max-w-6xl space-y-4 px-4 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p>© {new Date().getFullYear()} {SITE_NAME}</p>
          <div className="flex gap-4">
            <Link href="/tools/">所有工具</Link>
            <a href={SITE_GITHUB_URL + '/issues'} target="_blank" rel="noreferrer">意见反馈</a>
            <a href={SITE_GITHUB_URL} target="_blank" rel="noreferrer">GitHub</a>
          </div>
        </div>
        <details className="text-xs leading-6">
          <summary className="cursor-pointer">隐私与本地存储</summary>
          图片和多数工具在本机处理。网页朗读会将链接发至本站，在线音色和高清合成可能将文字发至语音服务商。最近打开、收藏、部分工具历史和 Markdown 草稿保存在当前浏览器，可通过清除本站数据删除，操作前请导出重要文稿。
          本站使用 Google Analytics、百度统计和 Google AdSense，可能使用 Cookie 收集访问和设备信息。请勿在公开反馈中提交私人文件或敏感内容。
          <VisitPreference />
        </details>
      </div>
    </footer>
  );
}
