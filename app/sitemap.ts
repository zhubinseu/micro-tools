import type { MetadataRoute } from 'next';
import { TOOL_REGISTRY } from '@/lib/registry';
import { absoluteUrl, toolUrl } from '@/lib/seo';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: absoluteUrl('/') },
    { url: absoluteUrl('/tools/') },
    ...TOOL_REGISTRY.map(tool => ({ url: toolUrl(tool.id) })),
  ];
}
