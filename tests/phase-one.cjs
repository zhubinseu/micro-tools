// Run against the static export served on localhost. See docs/phase-one.md.
const { chromium } = require('playwright');
const { unzipSync } = require('fflate');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const origin = 'http://127.0.0.1:4190';

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1366, height: 900 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(6500);
    // Do not send test traffic to analytics or ad networks.
    await page.route('**/*', r => r.request().url().startsWith(origin) ? r.continue() : r.abort());
    const open = async (path = '/') => {
      await page.goto(origin + path, { waitUntil: 'networkidle' });
      assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), 'https://bayaba.top' + path);
    };
    const button = name => page.getByRole('button', { name, exact: true });
    const checkWidth = async () => assert(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth), 'horizontal overflow at ' + page.url());
    async function download(name) {
      const [file] = await Promise.all([page.waitForEvent('download'), button(name).click()]);
      return unzipSync(await fs.readFile(await file.path()));
    }

    await open();
    if (process.env.CAPTURE) await page.screenshot({ path: '../home.png' });
    await button('搜索工具').click();
    const search = page.getByRole('combobox');
    for (const [q, expected] of Object.entries({
      '图片压缩': '图片压缩', '照片压缩': '图片压缩', 'JPG 转 PNG': '图片压缩',
      'image': '图片压缩', 'tpys': '图片压缩', '200KB': '图片压缩',
      '图标提取器': '图标提取', '抠图': '图标提取', '字数统计': '字数统计',
      'JSON': 'JSON 格式化', 'Markdown': 'Markdown 编辑器',
    })) {
      await search.fill(q);
      await page.getByRole('option').first().getByText(expected).first().waitFor();
    }
    await search.fill('query-never-sent');
    await page.getByText(/未找到与/).waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+k');
    await search.fill('{"test":"privateJSON"}');
    await page.getByText('使用 JSON 格式化工具处理').click();
    await page.waitForURL('**/tools/json-formatter/');
    await page.waitForFunction(() => document.querySelector('textarea')?.value.includes('privateJSON'));
    assert(!page.url().includes('privateJSON'));
    assert(!await page.evaluate(() => JSON.stringify(window.dataLayer ?? []).includes('privateJSON')));
    console.log('Search and JSON passed');
    await open('/tools/icon-extractor/');
    await button('试用 12 个图标的示例图').click();
    const zipButton = '打包下载 PNG 图标 ZIP';
    await button(zipButton).waitFor();
    const icons = await download(zipButton);
    assert.equal(Object.keys(icons).length, 12);
    const icon = Object.values(icons)[0];
    assert.equal(icon[0], 137);
    await page.getByRole('spinbutton', { name: '宽' }).fill('320');
    await page.waitForFunction(() => document.body.innerText.includes('识别到 6 个图标'));
    await button('选中整图').click();
    await button(zipButton).waitFor();
    assert.equal(Object.keys(await download(zipButton)).length, 12);
    console.log('Icon sample, bounds and archive passed');

    await open('/tools/image-compressor/');
    const fixture = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 640; c.height = 480;
      const ctx = c.getContext('2d');
      const pixels = ctx.createImageData(c.width, c.height);
      let seed = 1234;
      for (let i = 0; i < pixels.data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        pixels.data[i] = i % 4 === 3 ? 255 : seed >>> 24;
      }
      ctx.putImageData(pixels, 0, 0);
      return c.toDataURL().split(',')[1];
    });
    const input = page.locator('input[type=file]');
    const noise = { name: 'fixture.png', mimeType: 'image/png', buffer: Buffer.from(fixture, 'base64') };
    const small = { ...noise, buffer: Buffer.from(icon) };
    const output = page.getByRole('region', { name: '输出面板' });
    await button('200 KB').click();
    await input.setInputFiles([noise, small]);
    await output.getByText('达标 2/2 ZIP').waitFor();
    const imageButton = '下载符合条件的图片 ZIP';
    const images = Object.values(await download(imageButton));
    assert.equal(images.length, 2);
    assert(images.every(data => data.length <= 200000 && data[0] === 255));
    await page.getByRole('radio', { name: /^PNG/ }).click();
    await output.getByText('达标 1/2 ZIP').waitFor();
    assert.deepEqual(Buffer.from(Object.values(await download(imageButton))[0]), small.buffer);
    await page.getByRole('checkbox').check();
    await output.getByText('达标 2/2 ZIP').waitFor();
    const pngs = Object.values(await download(imageButton));
    assert(pngs.length === 2 && pngs.every(data => data.length <= 200000 && data[0] === 137));
    await page.getByLabel('自定义大小上限（KB）').fill('0');
    await page.getByRole('alert').filter({ hasText: '请输入' }).waitFor();
    assert.equal(await button(imageButton).count(), 0);
    await button('手动调节').click();
    await button(imageButton).waitFor();
    await page.setViewportSize({ width: 375, height: 812 });
    await checkWidth();
    await button('清空输入').click();
    await output.getByText(/添加图片后/).waitFor();
    console.log('Target size, mixed batch, PNG, custom validation and clear passed');
    await open();
    await checkWidth();
    if (process.env.CAPTURE) await page.screenshot({ path: '../mobile.png' });
    await page.getByRole('heading',{ name:'最近打开' }).waitFor();
    await button('清空记录').click();
    await page.getByRole('heading',{ name:'最近打开' }).waitFor({ state: 'hidden' });
    await button('搜索工具').click();
    await search.fill('字数统计');
    if (process.env.CAPTURE) await page.screenshot({ path: "../search.png" });
    await page.getByRole('option').first().click();
    await page.waitForURL('**/tools/word-counter/');
    assert.deepEqual(errors, []);
    console.log('Mobile, history and navigation passed');
  } finally {
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
