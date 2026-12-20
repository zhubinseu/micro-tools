// Serve out/ on localhost:4190 after npm run build.
const { chromium } = require('playwright');
const { PDFDocument, degrees, rgb } = require('pdf-lib');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:4190';
const version = require('pdfjs-dist/package.json').version;

async function fixture(empty = false) {
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]).drawText('Original');
  if (!empty) {
    for (const landscape of [true, false])
      for (const rotation of [0, 90, 180, 270]) {
        const [w, h] = landscape ? [1191, 842] : [842, 1191];
        const page = doc.addPage([w + 48, h + 80]);
        page.setCropBox(22, 38, w, h);
        page.setRotation(degrees(rotation));
        for (let i = 0; i < 2; i++) {
          const x = 22 + (landscape ? (i * w) / 2 : 0),
            y = 38 + (landscape ? 0 : (i * h) / 2);
          page.drawRectangle({
            x,
            y,
            width: landscape ? w / 2 : w,
            height: landscape ? h : h / 2,
            color: i ? rgb(0, 0, 1) : rgb(1, 0, 0),
          });
          page.drawText('Vector text', { x: x + 70, y: y + 50 });
        }
      }
    doc.addPage([842, 1191]);
    doc.addPage([595, 842]);
  }
  return { name: 'report.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) };
}

async function inspect(p, bytes) {
  return p.evaluate(
    async ([base64, version]) => {
      const engine = await import('/pdfjs/' + version + '/pdf.js');
      engine.GlobalWorkerOptions.workerSrc = '/pdfjs/' + version + '/pdf.worker.js';
      const pdf = await engine.getDocument({
        data: Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)),
      }).promise;
      const results = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const vp = page.getViewport({ scale: 0.25 });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width;
        canvas.height = vp.height;
        await page.render({ canvas, viewport: vp }).promise;
        const color = (x, y) => {
          const [r, g, b] = canvas
            .getContext('2d')
            .getImageData(canvas.width * x, canvas.height * y, 1, 1).data;
          return r > b ? 'R' : b > r ? 'B' : 'W';
        };
        results.push({
          size: [Math.round(vp.width * 4), Math.round(vp.height * 4)],
          text: (await page.getTextContent()).items.map((t) => t.str).join(''),
          colors:
            vp.width > vp.height
              ? color(0.25, 0.5) + color(0.75, 0.5)
              : color(0.5, 0.25) + color(0.5, 0.75),
        });
      }
      await pdf.destroy();
      return results;
    },
    [bytes.toString('base64'), version],
  );
}
async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(20000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('**/*', (r) =>
      r
        .request()
        .url()
        .startsWith(origin + '/')
        ? r.continue()
        : r.abort(),
    );
    const btn = (name) => p.getByRole('button', { name, exact: true });
    async function save(label = '转换并下载 A4') {
      const [file] = await Promise.all([p.waitForEvent('download'), btn(label).click()]);
      return inspect(p, await fs.readFile(await file.path()));
    }
    const path = '/tools/pdf-a3-to-a4/';
    await p.goto(origin + path, { waitUntil: 'networkidle' });
    const input = p.locator('main input[type=file]');
    await input.setInputFiles(await fixture());
    await btn('整页缩放').waitFor();
    const fit = await save();
    assert.equal(fit.length, 11);
    assert.deepEqual(fit[0].size, [612, 792]);
    assert.equal(fit[0].text, 'Original');
    assert.deepEqual(fit[10].size, [595, 842]);
    const expected = ['RB', 'RB', 'BR', 'BR', 'BR', 'RB', 'RB', 'BR'];
    for (const [i, colors] of expected.entries()) {
      assert.deepEqual(fit[i + 1].size, [0, 2, 5, 7].includes(i) ? [842, 595] : [595, 842]);
      assert(fit[i + 1].text.includes('Vector text'));
      assert.equal(fit[i + 1].colors, colors);
    }
    await btn('对半拆分').click();
    const split = await save();
    assert.equal(split.length, 20);
    for (const [i, c] of [...expected.join('')].entries()) {
      assert.equal(split[i + 1].colors, c + c);
      assert.deepEqual(split[i + 1].size, [...fit[Math.floor(i / 2) + 1].size].reverse());
    }
    assert.equal(split[17].colors, 'WW');
    assert.equal(split[18].colors, 'WW');
    await input.setInputFiles(await fixture(true));
    await p.getByText(/未检测到 A3/).waitFor();
    assert(await btn('转换并下载 A4').isDisabled());
    await p.setViewportSize({ width: 375, height: 812 });
    await p.goto(origin + '/en' + path, { waitUntil: 'networkidle' });
    await btn('Try sample').click();
    await btn('Fit to A4').waitFor();
    assert.deepEqual((await save('Convert & download A4'))[0].size, [842, 595]);
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log(
      'A3 fit + split, 8 orientations, visible areas, text, blank, mixed sizes, no A3, mobile EN demo passed',
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
