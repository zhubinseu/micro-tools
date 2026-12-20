// Run against the static export on port 4190.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { unzipSync } = require('fflate');
const { Workbook } = require('exceljs');
const origin = 'http://127.0.0.1:' + (process.env.PORT || 4190);
async function test() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const p = await browser.newPage({ locale: 'zh-CN' });
  p.setDefaultTimeout(12000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.route('**/*', (r) => {
    if (r.request().url().includes('example.invalid')) errors.push('External resource requested');
    return r
      .request()
      .url()
      .startsWith(origin + '/')
      ? r.continue()
      : r.abort();
  });
  const open = (slug) => p.goto(origin + '/tools/' + slug + '/', { waitUntil: 'networkidle' });
  const btn = (name) => p.getByRole('button', { name, exact: true });
  const download = async (name) => {
    const [file] = await Promise.all([
      p.waitForEvent('download', { timeout: 30000 }),
      btn(name).click(),
    ]);
    return fs.readFile(await file.path());
  };
  try {
    await p.goto(origin + '/', { waitUntil: 'networkidle' });
    await btn('搜索工具').click();
    for (const [term, title] of [
      ['json转excel', 'Excel 与 JSON 互转'],
      ['html预览', 'HTML 在线预览'],
    ]) {
      await p.getByRole('combobox').fill(term);
      await p.getByRole('option').first().getByText(title).first().waitFor();
    }
    await open('image-compressor');
    await btn('试用示例').click();
    await p.getByText('sample.png', { exact: true }).first().waitFor();
    await btn('长边 640 px').click();
    assert.equal(await p.getByRole('spinbutton', { name: '宽' }).inputValue(), '640');
    await open('excel-json');
    await btn('试用示例').click();
    await p.locator('table').waitFor();
    const area = p.getByLabel('JSON', { exact: true });
    assert.equal(JSON.parse(await area.inputValue())[0].id, '00127');
    await btn('JSON → Excel').click();
    await area.fill('[{"id":"00127","order":123456789012345678,"n":3,"flag":false}]');
    const buffer = await download('下载 XLSX');
    const wb = new Workbook();
    await wb.xlsx.load(buffer);
    assert.equal(wb.worksheets[0].getCell('B2').value, '123456789012345678');
    await btn('Excel → JSON').click();
    const upload = (buffer) =>
      p
        .locator('main input[type=file]')
        .setInputFiles({
          name: 'test.xlsx',
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          buffer,
        });
    await upload(buffer);
    await p.getByText('test.xlsx', { exact: true }).waitFor();
    assert.deepEqual(JSON.parse(await download('下载 JSON')), [
      { id: '00127', order: '123456789012345678', n: 3, flag: false },
    ]);
    await p.getByLabel('保留数字文本和前导零').uncheck();
    assert.equal(JSON.parse(await area.inputValue())[0].id, 127);
    const s = wb.addWorksheet('Codes');
    s.addRows([['code'], [26]]);
    s.getCell('A2').numFmt = '00000';
    wb.addWorksheet('Bad').addRows([
      ['a', 'a'],
      [1, 2],
    ]);
    await upload(await wb.xlsx.writeBuffer());
    await p.getByLabel('工作表').selectOption({ label: 'Codes' });
    await p.getByLabel('保留数字文本和前导零').check();
    assert.equal(JSON.parse(await area.inputValue())[0].code, '00026');
    await p.getByLabel('工作表').selectOption({ label: 'Bad' });
    assert(await btn('下载 JSON').isDisabled());
    await upload(Buffer.from('not an XLSX'));
    await p.getByText(/操作失败/).waitFor();
    assert.equal(await area.inputValue(), '');
    console.log('XLSX round trip, multiple sheets, precision, padding and duplicate headers OK');
    await open('html-preview');
    await p.evaluate(() => {
      window.events = [];
      window.gtag = (...args) => window.events.push(args);
    });
    const raw =
      '<script>parent.bad=1</script><style>body{color:red}</style><h1>Secret</h1><img src="https://example.invalid/pic"><a href="/away">go</a>';
    await p.locator('main textarea').fill(raw);
    const frame = p.frameLocator('main iframe');
    await frame.getByText('Secret').waitFor();
    assert.equal(await frame.locator('script,a[href]').count(), 0);
    assert.equal(
      await frame.locator('h1').evaluate((el) => getComputedStyle(el).color),
      'rgb(255, 0, 0)',
    );
    assert.equal(await p.locator('main iframe').getAttribute('sandbox'), '');
    assert.equal((await download('下载源码')).toString(), raw);
    await btn('重置示例').click();
    assert(!(await p.locator('main textarea').inputValue()).includes('Secret'));
    const events = await p.evaluate(() => window.events);
    assert(events.some((e) => e[1] === 'tool_completed' && e[2].label === 'html-preview'));
    assert(!JSON.stringify(events).includes('Secret'));
    assert.deepEqual(errors, []);
    console.log('HTML isolation, original source, reset and analytics OK');
    await open('image-split');
    await p.getByText('微调分割线', { exact: true }).click();
    const line = p.getByLabel('竖线 1', { exact: true });
    const width = Number(await line.inputValue());
    await line.press('ArrowRight');
    const tile = Object.values(unzipSync(await download('打包下载 ZIP')))[0];
    assert.equal(Buffer.from(tile).readUInt32BE(16), width + 1);
    console.log('Split pixel adjustment OK');
    await open('image-to-pdf');
    const items = p.locator('main [draggable=true]');
    const second = await items.nth(1).innerText();
    await items.first().dragTo(items.nth(1));
    assert.equal((await items.first().innerText()).slice(3), second.slice(3));
    console.log('Drag and drop OK');
    await open('mermaid-preview');
    const src = p.getByLabel('Mermaid 源码');
    await src.fill('flowchart TD\n A --> B\n B --> ]');
    await btn('定位错误行').click();
    assert(await src.evaluate((el) => el.selectionEnd > el.selectionStart));
    console.log('Mermaid line selection OK');
    await open('markdown-to-image');
    await p.getByLabel('长图宽度').selectOption('1600');
    await p.getByLabel('排版样式').selectOption('warm');
    const picker = p.waitForEvent('filechooser');
    await btn('打开 Markdown 文件').click();
    await (
      await picker
    ).setFiles({
      name: 'long.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('Test content 1234\n\n'.repeat(220) + '# End'),
    });
    await p.waitForTimeout(500);
    const tiles = Object.values(unzipSync(await download('下载 PNG')));
    assert(tiles.length > 1);
    const end = Buffer.from(tiles.at(-1));
    assert.equal(end.readUInt32BE(16), 1600);
    assert(
      await p.evaluate(async (data) => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + data;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = 300;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(image, 0, 300 - image.height);
        return ctx.getImageData(0, 0, 1600, 300).data.some((n, i) => i % 4 === 0 && n < 120);
      }, end.toString('base64')),
    );
    console.log('Long image, last segment contains text OK');
    assert.deepEqual(errors, []);
  } catch (e) {
    console.log(errors, (await p.locator('main').innerText()).slice(0, 450));
    throw e;
  } finally {
    await browser.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
