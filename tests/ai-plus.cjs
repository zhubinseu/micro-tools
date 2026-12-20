// Serve out/ on localhost:4190 after npm run build.
const { chromium } = require('playwright');
const { unzipSync } = require('fflate');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4190);
async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const p = await browser.newPage({ viewport: { width: 1280, height: 880 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('ERR_FAILED')) console.log(m.text().slice(0, 140));
  });
  p.setDefaultTimeout(10000);
  await p.route('**/*', (r) => {
    if (r.request().url().includes('example.invalid')) errors.push('external request');
    return r
      .request()
      .url()
      .startsWith(origin + '/')
      ? r.continue()
      : r.abort();
  });
  const open = async (slug) => {
    await p.goto(origin + '/tools/' + slug + '/', { waitUntil: 'networkidle' });
  };
  const button = (name) => p.getByRole('button', { name, exact: true });
  const download = async (name) => {
    const [file] = await Promise.all([p.waitForEvent('download'), button(name).click()]);
    return fs.readFile(await file.path());
  };
  const input = p.getByLabel('输入原文');
  const result = p.getByLabel('处理结果', { exact: true });
  try {
    await open('ai-text-cleaner');
    await input.fill(
      '~~~markdown\n<think>hidden</think>\n# Report\n\n\nData [1]\n~~~js\na[1]\n\n\nb\n~~~\n~~~',
    );
    assert.equal(await result.inputValue(), '# Report\n\nData [1]\n~~~js\na[1]\n\n\nb\n~~~');
    await p.getByText('删除数字引用 [1]').click();
    assert.match(await result.inputValue(), /Data \n~~~js\na\[1\]/);
    const doc = unzipSync(await download('下载 Word'));
    assert.match(Buffer.from(doc['word/document.xml']).toString(), /Report/);
    await p.getByText('继续公众号排版', { exact: true }).click();
    await button('复制富文本').waitFor();
    await open('wechat-editor');
    await input.fill(
      '# Report\n\n|A|B|\n|-|-|\n|1|2|\n\n![img](https://example.invalid/test)\n\n<script>alert(1)</script>',
    );
    await button('靛蓝').click();
    const html = (await download('下载 HTML')).toString();
    assert.match(html, /<table style=/);
    assert.match(html, /Report/);
    assert.doesNotMatch(html, /example.invalid|<script/);
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await button('复制富文本').click();
    await p.waitForFunction(async () => (await navigator.clipboard.readText()).includes('Report'));
    await open('outline-to-ppt');
    await input.fill('# Cover\n## Details\n- First\n- Second\n3\n4\n5\n6\n7');
    await button('下一页').click();
    const deck = unzipSync(await download('下载 PPTX'));
    const slide = (i) => Buffer.from(deck['ppt/slides/slide' + i + '.xml']).toString();
    assert.match(slide(1), /<a:t>Cover<\/a:t>/);
    assert.match(slide(2), /<a:t>First<\/a:t>/);
    assert.match(slide(3), /<a:t>7<\/a:t>/);
    await open('prompt-templates');
    await p.getByLabel('任务模板').selectOption('2');
    await p.getByLabel('目标读者').fill('Team');
    await p.getByLabel('参考材料').fill('Launch');
    assert.match(await result.inputValue(), /Markdown[\s\S]*Team[\s\S]*Launch/);
    await open('token-counter');
    await input.fill('你好世界');
    await p.getByText('2 tokens', { exact: true }).waitFor();
    await p.getByLabel('分词编码').selectOption('cl100k_base');
    await p.getByText('5 tokens', { exact: true }).waitFor();
    await p.getByLabel('Token 预算').fill('4');
    await p.getByText('超出预算 1', { exact: true }).waitFor();
    await p.setViewportSize({ width: 375, height: 800 });
    for (const tool of [
      'token-counter',
      'outline-to-ppt',
      'wechat-editor',
      'ai-text-cleaner',
      'prompt-templates',
    ]) {
      await p.goto(origin + '/en/tools/' + tool + '/', { waitUntil: 'networkidle' });
      if (tool !== 'prompt-templates') await button('Try sample').click();
      if (tool === 'token-counter') await p.locator('output').waitFor();
      if (tool === 'ai-text-cleaner')
        await p.getByText('Continue to WeChat formatting', { exact: true }).click();
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 375, tool);
      assert.doesNotMatch(await p.locator('main').innerText(), /\p{Script=Han}/u);
    }
    assert.deepEqual(errors, []);
    console.log('AI content enhancements passed');
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
