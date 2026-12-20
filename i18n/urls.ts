export function pageLinks(canonical: string) {
  const url = new URL(canonical);
  const path = url.pathname.replace(/^\/en\//, '/');
  const zh = url.origin + path;
  return { canonical, languages: { 'zh-CN': zh, en: url.origin + '/en' + path, 'x-default': zh } };
}
