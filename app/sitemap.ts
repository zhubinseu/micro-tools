import { topics, topicPath } from '@/lib/topics';
import type { MetadataRoute } from 'next';
import { TOOL_REGISTRY } from '@/lib/registry';
import { absoluteUrl, toolUrl } from '@/lib/seo';
import { pageLinks } from '@/i18n/urls';

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = [
    ...topics.map((t) => absoluteUrl(topicPath(t))),
    absoluteUrl('/'),
    absoluteUrl('/tools/'),
    ...TOOL_REGISTRY.map((tool) => toolUrl(tool.id)),
  ];
  return pages.flatMap((zh) => {
    const { languages } = pageLinks(zh);
    return [zh, languages.en].map((url) => ({ url, alternates: { languages } }));
  });
}
