// After npm run build. Uses only a disposable local D1 database and local static assets.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { Miniflare } = require('miniflare');
const { buildSync } = require('esbuild');
const { chromium } = require('playwright');
const key = crypto.randomUUID();
const url = 'https://bayaba.top/api/audience';
const script = buildSync({
  stdin: {
    contents:
      "import {onRequest} from './functions/api/audience';export default {fetch(request,env){return onRequest({request,env})}}",
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'esm',
  write: false,
}).outputFiles[0].text;
const mf = new Miniflare({
  modules: true,
  script,
  d1Databases: ['AUDIENCE_DB'],
  bindings: { DASHBOARD_KEY: key },
  compatibilityDate: '2024-07-01',
});
async function test() {
  const db = await mf.getD1Database('AUDIENCE_DB');
  const read = (days = 7, token = key) =>
    mf.dispatchFetch(url + '?days=' + days, { headers: { authorization: 'Bearer ' + token } });
  assert.equal((await read()).status, 503);
  const schema = fs
    .readFileSync('migrations/0001_audience.sql', 'utf8')
    .replace(/^--.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  for (const stmt of schema.split(/; (?=CREATE)/)) await db.prepare(stmt).run();
  assert.equal((await read(7, 'wrong')).status, 401);
  assert.equal((await read(99)).status, 400);
  const first = await (await read()).json();
  assert.equal(first.total.visitors, 0);
  assert.deepEqual(first.extractions, []);
  await db
    .prepare('CREATE TABLE reader_extractions(day INTEGER,mode TEXT,outcome TEXT,n INTEGER)')
    .run();
  await db
    .prepare("INSERT INTO reader_extractions VALUES (?, 'auto','high',3),(?, 'auto','high',2)")
    .bind(first.today, first.today - 2)
    .run();
  assert.deepEqual((await (await read(1)).json()).extractions, [
    { mode: 'auto', outcome: 'high', n: 3 },
  ]);
  assert.deepEqual((await (await read(7)).json()).extractions, [
    { mode: 'auto', outcome: 'high', n: 5 },
  ]);
  const id = crypto.randomUUID();
  const post = (data = {}, origin = 'https://bayaba.top') =>
    mf.dispatchFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin, 'Sec-Fetch-Site': 'same-origin' },
      body: JSON.stringify({
        id,
        source: 'google',
        active: true,
        tool: 'image-compressor',
        success: true,
        ...data,
      }),
    });
  assert.equal((await post({}, 'https://other.invalid')).status, 403);
  assert.equal((await post({ tool: 'invalid' })).status, 400);
  assert.equal((await post()).status, 204);
  await post({ success: false });
  await post({ tool: 'pdf-merge', success: false });
  await post({ id: crypto.randomUUID(), tool: '', source: 'direct', active: false, success: false });
  for (const days of [1, 7])
    await db
      .prepare("INSERT INTO audience VALUES(?,?,'','google',1,0,1,1)")
      .bind(first.today - days, days === 7 ? id : crypto.randomUUID())
      .run();
  const report = await (await read(30)).json();
  assert.deepEqual(report.total, { visitors: 3, engaged: 2, users: 1, completed: 1 });
  assert.equal(report.live, 2);
  assert.equal(report.ranking.length, 2);
  assert.equal(report.cohorts.find((c) => c.gap === 7).retained, 1);
  assert.equal(
    report.channels.reduce((n, c) => n + c.visitors, 0),
    3,
  );
  assert(!JSON.stringify(report).includes(id));
  console.log(
    'D1 access control, validation, deduplication, activity, first source and retention passed',
  );
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const p = await browser.newPage({
      userAgent: 'Local test browser',
      viewport: { width: 1366, height: 920 },
    });
    p.setDefaultTimeout(7000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    let stored = 0;
    await p.route('**/*', async (r) => {
      const req = r.request(),
        u = new URL(req.url());
      if (u.origin !== 'https://bayaba.top') return r.abort();
      if (u.pathname === '/api/audience') {
        const response = await mf.dispatchFetch(u.href, {
          method: req.method(),
          headers: await req.allHeaders(),
          body: req.postData() ?? undefined,
        });
        if (req.method() === 'POST') {
          assert.equal(response.status, 204, JSON.stringify(await req.allHeaders()));
          assert(!req.postData().includes('private-input'));
          stored++;
        }
        return r.fulfill({
          status: response.status,
          body: await response.text(),
          contentType: 'application/json',
        });
      }
      const path =
        'out' + decodeURIComponent(u.pathname) + (u.pathname.endsWith('/') ? 'index.html' : '');
      if (path.includes('..') || !fs.existsSync(path)) return r.abort();
      return r.fulfill({ path });
    });
    const page = 'https://bayaba.top/admin/analytics/';
    await p.goto(page + '?demo=1');
    await p.getByText('实时活跃').waitFor();
    const button = (name) => p.getByRole('button', { name, exact: true });
    await button('近30天').click();
    await p.getByText('21,400').first().waitFor();
    if (process.env.CAPTURE) await p.screenshot({ path: '../dash.png', fullPage: true });
    await p.getByRole('button', { name: /成功使用人数/ }).click();
    await p.getByText('成功使用人数趋势').waitFor();
    const [csv] = await Promise.all([p.waitForEvent('download'), button('导出 CSV').click()]);
    assert.equal(fs.readFileSync(await csv.path(), 'utf8').split('\n').length, 31);
    await p.setViewportSize({ width: 375, height: 812 });
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await button('退出演示').click();
    await p.getByLabel('访问密钥').fill(key);
    await button('进入看板').click();
    await p.getByText('实时活跃').waitFor();
    assert.equal(await p.locator('tbody tr').count(), 2);
    assert(!(await p.content()).includes(key));
    await button('退出').click();
    await p.getByLabel('访问密钥').waitFor();
    assert.deepEqual(errors, []);
    assert.equal(stored, 0);
    // Fully intercepted first-party fixture. No analytics or asset requests go online.
    await p.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { value: false }));
    await p.goto('https://bayaba.top/tools/html-preview/', { waitUntil: 'networkidle' });
    await p.locator('main textarea').fill('private-input');
    await p.waitForTimeout(1100);
    assert(stored >= 2);
    const actual = await (await read(1)).json();
    assert(actual.ranking.some((t) => t.tool === 'html-preview' && t.completed === 1));
    console.log('Visitor input through Pages to D1 verified');
    console.log('Demo, CSV, mobile, real login, D1 data and logout passed');
  } finally {
    await browser.close();
  }
}
test()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => mf.dispose());
