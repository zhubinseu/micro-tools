// Run after npm run build with out/ served at port 4190.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const origin = 'http://127.0.0.1:4190';
const site = 'https://bayaba.top';

function readQuiz(path) {
  const code = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const quiz = {};
  new Function('exports', code)(quiz);
  return quiz;
}
function quizParity() {
  const [zh, en] = ['', 'generated/en/'].map((prefix) => readQuiz(prefix + 'lib/mbti-data.ts'));
  for (const mode of ['express', 'precision']) {
    const q = zh.getQuestions(mode);
    assert.deepEqual(
      q.map((x) => x.id),
      en.getQuestions(mode).map((x) => x.id),
    );
    for (let i = 0; i < q.length; i++) {
      const answers = q.map((_, j) => (j === i ? 'B' : 'A'));
      assert.deepEqual(
        zh.calculateScores(q, answers),
        en.calculateScores(en.getQuestions(mode), answers),
      );
    }
  }
  const [a, b] = ['', 'generated/en/'].map((prefix) => readQuiz(prefix + 'lib/sbti-data.ts'));
  for (const choice of ['A', 'B', 'C']) {
    const answers = Array(30).fill(choice);
    const scores = a.calculateSbtiScores(answers);
    assert.deepEqual(scores, b.calculateSbtiScores(answers));
    for (const drink of ['A', 'C', null])
      assert.equal(
        a.matchSbtiPersonality(scores, drink).personality.code,
        b.matchSbtiPersonality(scores, drink).personality.code,
      );
  }
}
async function run() {
  quizParity();
  const paths = [
    '/',
    '/tools/',
    ...['categories','solutions','guides'].flatMap(section =>
      fs.readdirSync('out/'+section, { withFileTypes: true }).filter(f=>f.isDirectory()).map(f=>'/'+section+'/'+f.name+'/')),
    ...fs
      .readdirSync('out/tools', { withFileTypes: true })
      .filter((f) => f.isDirectory())
      .map((f) => '/tools/' + f.name + '/'),
  ];
  const map = fs.readFileSync('out/sitemap.xml', 'utf8');
  assert.equal(map.split('<loc>').length - 1, paths.length * 2);
  for (const p of paths)
    for (const prefix of ['', '/en']) {
      const url = site + prefix + p;
      const html = fs.readFileSync('out' + prefix + p + 'index.html', 'utf8').split('</head>')[0];
      assert(html.includes('<html lang="' + (prefix ? 'en' : 'zh-CN') + '"'), url);
      assert(html.includes('rel="canonical" href="' + url + '"'), url);
      assert(map.includes('<loc>' + url + '</loc>'));
      for (const [lang, alt] of [
        ['zh-CN', p],
        ['en', '/en' + p],
        ['x-default', p],
      ])
        assert(html.includes('hrefLang="' + lang + '" href="' + site + alt + '"'), url);
      if (prefix) assert(!/\p{Script=Han}/u.test(html), url);
    }
  console.log('Quiz parity and metadata OK', paths.length * 2);
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (r) =>
      r
        .request()
        .url()
        .startsWith(origin + '/')
        ? r.continue()
        : r.abort(),
    );
    const open = async (path) => {
      await page.goto(origin + path, { waitUntil: 'load' });
      await page.waitForTimeout(250);
    };
    const button = (name) => page.getByRole('button', { name, exact: true });
    for (const p of paths) {
      await open('/en' + p);
      await page.getByText('Loading tool…', { exact: true }).waitFor({ state: 'hidden' });
      const content = await page.locator('main').innerText();
      if (/\p{Script=Han}/u.test(content))
        errors.push([p, content.match(/.{0,16}\p{Script=Han}.{0,16}/gu)]);
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth))
        errors.push('overflow ' + p);
      const bad = await page
        .locator('main a[href^="/"]')
        .evaluateAll((links) => links.map((a) => a.pathname).filter((p) => !p.startsWith('/en/')));
      if (bad.length) errors.push([p, bad]);
    }
    console.log('English mobile routes', errors);
    await open('/tools/pdf-merge/?src=test#demo');
    await button('选择语言').click();
    await page.getByRole('menuitemradio', { name: 'English' }).click();
    await page.waitForURL(origin + '/en/tools/pdf-merge/?src=test#demo');
    await button('Try sample').click();
    await button('Merge PDF').waitFor();
    await Promise.all([page.waitForEvent('download'), button('Merge PDF').click()]);
    await open('/');
    await page.waitForURL(origin + '/en/');
    await button('Search tools').click();
    await page.getByRole('combobox').fill('证件照');
    await page.getByRole('option').filter({ hasText: 'ID Photo Maker' }).first().click();
    await page.waitForURL('**/en/tools/id-photo/');
    await Promise.all([page.waitForEvent('download'), button('Download ID photo').click()]);
    await button('Language').click();
    await page.getByRole('menuitemradio', { name: '简体中文' }).click();
    await page.waitForURL('**/tools/id-photo/');
    await open('/');
    await button('搜索工具').click();
    await page.getByRole('combobox').fill('Merge PDF');
    await page.getByRole('option').filter({ hasText: 'PDF 合并' }).first().click();
    await page.waitForURL(origin + '/tools/pdf-merge/');
    const draft = '我的草稿 · Keep this text';
    await page.evaluate(value => localStorage.setItem('markdown-editor:doc', value), draft);
    await open('/en/tools/markdown-editor/');
    await page.locator('.cm-content').getByText(draft, { exact: true }).first().waitFor();
    assert.deepEqual(errors, []);
    console.log('Language, search and downloads OK');
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
