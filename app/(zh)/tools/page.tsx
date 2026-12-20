import Link from 'next/link';
import { Explore } from '@/components/seo-links';
import { topics, topicPath } from '@/lib/topics';
import { pageLinks } from '@/i18n/urls';
import { absoluteUrl, SITE_NAME } from '@/lib/seo';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { resolveIcon } from '@/components/icon-resolver';
import { TrackableLink } from '@/components/trackable-link';
import {
  getToolsByCategory,
  TOOL_CATEGORIES,
  type ToolCategory,
} from '@/lib/registry';

export const metadata = {
  title: '所有工具',
  description: '按分类查找图片、文档、开发工具和趣味测评。',
  alternates: pageLinks(absoluteUrl('/tools/')),
  openGraph: { title: '所有工具', locale: 'zh_CN', siteName: SITE_NAME, url: absoluteUrl('/tools/') },
};

export default function ToolsPage() {
  const grouped = getToolsByCategory();

  return (
    <div className="container py-12">
      <div className="mb-10">
        <h1 className="text-3xl font-bold tracking-tight">所有工具</h1>
        <p className="mt-2 text-muted-foreground">
          点击任意工具即可在浏览器中本地运行，无需上传数据。
        </p>
      </div>

      <nav className="mb-8 flex flex-wrap gap-3">
        {topics.filter(t=>t.category).map(t=><Link key={t.slug} className="rounded-lg border px-3 py-2 text-sm hover:underline" href={topicPath(t)}>{t.title} →</Link>)}
      </nav>
      <Explore />
      {Object.entries(grouped).map(([key, tools]) => {
        if (tools.length === 0) return null;
        const category = TOOL_CATEGORIES[key as ToolCategory];
        return (
          <section key={key} id={key} className="mb-12 scroll-mt-24">
            <div className="mb-4">
              <h2 className="text-xl font-semibold">{category.label}</h2>
              <p className="text-sm text-muted-foreground">
                {category.description}
              </p>
            </div>
            <Separator className="mb-6" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {tools.map((tool) => {
                const Icon = resolveIcon(tool.icon);
                return (
                  <TrackableLink key={tool.id} href={`/tools/${tool.id}`} toolId={tool.id} category={tool.category}>
                    <Card className="h-full transition-all hover:border-primary/50 hover:shadow-md">
                      <CardHeader>
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                            <Icon className="h-5 w-5 text-primary" />
                          </div>
                          <div>
                            <CardTitle className="text-base">
                              {tool.name}
                            </CardTitle>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent>
                        <CardDescription>{tool.description}</CardDescription>
                      </CardContent>
                    </Card>
                  </TrackableLink>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
