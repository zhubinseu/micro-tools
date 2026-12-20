// Serve the local build entirely through Playwright. No network requests leave this test.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const fs = require('node:fs');
const site = 'https://bayaba.top';
async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const context = await browser.newContext({ userAgent: 'Test browser', serviceWorkers: 'block' });
    const requests = [];
    await context.route('**/*', (r) => {
      const u = new URL(r.request().url());
      if (!['bayaba.top', 'preview.pages.dev'].includes(u.hostname)) {
        if (['www.googletagmanager.com', 'hm.baidu.com'].includes(u.hostname)) requests.push(u.hostname);
        return r.abort();
      }
      const path =
        'out' + decodeURIComponent(u.pathname) + (u.pathname.endsWith('/') ? 'index.html' : '');
      if (path.includes('..') || !fs.existsSync(path)) return r.abort();
      return r.fulfill({ path });
    });
    const p = await context.newPage();
    p.setDefaultTimeout(10000);
    const open = async (url) => {
      await p.goto(url, { waitUntil: 'networkidle' });
    };
    const events = () =>
      p.evaluate(() =>
        Array.from(window.dataLayer || [], (args) => Array.from(args)).filter((e) => e[0] === 'event'),
      );
    const names = async () => (await events()).map((e) => e[1]);
    await open(site + '/');
    assert.equal(requests.length, 0, 'WebDriver excluded');
    // Mock the visitor profile in the isolated, network-free fixture only.
    await p.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { value: false }));
    await open('https://preview.pages.dev/');
    assert.equal(requests.length, 0, 'preview excluded');
    await open(site + '/tools/html-preview/');
    assert.equal(requests.length, 2);
    assert(!(await names()).includes('human_visit'));
    await p.locator('main textarea').fill('<p>private-value</p>');
    await p.waitForTimeout(600);
    for (const name of ['human_visit', 'effective_visit', 'real_tool_use', 'tool_success']) {
      assert.equal((await names()).filter((e) => e === name).length, 1, name);
      assert(await p.evaluate((name) => window._hmt.some((e) => e[2] === name), name));
    }
    assert(!(await names()).includes('return_visit'));
    await p.locator('main textarea').fill('private-value-2');
    await p.waitForTimeout(500);
    assert.equal((await names()).filter((e) => e === 'tool_success').length, 1);
    assert(!JSON.stringify(await events()).includes('private-value'));
    assert(!(await p.evaluate(() => localStorage.getItem('bayaba.visit.v1').includes('private-value'))));
    await open(site + '/en/tools/html-preview/');
    await p.locator('main textarea').fill('again');
    await p.waitForTimeout(600);
    assert(!(await names()).includes('real_tool_use'));
    await open(site + '/tools/image-compressor/');
    await p.locator('main [data-sample]').click();
    await p.waitForFunction(() => window.dataLayer.some((e) => e[1] === 'tool_completed'));
    assert(!(await names()).includes('real_tool_use'));
    assert(!(await names()).includes('tool_success'));
    await open(site + '/tools/image-compressor/');
    // A file path uses the browser's native picker. Buffer fixtures dispatch synthetic changes.
    const tmp = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'visit-'));
    try {
      const path = tmp + '/private-photo.png';
      await p.screenshot({ path, clip: { x: 0, y: 0, width: 80, height: 80 } });
      await p.locator('main input[type=file]').first().setInputFiles(path);
      await p.waitForFunction(() => window.dataLayer.some((e) => e[1] === 'tool_success'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
    assert((await names()).includes('real_tool_use'));
    assert(!(await names()).includes('human_visit'));
    assert(!JSON.stringify(await events()).includes('private-photo'));
    console.log('Host, automation, sample, privacy, bilingual session and provider checks passed');
    await p.evaluate(() => {
      const key = 'bayaba.visit.v1';
      const old = JSON.parse(localStorage.getItem(key));
      old.last -= 31 * 60000;
      localStorage.setItem(key, JSON.stringify(old));
    });
    await open(site + '/tools/html-preview/');
    await p.locator('main textarea').fill('return');
    assert((await names()).includes('return_visit'));
    await p.locator('footer summary').click();
    const count = requests.length;
    await Promise.all([
      p.waitForEvent('load'),
      p.getByRole('button', { name: '排除此浏览器的访问统计' }).click(),
    ]);
    await p.waitForTimeout(600);
    assert.equal(requests.length, count);
    assert.equal(await p.evaluate(() => localStorage.getItem('bayaba.visit.v1')), null);
    await p.evaluate(() => localStorage.removeItem('bayaba.analytics.off'));
    await open(site + '/');
    await p.evaluate(() => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })));
    await p.waitForTimeout(5200);
    assert(!(await names()).includes('human_visit'));
    await p.mouse.click(3, 160);
    assert((await names()).includes('human_visit'));
    assert(!(await names()).includes('effective_visit'));
    await p.waitForFunction(() => window.dataLayer.some((e) => e[1] === 'effective_visit'));
    assert(!(await names()).includes('real_tool_use'));
    console.log('Return, opt-out, trusted interaction and foreground time checks passed');
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
