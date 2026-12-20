import { Readability } from '@mozilla/readability';
import { DOMParser } from 'linkedom/worker';

// A detached parser never loads subresources or executes the supplied HTML.
// Only plain text crosses the Worker boundary or reaches React.
export function extractArticle(input: string) {
  const html = /<html[\s>]/i.test(input) ? input : '<html><body>' + input + '</body></html>';
  const doc = new DOMParser().parseFromString(html, 'text/html');
  if (doc.querySelectorAll('*').length > 18000) throw Error();
  for (const el of doc.querySelectorAll(
    'script,style,iframe,object,embed,noscript,template,svg,nav,footer,aside,form,[hidden],[aria-hidden="true"]',
  ))
    el.remove();
  const main = doc.querySelector('article,main,[role="main"]') as HTMLElement | null;
  const fallback = (main || doc.body)?.innerText || '';
  const heading = doc.querySelector('h1')?.textContent || doc.title || '';
  let article = null;
  try {
    article = new Readability(doc as unknown as Document, {
      charThreshold: 80,
      disableJSONLD: true,
      serializer: (n) => (n as HTMLElement).innerText,
    }).parse();
  } catch {
    /* use the semantic container for short or irregular documents */
  }
  const title = (article?.title || heading).trim().slice(0, 300);
  const lines = (article?.content || fallback)
    .split(/\r?\n/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (lines.length > 1 && lines[0] === title) lines.shift();
  const text = lines.join('\n\n');
  if (!text || text.length > 100000) throw Error();
  return { title, text };
}
