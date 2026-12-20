// Serve out/ on localhost:4190 after npm run build.
const { chromium } = require('playwright');
const { PDFDocument, degrees } = require('pdf-lib');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const version = require('pdfjs-dist/package.json').version;
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4190);
async function run() {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const p = await b.newPage({ viewport: { width: 1350, height: 1000 } });
    const errors = [];
    p.setDefaultTimeout(20000);
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('**/*', (r) => {
      if (r.request().method() !== 'GET') errors.push('Unexpected write');
      return r
        .request()
        .url()
        .startsWith(origin + '/')
        ? r.continue()
        : r.abort();
    });
    const button = (name) => p.getByRole('button', { name, exact: true });
    const click = (name) => button(name).click();
    const open = async (id, lang = '') =>
      p.goto(origin + lang + '/tools/' + id + '/', { waitUntil: 'networkidle' });
    const download = async (name) => {
      const [file] = await Promise.all([p.waitForEvent('download'), click(name)]);
      return fs.readFile(await file.path());
    };
    const canvas = p.locator('main canvas').first();
    const alpha = async (x, y) =>
      canvas.evaluate((c, [x, y]) => c.getContext('2d').getImageData(x, y, 1, 1).data[3], [x, y]);
    async function drag(x, y, u = x, v = y) {
      await canvas.scrollIntoViewIfNeeded();
      const r = await canvas.boundingBox();
      await p.mouse.move(r.x + x * r.width, r.y + y * r.height);
      await p.mouse.down();
      await p.mouse.move(r.x + u * r.width, r.y + v * r.height, { steps: 5 });
      await p.mouse.up();
    }
    await open('background-remover');
    await click('试用示例');
    await p.waitForFunction(
      () => document.querySelector('main canvas') && !document.querySelector('main [role=status]'),
    );
    assert.equal(await button('智能抠图').getAttribute('aria-pressed'), 'true');
    assert((await alpha(0, 0)) < 20);
    assert((await alpha(280, 270)) > 215);
    await click('背景取色');
    assert.equal(await alpha(0, 0), 0);
    await click('擦除');
    await drag(0.5, 0.5, 0.6, 0.5);
    assert.equal(await alpha(360, 270), 0);
    await click('恢复画笔');
    await drag(0.5, 0.5, 0.6, 0.5);
    assert.equal(await alpha(360, 270), 255);
    await click('撤销');
    const png = await download('下载 PNG');
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [720, 540]);
    await p
      .locator('input[type=file]')
      .first()
      .setInputFiles({ name: 'pic.png', mimeType: 'image/png', buffer: png });
    await p.waitForTimeout(150);
    assert.equal(await alpha(360, 270), 0);
    console.log('Smart cutout, color, brushes and PNG round trip passed');
    const doc = await PDFDocument.create();
    for (let n = 0; n < 5; n++) {
      const page = doc.addPage([500, 380]);
      page.setCropBox(40, 30, 400, 300);
      page.drawText('Original ' + n, { x: 60, y: 50 });
      page.setRotation(degrees((n * 90) % 360));
    }
    await open('pdf-editor');
    await p
      .locator('input[type=file]')
      .first()
      .setInputFiles({
        name: 'document.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from(await doc.save()),
      });
    await canvas.waitFor();
    await p.getByLabel('标注文字').fill('中文 Test');
    await drag(0.25, 0.1);
    await click('移动');
    await drag(0.3, 0.25, 0.4, 0.26);
    await click('手写签名');
    await drag(0.2, 0.45, 0.45, 0.47);
    await click('插入图片');
    await p
      .locator('input[type=file]')
      .last()
      .setInputFiles({ name: 'pic.png', mimeType: 'image/png', buffer: png });
    await button('高亮').waitFor();
    await p.waitForTimeout(150);
    await drag(0.65, 0.55);
    await click('高亮');
    for (let i = 0; i < 4; i++) {
      await canvas.waitFor();
      await drag(0.15, 0.24, 0.38, 0.38);
      if (i === 3) await click('旋转 90°');
      await click('下一页');
    }
    await click('删除此页');
    await click('撤销');
    await click('重做');
    const out = await download('下载编辑后的 PDF');
    const result = await p.evaluate(
      async ([content, version]) => {
        const pdf = await import('/pdfjs/' + version + '/pdf.js');
        pdf.GlobalWorkerOptions.workerSrc = '/pdfjs/' + version + '/pdf.worker.js';
        const view = await pdf.getDocument({
          data: Uint8Array.from(atob(content), (s) => s.charCodeAt(0)),
        }).promise;
        const result = [];
        for (let n = 1; n <= view.numPages; n++) {
          const page = await view.getPage(n),
            viewport = page.getViewport({ scale: 1 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvas, viewport }).promise;
          const ctx = canvas.getContext('2d');
          const pixel = (x, y) => [...ctx.getImageData(x * canvas.width, y * canvas.height, 1, 1).data];
          const blue = (x, y, w, h) =>
            ctx
              .getImageData(x * canvas.width, y * canvas.height, w * canvas.width, h * canvas.height)
              .data.some((v, i, d) => i % 4 === 0 && v + 50 < d[i + 2]);
          result.push({
            text: (await page.getTextContent()).items.map((t) => t.str).join(''),
            angle: page.rotate,
            color: n === 4 ? pixel(0.69, 0.25) : pixel(0.25, 0.31),
            ink:
              n === 1
                ? [blue(0.34, 0.1, 0.25, 0.1), blue(0.18, 0.44, 0.3, 0.05), blue(0.65, 0.55, 0.23, 0.24)]
                : [],
          });
        }
        return result;
      },
      [out.toString('base64'), version],
    );
    assert.deepEqual(
      result.map((s) => s.angle),
      [0, 90, 180, 0],
    );
    result.forEach((s, i) => {
      assert.equal(s.text, 'Original ' + i);
      assert(s.color[2] < 205 && s.color[0] > 240, JSON.stringify(s));
    });
    assert.deepEqual(result[0].ink, [true, true, true]);
    console.log('PDF text, ink, image, crop offsets, rotation, highlight, deletion and history passed');
    await p.setViewportSize({ width: 375, height: 812 });
    for (const id of ['background-remover', 'pdf-editor']) {
      await open(id, '/en');
      if (id === 'background-remover') await click('Pick color');
      await click('Try sample');
      await canvas.waitFor();
      assert.doesNotMatch(await p.locator('main').innerText(), /\p{Script=Han}/u);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 375);
    }
    assert.deepEqual(errors, []);
    console.log('English mobile and local processing passed');
  } finally {
    await b.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
