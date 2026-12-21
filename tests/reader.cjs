const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4190);
async function run() {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
    p.setDefaultTimeout(8000);
    let enabled = false;
    const errors = [],
      requests = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route('**/*', (r) => {
      const req = r.request();
      if (req.url() === origin + '/api/reader') {
        if (req.method() === 'GET') return r.fulfill({ json: { enabled } });
        const data = req.postDataJSON();
        requests.push(data);
        if (data.kind === 'article')
          return r.fulfill({
            json: { text: 'Read the first paragraph.\nAnother paragraph.', title: 'Sample article' },
          });
        return r.fulfill({ body: 'simulated mp3', contentType: 'audio/mpeg' });
      }
      if (req.url().includes('unsafe.example')) errors.push('external resource loaded');
      return req.url().startsWith(origin + '/') ? r.continue() : r.abort();
    });
    await p.addInitScript(() => {
      window.spoken = [];
      Object.defineProperty(window, 'speechSynthesis', {
        value: Object.assign(new EventTarget(), {
          getVoices: () =>
            ['zh-CN', 'en-US'].map((lang) => ({
              voiceURI: lang,
              lang,
              localService: true,
              name: 'Test ' + lang,
            })),
          cancel() {},
          pause() {},
          resume() {},
          speak(u) {
            window.currentSpeech = u;
            window.spoken.push([u.text, u.lang]);
            u.onstart();
          },
        }),
      });
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text;
        }
      };
    });
    const btn = (name) => p.getByRole('button', { name, exact: true });
    const click = (name) => btn(name).click();
    const open = (lang) =>
      p.goto(origin + lang + '/tools/text-to-speech/', { waitUntil: 'networkidle' });
    await open('');
    await click('导入文件');
    await p.locator('input[type=file]').setInputFiles({
      name: 'test.html',
      mimeType: 'text/html',
      buffer: Buffer.from(
        '<html><body><nav>Ignored</nav><article><p>测试朗读。</p><script>window.bad=1</script><img src="https://unsafe.example/img"><p>下一句话。</p></article></body></html>',
      ),
    });
    const editor = p.getByLabel('朗读正文');
    await p.waitForFunction(() => document.querySelector('textarea')?.value.includes('测试'));
    assert.equal(await editor.inputValue(), '测试朗读。\n\n下一句话。');
    await p.getByText(/质量估分/).waitFor();
    await p.getByLabel('提取方式').selectOption('full');
    await click('重新提取');
    await p.getByText(/全文 · 质量估分/).waitFor();
    assert.equal(await editor.inputValue(), '测试朗读。\n\n下一句话。');
    await click('朗读全文');
    await click('暂停');
    await click('继续');
    await p.evaluate(() => window.currentSpeech.onend());
    await p.waitForFunction(() => window.spoken.length === 2);
    assert.equal(await p.locator('main [aria-current=true]').innerText(), '下一句话。');
    assert.equal(await p.evaluate(() => window.spoken[0][1]), 'zh-CN');
    await click('停止');
    await click('高清 MP3');
    assert(await btn('生成 MP3').isDisabled());
    assert.equal(requests.length, 0);
    enabled = true;
    await open('');
    await click('网页链接');
    await p.getByLabel('文章网址').fill('https://example.org/a#private');
    await p.getByLabel('提取方式').selectOption('standard');
    await click('提取正文');
    await p.getByText('Sample article').waitFor();
    assert.equal(requests[0].mode, 'standard');
    assert.equal(requests[0].metrics, false);
    assert.equal(requests[0].url, 'https://example.org/a');
    await click('高清 MP3');
    await click('生成 MP3');
    assert.equal(await p.getByText('下载 MP3').getAttribute('download'), 'bayaba.mp3');
    assert.equal(requests[1].voice, 'en-US-JennyNeural');
    await editor.fill('中'.repeat(3001));
    assert(await btn('生成 MP3').isDisabled());
    assert.equal(await p.locator('audio').count(), 0);
    await p.setViewportSize({ width: 375, height: 810 });
    await open('/en');
    await click('Try sample');
    await click('Read full text');
    assert.equal(await p.evaluate(() => window.spoken[0][1]), 'en-US');
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 375);
    assert.doesNotMatch(await p.locator('main').innerText(), /\p{Script=Han}/u);
    assert.deepEqual(errors, []);
    console.log(
      'HTML isolation, speech controls, progress, URL import, disabled/active MP3, mobile EN passed',
    );
  } finally {
    await b.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
