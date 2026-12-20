// Run against the static build with node tests/office.cjs. See docs/office.md.
const { chromium } = require('playwright');
const { PDFDocument, rgb, degrees } = require('pdf-lib');
const { unzipSync } = require('fflate');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:4190';

async function fixture(widths, rotate = false) {
  const doc = await PDFDocument.create();
  for (const width of widths) {
    const page = doc.addPage([width, 300]);
    page.drawRectangle({ x: 10, y: 10, width: 80, height: 80, color: rgb(1, 0, 0) });
    page.drawText('Page ' + width, { x: 30, y: 200, size: 16 });
    if (rotate) page.setRotation(degrees(90));
  }
  return {
    name: 'private-' + widths[0] + '.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  };
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1366, height: 980 } });
  const errors = [],
    requests = [];
  page.setDefaultTimeout(9500);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'warning' && /worker|pdf/i.test(m.text())) console.log(m.text().slice(0, 150));
  });
  await page.route('**/*', (r) => {
    const req = r.request();
    if (req.method() !== 'GET' || req.url().includes('private-')) requests.push(req.url());
    return req.url().startsWith(origin) ? r.continue() : r.abort();
  });
  const btn = (name) => page.getByRole('button', { name, exact: true });
  const click = (name) => btn(name).click();
  const label = (name) => page.getByLabel(name, { exact: true });
  const file = page.locator('input[type=file]');
  const visible = (text) => page.getByText(text, { exact: true }).first().waitFor();
  const open = async (slug) => {
    const path = '/tools/' + slug + '/';
    await page.goto(origin + path, { waitUntil: 'networkidle' });
    assert.equal(
      await page.locator('link[rel=canonical]').getAttribute('href'),
      'https://bayaba.top' + path,
    );
  };
  const checkWidth = async () =>
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'horizontal overflow ' + page.url(),
    );
  const take = async (name) => {
    if (process.env.CAPTURE) await page.screenshot({ path: '../office-' + name + '.png' });
  };
  const load = async (files) => {
    await file.setInputFiles(files);
    await page.locator('canvas').first().waitFor();
    await page.locator('fieldset:not([disabled])').waitFor();
  };
  const download = async (name) => {
    const [res] = await Promise.all([page.waitForEvent('download'), click(name)]);
    return fs.readFile(await res.path());
  };
  const widths = async (buffer) => (await PDFDocument.load(buffer)).getPages().map((p) => p.getWidth());
  const a = await fixture([201, 202, 203, 204]),
    b = await fixture([305, 306]);
  try {
    await open('pdf-merge');
    await take('start');
    await click('试用示例');
    await page.locator('canvas').nth(5).waitFor();
    await click('放大第1页');
    await page.getByRole('dialog').locator('canvas').waitFor();
    await click('下一页');
    await page.keyboard.press('Escape');
    await click('清空');
    await load([a, b]);
    await click('上移文件2');
    await page.locator('canvas').nth(5).waitFor();
    await take('merge');
    assert.deepEqual(await widths(await download('合并 PDF')), [305, 306, 201, 202, 203, 204]);
    await click('移除文件1');
    assert(await btn('合并 PDF').isDisabled());
    await file.setInputFiles({
      name: 'invalid.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('invalid'),
    });
    await page.locator('fieldset [role=alert]').waitFor();
    assert.equal(await page.locator('canvas').count(), 4);
    console.log('Merge, demo, preview, removal and invalid file passed');
    await open('pdf-split');
    await load(a);
    const archive = async (name) => Object.values(unzipSync(await download(name)));
    const parts = async () => Promise.all((await archive('拆分 PDF')).map(widths));
    assert.deepEqual(await parts(), [[201], [202], [203], [204]]);
    await click('按范围拆分');
    await label('导出页码').fill('3-4，1-2');
    assert.deepEqual(await parts(), [
      [203, 204],
      [201, 202],
    ]);
    await click('提取为一份');
    assert.deepEqual(await widths(await download('拆分 PDF')), [203, 204, 201, 202]);
    for (const bad of ['', '0', '1-6', '3-2', '2,2', '1,', 'a']) {
      await label('导出页码').fill(bad);
      assert(await btn('拆分 PDF').isDisabled(), bad);
    }
    await click('全选');
    await click('选择第2页');
    await click('反选');
    assert.deepEqual(await widths(await download('拆分 PDF')), [202]);
    await open('pdf-sort');
    await load(a);
    await click('后移第1页');
    assert.deepEqual(await widths(await download('下载排序后的 PDF')), [202, 201, 203, 204]);
    await click('倒序排列');
    assert.deepEqual(await widths(await download('下载排序后的 PDF')), [204, 203, 201, 202]);
    await click('恢复原顺序');
    await btn('查看第1页').dragTo(btn('查看第3页'));
    assert.deepEqual(await widths(await download('下载排序后的 PDF')), [202, 203, 201, 204]);
    await open('pdf-delete');
    await load(a);
    await click('全选');
    assert(await btn('下载保留页 PDF').isDisabled());
    await label('删除页码').fill('2-3');
    assert.deepEqual(await widths(await download('下载保留页 PDF')), [201, 204]);
    console.log('Split modes, page order, drag and drop, page deletion and validation passed');
    await open('pdf-to-image');
    await load(await fixture([200, 230], true));
    const imgs = await archive('导出图片');
    assert.equal(imgs.length, 2);
    assert.deepEqual(
      imgs.map((v) => [Buffer.from(v).readUInt32BE(16), Buffer.from(v).readUInt32BE(20)]),
      [
        [600, 400],
        [600, 460],
      ],
    );
    await click('JPG');
    await label('导出页码').fill('2');
    await page.locator('select').selectOption('1');
    const jpg = await download('导出图片');
    assert.equal(jpg.readUInt16BE(0), 0xffd8);
    const jpegSize = await page.evaluate(async (b) => {
      const img = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))]));
      return [img.width, img.height];
    }, jpg.toString('base64'));
    assert.deepEqual(jpegSize, [300, 230]);
    console.log('Rotated PNG archive and single JPEG passed');
    await open('text-diff');
    await click('试用示例');
    await visible('新增 1 行 · 删除 0 行 · 修改 1 行');
    await take('diff');
    const diff = (await download('下载差异 TXT')).toString();
    assert(diff.includes('6 月 15 日') && !diff.includes('完成首页优化'));
    await label('原文').fill('Alpha\n你好 👋');
    await label('修改后').fill(' alpha \n你好 👋');
    await label('忽略首尾空白').check();
    await label('忽略大小写').check();
    await visible('按当前规则，两份文本一致');
    await label('仅显示差异').check();
    await open('text-dedupe');
    await file.setInputFiles({
      name: 'private-sample.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('  A \r\na\r\nA\r\n\r\n北京\r\n北京'),
    });
    await label('忽略大小写').check();
    assert.equal((await download('下载 TXT')).toString(), '  A \n北京');
    await open('text-clean');
    await label('原文').fill(' ＡＢＣ　Ｄ   123\t00 \n\n\n 开\u200b始');
    await label('全角字母、数字和标点转半角').check();
    await label('清除零宽空格和 BOM').check();
    assert.equal(await label('处理结果').inputValue(), 'ABC D 123 00\n开始');
    await label('连续空行保留一行').check();
    assert.equal(await label('处理结果').inputValue(), 'ABC D 123 00\n\n开始');
    console.log('Text comparison, UTF-8 import, deduplication and cleaning passed');
    await page.goto(origin, { waitUntil: 'networkidle' });
    await take('home');
    await click('搜索工具');
    for (const [q, expected] of Object.entries({
      合并pdf: 'PDF 合并',
      拆分: 'PDF 拆分',
      pdf页面排序: 'PDF 排序',
      删除pdf页面: 'PDF 删页',
      'PDF 转 jpg': 'PDF 转图片',
      对比: '文本对比',
      去重: '文本去重',
      清理文本: '文本清洗',
    })) {
      await page.getByRole('combobox').fill(q);
      await page.getByRole('option').first().getByText(expected).first().waitFor();
    }
    for (const slug of [
      'pdf-merge',
      'pdf-sort',
      'pdf-split',
      'pdf-delete',
      'pdf-to-image',
      'text-diff',
      'text-clean',
      'text-dedupe',
    ]) {
      await page.setViewportSize({ width: 375, height: 860 });
      await open(slug);
      await click('试用示例');
      if (slug.startsWith('pdf')) await page.locator('canvas').first().waitFor();
      if (slug === 'pdf-split') await take('mobile');
      for (const width of [375, 320, 768]) {
        await page.setViewportSize({ width, height: 860 });
        await checkWidth();
      }
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log('Search, mobile and network checks passed');
  } catch (e) {
    console.error((await page.locator('main').innerText()).slice(-650), errors);
    throw e;
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
