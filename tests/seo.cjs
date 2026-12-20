// Run after build. No external network or analytics account needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require('playwright');
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4190);
const urls = [...fs.readFileSync('out/sitemap.xml', 'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map(
  (m) => new URL(m[1]).pathname,
);
const pages = new Set(urls);
assert.equal(urls.length, pages.size);
const titles = new Set();
const seen = new Set(['/', '/en/']);
const graph = new Map();
let help = 0;
for (const path of pages) {
  const html = fs
    .readFileSync('out' + path + 'index.html', 'utf8')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
  const title = html.match(/<title>(.*?)<\/title>/)?.[1];
  assert(title && !titles.has(title), path + ' duplicate or missing title ' + title);
  titles.add(title);
  assert(html.match(/<meta name="description" content="[^"]+"/), path);
  assert.equal((html.match(/<h1\b/g) || []).length, 1, path);
  const links = [...html.matchAll(/<a\b[^>]*\shref="(\/[^"]*)"/g)].map((m) =>
    new URL(m[1], origin).pathname.replace(/\/?$/, '/'),
  );
  for (const link of links) assert(pages.has(link), path + ' → ' + link);
  graph.set(path, links);
  if (html.includes('data-tool-help')) {
    assert(html.includes('<details') && html.includes('<ol'), path);
    help++;
  }
  if (/^\/(en\/)?(categories|solutions|guides)\//.test(path)) {
    assert(
      links.some((l) => /^\/(en\/)?tools\/[^/]+\/$/.test(l)),
      path,
    );
  }
}
for (const path of seen) for (const link of graph.get(path)) seen.add(link);
assert.deepEqual(
  [...pages].filter((path) => !seen.has(path)),
  [],
);
assert(help >= 20);
console.log(pages.size, 'reachable static pages with unique titles, help blocks', help);
async function check() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const p = await browser.newPage({ viewport: { width: 375, height: 812 } });
    await p.route('**/*', (r) =>
      r
        .request()
        .url()
        .startsWith(origin + '/')
        ? r.continue()
        : r.abort(),
    );
    for (const prefix of ['', '/en']) {
      await p.goto(origin + prefix + '/guides/split-a3-pdf/', { waitUntil: 'networkidle' });
      await p.evaluate(() => {
        window.events = [];
        window.gtag = (...args) => window.events.push(args);
      });
      const target = prefix + '/tools/pdf-a3-to-a4/';
      await p.locator('article a[href="' + target + '"]').click();
      await p.waitForURL(origin + target);
      assert(
        await p.evaluate(() =>
          window.events.some(
            ([, name, data]) =>
              name === 'topic_tool_clicked' &&
              data.source === 'split-a3-pdf' &&
              data.label === 'pdf-a3-to-a4',
          ),
        ),
      );
      await p.locator('[data-tool-help] summary').click();
      assert(await p.locator('[data-tool-help] details p').isVisible());
    }
    console.log('Guide navigation, events and FAQ passed');
  } finally {
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
