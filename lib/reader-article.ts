import { Readability } from '@mozilla/readability';
import { DOMParser } from 'linkedom/worker';

export type ExtractionMode = 'auto' | 'standard' | 'full';
export type Article = {
  title: string;
  text: string;
  method: 'site' | 'structured' | 'standard' | 'density' | 'full';
  score: number;
};
const max = 3000000;
const charset = /charset\s*=\s*["']?\s*([\w-]+)/i;
export function decodeArticle(data: Uint8Array, mime = '') {
  if (data.length > max) throw Error('large');
  const head = new TextDecoder().decode(data.subarray(0, 8192));
  const meta = head.match(/<meta\b[^>]*charset\s*=[^>]*>/i)?.[0];
  const labels = [mime.match(charset)?.[1], meta?.match(charset)?.[1]];
  const bom =
    data[0] === 255 && data[1] === 254
      ? 'utf-16le'
      : data[0] === 254 && data[1] === 255
        ? 'utf-16be'
        : 'utf-8';
  for (const label of new Set([bom, ...labels, 'gb18030'])) {
    if (!label) continue;
    try {
      const text = new TextDecoder(/^gb(2312|k)$/i.test(label) ? 'gb18030' : label, {
        fatal: true,
      }).decode(data);
      if (!text.includes('\0') && !text.includes('\ufffd')) return text;
    } catch {
      /* try another declared encoding */
    }
  }
  throw Error('encoding');
}
const rules = [
  '#js_content',
  '.RichText.ztext',
  '.show-content',
  '#artibody',
  '#article_content',
  '#ContentBody',
  '.detail-content',
  '.article-content',
  '.post_body',
  '#articleContent',
  '#articleBody',
  '.article-wap',
  '.article-detail-content',
  '.article-detail',
  '.detail_content',
  '.article-main',
  '.article__content',
  '.rich_media_content',
  '.post-content-body',
  '.Post-RichTextContainer',
  '.syl-article-base',
  '.qq_conent',
  '#chan_newsDetail',
  '#cnblogs_post_body',
  '.article-entry',
  '.wp-block-post-content',
  '.post__content',
  'article section[data-field="body"]',
  'article[data-testid="story"]',
  '.body.markup',
  '.mw-parser-output',
  'article .content',
  '#content_views',
  '.markdown-body',
  '.entry-content',
  '.post-content',
  '.theme-default-content',
  '.available-content',
  '.article-body',
  '[itemprop="articleBody"]',
  '[data-testid="article-body"]',
];
const noise =
  'script,style,iframe,object,embed,noscript,template,svg,nav,footer,aside,form,[hidden],[aria-hidden="true"],[role="navigation"],button,.advertisement,.ads,.related-posts,.recommend,.comments,#comments,.share-buttons';
function parse(html: string) {
  const doc = new DOMParser().parseFromString(
    /<html[\s>]/i.test(html) ? html : '<html><body>' + html + '</body></html>',
    'text/html',
  ) as unknown as Document;
  if (doc.querySelectorAll('*').length > 30000) throw Error('large');
  return doc;
}
function clean(doc: Document) {
  for (const node of doc.querySelectorAll(noise)) node.remove();
  for (const node of doc.querySelectorAll('[style]'))
    if (/(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(node.getAttribute('style') || ''))
      node.remove();
  for (const br of doc.querySelectorAll('br')) br.replaceWith('\n');
}
function strength(text: string) {
  return text.replace(/[\s\p{P}]/gu, '').length;
}
const gate =
  /^(?:环境异常|当前环境异常|访问过于频繁|验证后继续|安全验证|请先登录|登录后(?:查看|阅读)|请登录后|请完成安全验证|请进行验证|访问受限|access denied|just a moment|sign in to (?:continue|read)|verify (?:that )?you are human)/i;
const loading =
  /^(?:loading[.…\s]*|请开启javascript.*|正在加载[.…\s]*|please enable javascript.*|you need to enable javascript.*)$/i;
function candidate(raw: string, title: string, method: Article['method'], links = 0): Article | null {
  const lines = raw
    .split(/\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (lines[0] === title) lines.shift();
  const text = lines.join('\n\n');
  if (!text || gate.test(text) || loading.test(text) || text.length > 100000) return null;
  const length = strength(text);
  const punctuation = (text.match(/[。！？.!?，,；;]/g) || []).length;
  const paragraphs = lines.filter((s) => s.length >= 18).length;
  const duplicate = 1 - new Set(lines).size / lines.length;
  const linkRatio = Math.min(1, links / text.length);
  const quality =
    Math.min(25, length / 24) +
    Math.min(20, paragraphs * 5) +
    Math.min(15, punctuation * 2) +
    15 * (1 - linkRatio) +
    10 * (title ? 1 : 0.5) +
    10 * (1 - duplicate) +
    5;
  const short = length >= 30 && punctuation >= 2 && lines.length <= 4 ? 12 : 0;
  const score = Math.max(
    0,
    Math.min(
      100,
      Math.round(quality + short - duplicate * 25 - linkRatio * 45 - (text.includes('\ufffd') ? 35 : 0)),
    ),
  );
  return { title, text, method, score };
}

// Inspect inert JSON records only. Never evaluate scripts or treat short descriptions as bodies.
function structured(doc: Document, title: string, add: (a: Article | null) => void) {
  let budget = 12000,
    left = 8;
  for (const script of Array.from(doc.querySelectorAll('script')).slice(0, 160)) {
    const data = script.textContent?.trim() || '';
    if (!data || data.length > 1800000 || budget <= 0) continue;
    const json = data
      .replace(/^(?:window\.)?__(?:INITIAL_STATE|NUXT|NEXT_DATA)__\s*=\s*/, '')
      .replace(/;$/, '');
    if (!/^[\[{]/.test(json)) continue;
    let root: unknown;
    try {
      root = JSON.parse(json);
    } catch {
      continue;
    }
    // Nuxt payloads can reference other entries by index.
    const resolve = (v: unknown) =>
      Array.isArray(root) && script.id === '__NUXT_DATA__' && typeof v === 'number' ? root[v] : v;
    function visit(v: unknown, depth: number, context: boolean) {
      if (!v || typeof v !== 'object' || depth > 14 || budget <= 0 || !left) return;
      budget--;
      const obj = v as Record<string, unknown>;
      if (
        obj.isAccessibleForFree === false ||
        obj.isAccessibleForFree === 'False' ||
        obj.isPaywalled === true
      )
        return;
      const name = resolve(obj.headline ?? obj.title);
      const body = resolve(
        obj.articleBody ??
          obj.articleContent ??
          obj.contentHtml ??
          (context || name ? (obj.content ?? obj.body) : undefined),
      );
      if (typeof body === 'string' && body.length >= 20 && body.length <= 300000) {
        left--;
        let raw = body;
        if (/<\/?[a-z][^>]*>/i.test(body)) {
          try {
            const part = parse(body);
            clean(part);
            raw = part.body.innerText;
          } catch {
            return;
          }
        }
        add(candidate(raw, typeof name === 'string' ? name.slice(0, 300) : title, 'structured'));
      }
      for (const key of Object.keys(obj)) {
        if (!left || budget <= 0) break;
        if (!/comment|recommend|related|sidebar|advert|suggest/i.test(key))
          visit(obj[key], depth + 1, /article|post|story|news|detail/i.test(key));
      }
    }
    visit(root, 0, false);
  }
}
export function extractArticle(input: string, mode: ExtractionMode = 'auto'): Article {
  const doc = parse(input);
  const title = (
    doc.querySelector('meta[property="og:title"]')?.getAttribute('content') ||
    doc.querySelector('h1')?.textContent ||
    doc.title ||
    ''
  )
    .trim()
    .slice(0, 300);
  const dynamic = !!doc.querySelector('script[src],#__next,#__nuxt,#root,#app');
  const locked =
    gate.test(title) ||
    !!doc.querySelector('input[type=password],.paywall,[data-paywall]') ||
    /"isAccessibleForFree"\s*:\s*"?false/i.test(input);
  const candidates: Article[] = [];
  const add = (a: Article | null) => {
    if (a) candidates.push(a);
  };
  if (mode === 'auto' && !locked) structured(doc, title, add);
  clean(doc);
  const body = doc.body;
  const visible = body.innerText.trim();
  if (locked && (visible.length < 120 || gate.test(visible) || gate.test(title)))
    throw Error('restricted');
  if (visible.length < 200 && gate.test(visible)) throw Error('restricted');
  if (!candidates.length && loading.test(visible)) throw Error('dynamic');
  function read(node: HTMLElement, method: Article['method']) {
    const raw = node.innerText;
    let links = 0;
    for (const a of node.querySelectorAll('a')) links += a.textContent?.length || 0;
    add(candidate(raw, title, method, links));
  }
  const pageLinks = Array.from(body.querySelectorAll('a')).reduce(
    (n, a) => n + (a.textContent?.length || 0),
    0,
  );
  if (mode === 'full') read(body, 'full');
  if (mode === 'auto') {
    for (const node of Array.from(doc.querySelectorAll<HTMLElement>(rules.join(','))).slice(0, 12))
      read(node, 'site');
    // Aggregate meaningful paragraphs into containers. Bounded ancestry avoids repeated full-tree scans.
    const weight = new Map<HTMLElement, number>();
    for (const p of doc.querySelectorAll<HTMLElement>('p,blockquote,pre,li')) {
      const t = p.innerText.trim();
      if (t.length < 12 || p.closest('a')) continue;
      const n = Math.min(500, t.length) + 15 * (t.match(/[。！？.!?]/g)?.length || 0);
      let parent = p.parentElement;
      for (let i = 0; parent && parent !== body && i < 4; i++, parent = parent.parentElement)
        weight.set(parent, (weight.get(parent) || 0) + n / (1 + i * 0.25));
    }
    for (const node of doc.querySelectorAll<HTMLElement>('main,article,[role=main]'))
      if (!weight.has(node)) weight.set(node, 1);
    for (const [node] of [...weight].sort((a, b) => b[1] - a[1]).slice(0, 6)) read(node, 'density');
  }
  if (mode !== 'full') {
    try {
      const article = new Readability(doc as Document, {
        charThreshold: 80,
        disableJSONLD: true,
        serializer: (n) => (n as HTMLElement).innerText,
      }).parse();
      if (article?.content) add(candidate(article.content, title || article.title || '', 'standard'));
    } catch {
      /* retain independent candidates */
    }
  }
  const rank = (c: Article) =>
    c.score +
    Math.log2(1 + c.text.length) * 3 +
    { site: 8, structured: 5, standard: 3, density: 0, full: -12 }[c.method];
  let best = candidates.sort((a, b) => rank(b) - rank(a))[0];
  if (mode === 'auto' && (!best || best.score < 60) && visible.length <= 100000) {
    const fallback = candidate(visible, title, 'full', pageLinks);
    if (fallback && (!best || rank(fallback) > rank(best) + 5)) best = fallback;
  }
  if (!best) {
    if (visible.length > 100000) throw Error('large');
    if (locked) throw Error('restricted');
    throw Error(dynamic && visible.length < 180 ? 'dynamic' : 'empty');
  }
  return best;
}
