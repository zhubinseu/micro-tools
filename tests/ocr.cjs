// Serve out/ on localhost:4190. Run the actual worker and both local Paddle models.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4190);
async function run() {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [],
      downloads = [];
    p.setDefaultTimeout(60000);
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('request', (r) => {
      if (r.url().includes('/ocr/')) downloads.push(r.url());
      if (r.method() !== 'GET') errors.push(r.method());
    });
    await p.route('**/*', (r) =>
      r
        .request()
        .url()
        .startsWith(origin + '/')
        ? r.continue()
        : r.abort(),
    );
    const click = (name) => p.getByRole('button', { name, exact: true }).click();
    const input = p.locator('main input[type=file]').first();
    const editor = p.locator('main textarea');
    const open = (lang) => p.goto(origin + lang + '/tools/image-to-text/', { waitUntil: 'networkidle' });
    await open('');
    assert.equal(downloads.length, 0);
    const sample = async (long) =>
      Buffer.from(
        await p.evaluate((long) => {
          const c = document.createElement('canvas');
          c.width = 860;
          c.height = long ? 2200 : 350;
          const ctx = c.getContext('2d');
          ctx.fillStyle = long ? '#171717' : 'white';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.fillStyle = long ? 'white' : 'black';
          ctx.font = '44px Arial';
          if (long) {
            for (const [i, text] of [
              'First Page',
              'Repeat Line',
              'Middle Text',
              'Repeat Line',
              'Last Page',
            ].entries())
              ctx.fillText(text, 60, 120 + i * 500);
          } else {
            ctx.fillText('Hello Bayaba 2026', 50, 95);
            ctx.fillText('Test Image', 50, 180);
          }
          return c.toDataURL().split(',')[1];
        }, long),
        'base64',
      );
    const buffer = await sample(false);
    await input.setInputFiles({ name: 'abc.png', mimeType: 'image/png', buffer });
    await click('旋转原图');
    await click('还原图片');
    await click('放大预览');
    await click('缩小预览');
    await click('裁剪');
    const canvas = p.locator('main canvas').first();
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    await p.mouse.move(box.x + 2, box.y + 2);
    await p.mouse.down();
    await p.mouse.move(box.x + box.width * 0.93, box.y + box.height * 0.87);
    await p.mouse.up();
    await click('应用裁剪');
    await click('开始识别');
    await click('取消识别');
    await p.getByText('已取消识别。').waitFor();
    await click('开始识别');
    await p.getByText(/识别完成/).waitFor();
    assert.match(await editor.inputValue(), /2026/);
    await editor.fill('checked text');
    await click('智能排版');
    assert.match(await editor.inputValue(), /2026/);
    await click('原始文本');
    assert.equal(await editor.inputValue(), 'checked text');
    const [file] = await Promise.all([p.waitForEvent('download'), click('下载 TXT')]);
    assert.equal((await fs.readFile(await file.path(), 'utf8')).trim(), 'checked text');
    const cached = await p.evaluate(
      async () => (await (await caches.open('bayaba-ocr-1')).keys()).length,
    );
    assert.equal(cached, 2);
    const before = downloads.filter((u) => u.endsWith('.tar')).length;
    console.log('Crop, cancel, real OCR, format edits, cache and TXT verified');
    await p.setViewportSize({ width: 375, height: 812 });
    await open('/en');
    await p.evaluate(
      async (b64) => {
        const transfer = new DataTransfer();
        transfer.items.add(
          new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'long.png', {
            type: 'image/png',
          }),
        );
        document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer }));
      },
      (await sample(true)).toString('base64'),
    );
    await click('Extract text');
    await p.getByText(/Done\. Check/).waitFor();
    const text = await editor.inputValue();
    console.log(text);
    assert.match(text, /First[\s\S]*Middle[\s\S]*Last/i);
    assert.equal(text.match(/Middle/gi)?.length, 1);
    assert.equal(text.match(/Repeat/gi)?.length, 2);
    assert.equal(downloads.filter((u) => u.endsWith('.tar')).length, before);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 375);
    assert.doesNotMatch(await p.locator('main').innerText(), /\p{Script=Han}/u);
    assert.deepEqual(errors, []);
    console.log('Mobile EN, dark screenshot, paste, tile seams and duplicate preservation passed');
  } finally {
    await b.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
