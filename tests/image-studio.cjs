// Serve out/ on localhost:4190. See docs/image-studio.md.
const { chromium } = require('playwright');
const { PDFDocument } = require('pdf-lib');
const { unzipSync } = require('fflate');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:4190';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1366, height: 980 } });
    const errors = [],
      requests = [];
    page.setDefaultTimeout(6500);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (r) => {
      const req = r.request();
      if (req.method() !== 'GET' || req.url().includes('secret')) requests.push(req.url());
      return req.url().startsWith(origin) ? r.continue() : r.abort();
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const click = (name) => button(name).click();
    const preview = page.locator('canvas[aria-label="处理结果预览"]');
    const input = page.locator('input[type=file]');
    const open = async (slug) => {
      await page.goto(origin + '/tools/' + slug + '/', { waitUntil: 'networkidle' });
      await preview.waitFor();
      assert.equal(
        await page.locator('link[rel=canonical]').getAttribute('href'),
        'https://bayaba.top/tools/' + slug + '/',
      );
      if (process.env.CAPTURE)
        await page.screenshot({ path: '../' + slug + page.viewportSize().width + '.png' });
    };
    async function get(name) {
      const [file] = await Promise.all([page.waitForEvent('download'), click(name)]);
      return fs.readFile(await file.path());
    }
    async function inspect(buffer) {
      return page.evaluate(async (base64) => {
        const bits = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const img = await createImageBitmap(new Blob([bits]));
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        const pixel = (x, y) => Array.from(g.getImageData(x, y, 1, 1).data);
        return {
          size: [c.width, c.height],
          corner: pixel(0, 0),
          center: pixel(Math.floor(c.width / 2), Math.floor(c.height / 2)),
          end: pixel(c.width - 1, c.height - 1),
        };
      }, Buffer.from(buffer).toString('base64'));
    }
    const fill = (name, v) => page.getByLabel(name, { exact: true }).fill(String(v));
    const upload = async (files) => {
      await input.setInputFiles(files);
      await page.getByText('示例图', { exact: true }).waitFor({ state: 'hidden' });
      await page.locator('fieldset:not([disabled])').waitFor();
    };
    await page.goto(origin, { waitUntil: 'networkidle' });
    await click('搜索工具');
    for (const [q, match] of Object.entries({
      证件照: '证件照制作',
      一寸: '证件照制作',
      裁剪: '图片裁剪',
      拼图: '图片拼接',
      图片水印: '图片加水印',
      'jpg 转 pdf': '图片转 PDF',
      切图: '批量切图',
    })) {
      await page.getByRole('combobox').fill(q);
      await page.getByRole('option').first().getByText(match).first().waitFor();
    }
    const sample = async (w, h, color) => {
      const b64 = await page.evaluate(
        ([w, h, color]) => {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const g = c.getContext('2d');
          g.fillStyle = color;
          g.fillRect(0, 0, w, h);
          g.fillStyle = color === 'transparent' ? '#000000' : '#112233';
          g.fillRect(Math.floor(w * 0.25), Math.floor(h * 0.25), Math.ceil(w * 0.5), Math.ceil(h * 0.5));
          return c.toDataURL().split(',')[1];
        },
        [w, h, color],
      );
      return { name: 'secret-' + w + '.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
    };
    const a = await sample(301, 421, '#ccddff'),
      b = await sample(201, 111, '#ff0000');
    await open('id-photo');
    await fill('单张上限 (KB)', 50);
    const jpg = await get('下载证件照');
    assert(jpg.length <= 50000);
    assert.deepEqual((await inspect(jpg)).size, [295, 413]);
    assert.equal(jpg.readUInt16BE(14), 300);
    assert.equal(jpg.readUInt16BE(16), 300);
    const sheet = await get('下载 6 寸排版 · 10 张 JPG');
    assert.deepEqual((await inspect(sheet)).size, [1800, 1200]);
    assert.equal(sheet.readUInt16BE(14), 300);
    await fill('单张上限 (KB)', 1);
    await click('下载证件照');
    await page
      .getByRole('alert')
      .getByText(/无法达到/)
      .waitFor();
    await fill('单张上限 (KB)', -2);
    assert(await button('下载证件照').isDisabled());
    await upload([a]);
    await click('PNG');
    await click('红底');
    await click('二寸');
    const red = await inspect(await get('下载证件照'));
    assert.deepEqual(red.size, [413, 579]);
    assert.deepEqual(red.corner, [216, 41, 53, 255]);
    assert.deepEqual(red.center, [17, 34, 51, 255]);
    await upload([await sample(300, 420, 'transparent')]);
    await click('白底');
    const alpha = await inspect(await get('下载证件照'));
    assert.deepEqual(alpha.corner, [255, 255, 255, 255]);
    assert.deepEqual(alpha.center, [0, 0, 0, 255]);
    await click('自定义');
    await fill('宽度 (px)', 300);
    await fill('高度 (px)', 400);
    assert.deepEqual((await inspect(await get('下载证件照'))).size, [300, 400]);
    await fill('宽度 (px)', 0);
    assert(await button('下载证件照').isDisabled());
    await click('一寸');
    await preview.waitFor();
    await click('清空');
    assert(await button('下载证件照').isDisabled());
    await input.setInputFiles({
      name: 'broken.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('broken'),
    });
    await page.getByText(/图片无法读取/).waitFor();
    console.log('ID photo: dimensions, KB, DPI, sheet, connected background, input errors');
    await open('image-split');
    await upload([a]);
    const tiles = Object.values(unzipSync(await get('打包下载 ZIP')));
    assert.equal(tiles.length, 9);
    const info = await Promise.all(tiles.map(inspect));
    assert.equal(
      info.reduce((sum, i) => sum + i.size[0] * i.size[1], 0),
      301 * 421,
    );
    assert.deepEqual(info[4].center, [17, 34, 51, 255]);
    await fill('行数', 11);
    assert(await button('打包下载 ZIP').isDisabled());
    await open('image-stitch');
    await upload([a, b]);
    await click('上移第2张');
    let result = await inspect(await get('下载图片'));
    assert.deepEqual(result.size, [201, 111 + Math.round((421 * 201) / 301)]);
    assert.deepEqual(result.corner, [255, 0, 0, 255]);
    await click('横向长图');
    assert.deepEqual((await inspect(await get('下载图片'))).size, [
      201 + Math.round((301 * 111) / 421),
      111,
    ]);
    await click('移除第1张');
    assert(await button('下载图片').isDisabled());
    console.log('Stitch order, both axes, tile coverage and bounds');
    await open('image-watermark');
    await upload([a, b]);
    await fill('水印文字', '');
    assert(await button('打包下载 ZIP').isDisabled());
    await fill('水印文字', 'secret note');
    await click('居中');
    const marks = Object.values(unzipSync(await get('打包下载 ZIP')));
    assert.equal(marks.length, 2);
    assert.deepEqual((await inspect(marks[0])).size, [301, 421]);
    assert(
      await page.evaluate(
        async ([a, b]) => {
          async function read(encoded) {
            const img = await createImageBitmap(
              new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))]),
            );
            const c = document.createElement('canvas');
            c.width = img.width;
            c.height = img.height;
            const g = c.getContext('2d');
            g.drawImage(img, 0, 0);
            return g.getImageData(0, 0, c.width, c.height).data;
          }
          const src = await read(a),
            marked = await read(b);
          return src.some((n, i) => n !== marked[i]);
        },
        [a.buffer.toString('base64'), Buffer.from(marks[0]).toString('base64')],
      ),
    );
    await open('image-to-pdf');
    await upload([a, b]);
    await click('上移第2张');
    await click('跟随原图');
    const pdf = await PDFDocument.load(await get('下载 PDF'));
    assert.deepEqual(
      pdf.getPages().map((p) => p.getSize()),
      [
        { width: 201, height: 111 },
        { width: 301, height: 421 },
      ],
    );
    await click('A4 横向');
    const landscape = await PDFDocument.load(await get('下载 PDF'));
    assert.deepEqual(landscape.getPage(0).getSize(), { width: 842, height: 595 });
    console.log('Watermark ZIP and PDF dimensions, order');
    await open('image-crop');
    await upload([a]);
    await click('1:1');
    assert.deepEqual((await inspect(await get('下载图片'))).size, [301, 301]);
    await page.getByLabel('缩放', { exact: true }).press('End');
    // The zoom handler replaces the preview canvas on the next animation frame.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const rect = await preview.boundingBox();
    assert(rect, 'Crop preview should be visible after zoom');
    await page.mouse.move(rect.x + 20, rect.y + 20);
    await page.mouse.down();
    await page.mouse.move(rect.x + 40, rect.y + 35);
    await page.mouse.up();
    assert(+(await page.getByLabel('水平', { exact: true }).inputValue()) < 50);
    await click('继续加水印 →');
    await page.getByText(/image-crop-75x75/).waitFor();
    await click('继续转 PDF →');
    await page.getByText(/image-watermark-75x75/).waitFor();
    assert.equal((await PDFDocument.load(await get('下载 PDF'))).getPageCount(), 1);
    assert(
      !(await page.evaluate(() =>
        JSON.stringify([localStorage, sessionStorage, window.dataLayer]).includes('secret'),
      )),
    );
    console.log('Crop, drag and local handoff through watermark and PDF');
    for (const slug of [
      'id-photo',
      'image-crop',
      'image-stitch',
      'image-watermark',
      'image-split',
      'image-to-pdf',
    ]) {
      await page.setViewportSize({ width: 375, height: 850 });
      await open(slug);
      for (const width of [375, 320, 768]) {
        await page.setViewportSize({ width, height: 850 });
        assert(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          slug + ' overflow ' + width,
        );
      }
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log('Mobile widths and network checks passed');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
