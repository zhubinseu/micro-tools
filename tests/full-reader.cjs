// Serve out/ at PORT. Simulate both normal speech events and engines that omit end.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4190);
async function run() {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 840 } });
    p.setDefaultTimeout(18000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('**/*', (r) => {
      const req = r.request();
      if (req.url() === origin + '/api/reader')
        return r.fulfill({
          json:
            req.method() === 'GET' ? { enabled: false } : { title: 'News', text: 'Alpha\nBeta\nGamma' },
        });
      return req.url().startsWith(origin + '/') ? r.continue() : r.abort();
    });
    await p.addInitScript(() => {
      window.calls = [];
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text;
        }
      };
      const engine = Object.assign(new EventTarget(), {
        speaking: false,
        pending: false,
        paused: false,
        getVoices: () => [],
        pause() {
          this.paused = true;
        },
        resume() {
          this.paused = false;
        },
        cancel() {
          this.speaking = false;
        },
        speak(u) {
          window.calls.push(u.text);
          window.last = u;
          this.speaking = true;
          u.onstart();
          if (window.behavior === 'manual') return;
          const missing = window.behavior === 'lost';
          setTimeout(() => {
            if (window.last !== u) return;
            this.speaking = false;
            if (!missing) u.onend();
          }, 50);
        },
      });
      Object.defineProperty(window, 'speechSynthesis', { value: engine });
    });
    const btn = (name) => p.getByRole('button', { name, exact: true });
    const click = (name) => btn(name).click();
    const calls = () => p.evaluate(() => window.calls);
    const use = (behavior) =>
      p.evaluate((v) => {
        window.behavior = v;
        window.calls = [];
      }, behavior);
    const waitForCount = (n) => p.waitForFunction((n) => window.calls.length >= n, n);
    const idle = () => btn('朗读全文').waitFor();
    await p.goto(origin + '/tools/text-to-speech/', { waitUntil: 'networkidle' });
    const editor = p.getByLabel('朗读正文');
    await editor.fill('第一段。\n第二段。\n第三段。');
    await use('lost');
    await click('朗读全文');
    await waitForCount(3);
    await idle();
    assert.deepEqual(await calls(), ['第一段。', '第二段。', '第三段。']);
    console.log('Missing end events: all three paragraphs played');
    await use('manual');
    await click('试听音色');
    await click('朗读全文');
    await click('暂停');
    await p.evaluate(() => {
      window.old = window.last;
      window.old.onend();
    });
    await click('继续');
    await waitForCount(3);
    await p.evaluate(() => window.old.onend());
    assert.equal(await p.locator('main [aria-current=true]').innerText(), '第二段。');
    await click('从头朗读');
    await p.evaluate(() => {
      window.last.onerror({ error: 'network' });
    });
    await waitForCount(5);
    assert.deepEqual((await calls()).slice(1), ['第一段。', '第二段。', '第一段。', '第一段。']);
    await click('停止');
    await p.evaluate(() => window.last.onend());
    await click('下一段');
    await use('normal');
    await click('从此处读到结尾');
    await waitForCount(2);
    await idle();
    assert.deepEqual(await calls(), ['第二段。', '第三段。']);
    console.log('Preview, pause at boundary, stale callback, retry, restart and seek passed');
    await click('编辑正文');
    await use('normal');
    const long = '甲'.repeat(349) + '乙';
    await editor.fill(long);
    await click('朗读全文');
    await waitForCount(3);
    await idle();
    assert.equal((await calls()).join(''), long);
    await click('导入文件');
    await use('normal');
    await p
      .locator('input[type=file]')
      .setInputFiles({
        name: 'book.txt',
        mimeType: 'text/plain',
        buffer: Buffer.from('One\n\nTwo\nThree'),
      });
    await click('朗读全文');
    await waitForCount(3);
    await idle();
    assert.deepEqual(await calls(), ['One', 'Two', 'Three']);
    await click('网页链接');
    await p.getByLabel('文章网址').fill('https://example.org/news');
    await click('提取正文');
    await p.getByText('News', { exact: true }).waitFor();
    await use('normal');
    await click('朗读全文');
    await waitForCount(3);
    await idle();
    assert.deepEqual(await calls(), ['Alpha', 'Beta', 'Gamma']);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(errors, []);
    console.log('Long unbroken text, local file, web article and mobile layout passed');
  } finally {
    await b.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
