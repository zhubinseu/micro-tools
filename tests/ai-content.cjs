// Serve out/ on localhost:4190 after npm run build.
const { chromium } = require('playwright');
const { unzipSync, zipSync } = require('fflate');
const { PDFDocument } = require('pdf-lib');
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
  const png = async (buf) => {
    assert.equal(buf.toString('ascii', 1, 4), 'PNG');
    return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  };
  try {
    await open('markdown-to-word');
    const pixel = Buffer.from(
      await p.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 80;
        c.height = 40;
        c.getContext('2d').fillRect(0, 0, 80, 40);
        return c.toDataURL().split(',')[1];
      }),
      'base64',
    );
    const content = [
      '# 我的报告',
      '## Results',
      '| Name | Count |',
      '| --- | --- |',
      '| Bayaba | 12 |',
      '',
      '- **First**',
      '- Second',
      '',
      '```js',
      'const message = "Hello";',
      '```',
      '',
      '![sample](data:image/png;base64,' + pixel.toString('base64') + ')',
      '',
    ].join('\n');
    async function input(value) {
      const picker = p.waitForEvent('filechooser');
      await button('打开 Markdown 文件').click();
      await (
        await picker
      ).setFiles({ name: 'demo.md', mimeType: 'text/markdown', buffer: Buffer.from(value) });
      await p.waitForTimeout(350);
    }
    await input(content);
    const zip = unzipSync(await download('下载 Word'));
    const xml = Buffer.from(zip['word/document.xml']).toString();
    for (const s of ['Heading1', '我的报告', '<w:tbl>', 'Bayaba', 'const message', '<w:drawing>'])
      assert(xml.includes(s), s);
    assert(Object.keys(zip).some((k) => k.startsWith('word/media/') && k.endsWith('.png')));
    console.log('DOCX editable headings, table, code, embedded image OK');
    await button('PNG').click();
    const output = await download('下载 PNG');
    assert.equal((await png(output))[0], 1200);
    if (process.env.CAPTURE) await fs.writeFile('../ai-output.png', output);
    await input(content + '\n' + 'Paragraph with **bold** content.\n\n'.repeat(60));
    await button('PDF').click();
    const bytes = await download('下载 PDF');
    if (process.env.CAPTURE) await fs.writeFile('../ai-output.pdf',bytes);
    const pdf = await PDFDocument.load(bytes);
    assert(pdf.getPageCount() >= 2);
    assert.equal(pdf.getPage(0).getWidth(), 595);
    await input('![remote](https://example.invalid/pixel.png)');
    await button('下载 PDF').click();
    await p.getByText(/请移除未嵌入/).waitFor();
    console.log('Long PNG, multipage PDF and external image handling OK');
    await open('icon-organizer');
    const pick = p.locator('main input[type=file]');
    await pick.setInputFiles({
      name: 'bayaba-icons.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(zipSync({ '01-icon.png': pixel, '02-icon.png': pixel }, { level: 0 })),
    });
    await p.getByLabel('文件名前缀').fill('set');
    await button('后移图标 1').click();
    const icons = unzipSync(await download('下载 ZIP'));
    assert.deepEqual(Object.keys(icons), ['set-001.png', 'set-002.png']);
    assert.deepEqual(await png(Buffer.from(icons['set-001.png'])), [256, 256]);
    await button('移除图标 1').click();
    await pick.setInputFiles({
      name: 'broken.png',
      mimeType: 'image/png',
      buffer: Buffer.from('invalid'),
    });
    await p.getByText(/导入失败/).waitFor();
    assert.equal(await p.locator('main img').count(), 1);
    console.log('Icon ZIP import, reorder, resize, naming, recovery OK');
    await open('mermaid-preview');
    for (const name of ['流程图', '时序图', '甘特图', '饼图']) {
      await button(name).click();
      await p.waitForFunction(() => document.querySelector('main img')?.naturalWidth > 0);
      assert((await png(await download('下载 PNG')))[0] > 10);
    }
    const area = p.getByLabel('Mermaid 源码');
    await area.fill('bad syntax');
    await p.getByText(/语法错误/).waitFor();
    await area.fill('```mermaid\nflowchart LR\n A --> B\n```');
    await p.waitForFunction(() => document.querySelector('main img')?.naturalWidth > 0);
    console.log('4 Mermaid examples, PNG, parse error and fenced input OK');
    await p.setViewportSize({ width: 375, height: 812 });
    for (const slug of [
      'markdown-to-word',
      'markdown-to-image',
      'markdown-to-pdf',
      'mermaid-preview',
      'icon-organizer',
    ]) {
      await open(slug);
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), slug);
    }
    assert.deepEqual(errors, []);
    console.log('Mobile layouts OK');
  } catch (e) {
    console.error((await p.locator('main').innerText()).slice(0, 410), errors);
    throw e;
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
