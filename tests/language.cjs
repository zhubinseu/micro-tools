// Serve the static export locally. Exercise the actual inline script before hydration.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4190);
const key = 'bayaba.language';

async function run() {
  const html = fs.readFileSync('out/index.html', 'utf8');
  assert(html.split('</head>')[0].includes(key));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const errors = [];
  try {
    async function create(languages, blocked = false) {
      const page = await browser.newPage({ locale: 'en-US', viewport: { width: 375, height: 800 } });
      page.setDefaultTimeout(8000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (r) =>
        r
          .request()
          .url()
          .startsWith(origin + '/')
          ? r.continue()
          : r.abort(),
      );
      await page.addInitScript(
        ({ languages, blocked, key }) => {
          Object.defineProperty(navigator, 'languages', { value: languages });
          if (blocked)
            for (const action of ['getItem', 'setItem', 'removeItem']) {
              const original = Storage.prototype[action];
              Storage.prototype[action] = function (...args) {
                if (args[0] === key) throw new Error('blocked');
                return original.apply(this, args);
              };
            }
        },
        { languages, blocked, key },
      );
      return page;
    }
    async function open(page, path, expected = path) {
      await page.goto(origin + path, { waitUntil: 'commit' });
      await page.waitForURL(origin + expected, { waitUntil: 'load' });
      await page.locator('header').waitFor();
      assert.equal(
        await page.locator('html').getAttribute('lang'),
        expected.startsWith('/en/') ? 'en' : 'zh-CN',
      );
    }
    async function choose(page, label) {
      await page.getByRole('button', { name: /^(Language|选择语言)$/ }).click();
      await page.getByRole('menuitemradio', { name: label, exact: true }).click();
    }
    for (const [langs, path] of [
      [['zh-CN'], '/'],
      [['zh-Hant-TW'], '/'],
      [['ja', 'zh-HK', 'en'], '/'],
      [['en-GB', 'zh'], '/en/'],
      [['fr-FR'], '/en/'],
      [[], '/en/'],
    ]) {
      const page = await create(langs);
      await open(page, '/?src=lang#demo', path + '?src=lang#demo');
      assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), null);
      await page.close();
    }
    const page = await create(['en']);
    await open(page, '/tools/pdf-editor/?via=test#preview');
    await choose(page, '简体中文');
    await open(page, '/');
    await open(page, '/en/');
    await choose(page, '简体中文');
    await page.waitForURL(origin + '/');
    await choose(page, '自动（跟随浏览器）');
    await page.waitForURL(origin + '/en/');
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), null);
    await open(page, '/tools/pdf-editor/');
    await page.locator('header a[href="/"]').first().click();
    await page.waitForURL(origin + '/');
    await page.waitForTimeout(250);
    assert.equal(page.url(), origin + '/');
    await page.close();
    const blocked = await create(['en'], true);
    await open(blocked, '/', '/en/');
    await choose(blocked, '简体中文');
    await blocked.waitForURL(origin + '/');
    await open(blocked, '/tools/pdf-merge/?a=1#demo');
    await choose(blocked, 'English');
    await blocked.waitForURL(origin + '/en/tools/pdf-merge/?a=1#demo');
    assert.deepEqual(errors, []);
    console.log(
      'Entry languages, manual and automatic modes, deep links, internal navigation and blocked storage passed',
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
