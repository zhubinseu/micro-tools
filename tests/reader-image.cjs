// Real OCR, stub device speech and the optional MP3 provider. Serve out/ on port 4190.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4190);
async function run() {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 840 } });
    p.setDefaultTimeout(90000);
    const posts = [],
      errors = [];
    let enabled = true;
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('**/*', (r) => {
      const req = r.request();
      if (req.url() === origin + '/api/reader') {
        if (req.method() === 'GET') return r.fulfill({ json: { enabled } });
        posts.push(req.postDataJSON());
        return r.fulfill({ body: 'mock mp3', contentType: 'audio/mpeg' });
      }
      if (req.method() !== 'GET') errors.push('Unexpected write');
      return req.url().startsWith(origin + '/') ? r.continue() : r.abort();
    });
    await p.addInitScript(() => {
      window.spoken = [];
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text;
        }
      };
      Object.defineProperty(window, 'speechSynthesis', {
        value: Object.assign(new EventTarget(), {
          getVoices: () => [],
          pause() {},
          resume() {},
          cancel() {},
          speak(u) {
            window.spoken.push([u.text, u.lang]);
            window.lastSpeech = u;
            u.onstart();
          },
        }),
      });
    });
    const button = (name) => p.getByRole('button', { name, exact: true });
    const click = (name) => button(name).click();
    const open = (path) => p.goto(origin + path, { waitUntil: 'networkidle' });
    const spoken = () => p.evaluate(() => window.spoken);
    const scan = async (name) => {
      const buffer = Buffer.from(
        await p.evaluate(() => {
          const c = document.createElement('canvas');
          c.width = 860;
          c.height = 260;
          const g = c.getContext('2d');
          g.fillStyle = 'white';
          g.fillRect(0, 0, 860, 260);
          g.fillStyle = 'black';
          g.font = '44px Arial';
          g.fillText('Hello Bayaba 2026', 40, 120);
          return c.toDataURL().split(',')[1];
        }),
        'base64',
      );
      await p
        .locator('main input[type=file]')
        .first()
        .setInputFiles({ name: 'private.png', mimeType: 'image/png', buffer });
      await click(name);
    };
    await open('/tools/text-to-speech/');
    const body = p.getByLabel('朗读正文');
    await body.fill('保留草稿');
    await click('图片朗读');
    await scan('开始识别');
    await click('取消识别');
    await click('文字输入');
    assert.equal(await body.inputValue(), '保留草稿');
    await click('图片朗读');
    await scan('开始识别');
    await body.waitFor();
    const result = await body.inputValue();
    assert.match(result, /2026/);
    assert.deepEqual(await spoken(), []);
    await click('朗读全文');
    assert.deepEqual(await spoken(), [[result, 'en-US']]);
    await click('停止');
    assert.equal(posts.length, 0);
    console.log('Reader image cancellation, import and user-triggered playback passed');
    await open('/en/tools/image-to-text/');
    await scan('Extract text');
    await button('Read full text').waitFor();
    const editor = p.getByLabel('Extracted text');
    await editor.fill('Edited order 123\nLine two\nFinal line');
    await click('Read full text');
    await click('Pause');
    await click('Resume');
    for (const count of [2, 3]) {
      await p.evaluate(() => window.lastSpeech.onend());
      await p.waitForFunction((n) => window.spoken.length === n, count);
    }
    await p.evaluate(() => window.lastSpeech.onend());
    await button('Read full text').waitFor();
    assert.deepEqual(await spoken(), [
      ['Edited order 123', 'en-US'],
      ['Line two', 'en-US'],
      ['Final line', 'en-US'],
    ]);
    await click('Reflow text');
    await editor.fill('图片文字已经校对');
    await click('Convert to MP3');
    await p.getByText(/Azure/).first().waitFor();
    assert.equal(posts.length, 0);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
    await click('Generate MP3');
    await p.locator('audio').waitFor();
    assert.equal(posts.length, 1);
    assert.equal(posts[0].text, '图片文字已经校对');
    assert.match(posts[0].voice, /^zh-CN-/);
    assert.equal(posts[0].kind, 'speech');
    assert(!JSON.stringify(posts[0]).includes('private.png'));
    assert.equal(await p.locator('a[download="bayaba.mp3"]').count(), 1);
    await editor.fill('x'.repeat(3001));
    assert.equal(await p.locator('audio').count(), 0);
    await click('Convert to MP3');
    assert(await button('Generate MP3').isDisabled());
    enabled = false;
    await editor.fill('New text');
    await click('Convert to MP3');
    await p.getByText(/HD is unavailable/).waitFor();
    assert(await button('Generate MP3').isDisabled());
    await click('Read full text');
    assert.equal((await spoken()).at(-1)[0], 'New text');
    assert.equal(posts.length, 1);
    assert.deepEqual(errors, []);
    console.log(
      'OCR edited speech, MP3 confirmation, download, length, invalidation and disabled provider passed',
    );
  } finally {
    await b.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
