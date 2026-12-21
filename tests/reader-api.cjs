// Local Pages handler, temporary D1 and simulated HTTPS, DNS and speech endpoints.
const { Miniflare } = require('miniflare');
const { buildSync } = require('esbuild');
const assert = require('node:assert/strict');
const site = 'https://bayaba.top';
const script = buildSync({
  stdin: {
    contents:
      "import {onRequest} from './functions/api/reader';export default {fetch(request,env){return onRequest({request,env})}}",
    resolveDir: process.cwd(),
  },
  bundle: true,
  format: 'esm',
  write: false,
}).outputFiles[0].text;
const story = Array.from(
  { length: 12 },
  (_, i) => '第' + i + '段。文章记录了远行中遇到的人和事，也讲到了归乡的故事。',
).join('\n');
const fixtures = {
  '/ld':
    '<article>内容摘要。</article><script type="application/ld+json">' +
    JSON.stringify({ '@graph': [{ headline: '旅行', articleBody: story }] }) +
    '</script>',
  '/next':
    '<div id="__next"></div><script id="__NEXT_DATA__">' +
    JSON.stringify({ props: { pageProps: { post: { content: story } } } }) +
    '</script>',
  '/nuxt':
    '<script id="__NUXT_DATA__">' +
    JSON.stringify([{ article: 1 }, { articleBody: 2 }, story]) +
    '</script>',
  '/dynamic': '<div id="root">Loading...</div><script src="/app.js"></script>',
  '/locked': '<h1>请先登录</h1><script>' + JSON.stringify({ articleBody: story }) + '</script>',
  '/paid': '<script>' + JSON.stringify({ isAccessibleForFree: false, articleBody: story }) + '</script>',
  '/gb': Buffer.concat([
    Buffer.from('<meta charset="gb2312"><article>'),
    Buffer.from('d6d0cec4', 'hex'),
    Buffer.from('</article>'),
  ]),
  '/site': '<div id="js_content"><p>微信正文。</p><p hidden>广告</p></div><aside>推荐</aside>',
  '/full': '<nav>menu</nav><div>Outside</div><article>Inside</article>',
  '/density': '<main><p>摘录。</p></main><section><p>' + story + '</p></section>',
  '/gate': '<h1>环境异常</h1><div>完成验证后即可继续访问</div>',
  '/empty': '<nav>menu</nav>',
  '/encoding': Buffer.from([0, 0, 0, 0]),
};
let calls = 0,
  seq = 0;
const mf = new Miniflare({
  script,
  modules: true,
  compatibilityDate: '2024-07-01',
  d1Databases: ['AUDIENCE_DB'],
  bindings: { AZURE_SPEECH_KEY: 'dummy', AZURE_SPEECH_REGION: 'eastus', READER_MONTHLY_LIMIT: '1024' },
  outboundService: async (req) => {
    const u = new URL(req.url);
    if (u.hostname === 'cloudflare-dns.com')
      return Response.json({
        Status: 0,
        Answer: [
          {
            type: 1,
            data: u.searchParams.get('name') === 'private.example.org' ? '192.168.1.4' : '93.184.216.34',
          },
        ],
      });
    if (u.hostname === 'eastus.tts.speech.microsoft.com') {
      assert.equal(req.headers.get('Ocp-Apim-Subscription-Key'), 'dummy');
      const body = await req.text();
      assert(!body.includes('<break'));
      calls++;
      return new Response('fake', { headers: { 'Content-Type': 'audio/mpeg' } });
    }
    assert.equal(u.hostname, 'example.org');
    assert.equal(req.headers.get('Cookie'), null);
    if (fixtures[u.pathname])
      return new Response(fixtures[u.pathname], { headers: { 'Content-Type': 'text/html' } });
    if (u.pathname === '/redirect') return Response.redirect('https://private.example.org/');
    return new Response(
      '<html><head><title>Story</title></head><body><nav>Hidden</nav><article><p>Hello World!</p><script>bad()</script><p>Another sentence.</p></article></body></html>',
      { headers: { 'Content-Type': 'text/html' } },
    );
  },
});
const post = (data, origin = site) =>
  mf.dispatchFetch(site + '/api/reader', {
    method: 'POST',
    headers: {
      'CF-Connecting-IP': data.kind === 'article' ? '192.0.2.' + (20 + seq++) : '192.0.2.11',
      Origin: origin,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
async function run() {
  const url = 'https://example.org';
  const res = await post({ url, kind: 'article' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.title, 'Story');
  assert.equal(body.text, 'Hello World!\n\nAnother sentence.');
  for (const bad of [
    url + '/redirect',
    'https://127.0.0.1/',
    'https://private.example.org/',
    'file:///tmp/sample',
    'http://example.org/',
    'https://user:pass@example.org/',
  ])
    assert.equal((await post({ kind: 'article', url: bad })).status, 422);
  async function extract(path, mode = 'auto', metrics = false) {
    const response = await post({ kind: 'article', url: url + path, mode, metrics });
    return response.json();
  }
  for (const path of ['/next', '/nuxt', '/ld']) {
    const result = await extract(path);
    assert.equal(result.method, 'structured', path);
    assert.equal(result.text, story.replaceAll('\n', '\n\n'));
    assert(result.score >= 80);
  }
  for (const [path, reason] of Object.entries({
    '/dynamic': 'dynamic',
    '/locked': 'restricted',
    '/gate': 'restricted',
    '/paid': 'restricted',
    '/empty': 'empty',
    '/encoding': 'encoding',
  }))
    assert.equal((await extract(path)).error, reason, path);
  assert.equal((await extract('/gb')).text, '中文');
  assert.equal((await extract('/site')).text, '微信正文。');
  assert.match((await extract('/density')).text, /第7段/);
  assert.equal((await extract('/full', 'full')).text, 'Outside\n\nInside');
  assert.equal((await extract('/', 'standard')).method, 'standard');
  for (const path of ['/ld', '/ld', '/empty']) await extract(path, 'auto', true);
  const stats = await mf.getD1Database('AUDIENCE_DB');
  const totals = await stats.prepare('SELECT * FROM reader_extractions ORDER BY outcome').all();
  assert.deepEqual(
    totals.results.map(({ day, ...row }) => row),
    [
      { mode: 'auto', outcome: 'empty', n: 1 },
      { mode: 'auto', outcome: 'high', n: 2 },
    ],
  );
  const data = {
    kind: 'speech',
    voice: 'zh-CN-XiaoxiaoNeural',
    text: '<break/>',
    client: crypto.randomUUID(),
    rate: 1,
  };
  assert.equal((await post(data, 'https://example.net')).status, 403);
  assert.equal((await post({ ...data, text: 'a'.repeat(3001) })).status, 400);
  assert.equal((await post({ ...data, voice: 'bad' })).status, 400);
  const long = await post({ ...data, text: '字'.repeat(1000) });
  assert.equal(long.status, 200);
  assert.equal(await long.text(), 'fakefakefake');
  const results = await Promise.all(Array.from({ length: 4 }, () => post(data)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 200, 429, 429]);
  for (const r of results.filter((r) => r.status === 429)) assert.equal((await r.json()).error, 'quota');
  const capped = await post({ ...data, text: '1234567890', client: crypto.randomUUID() });
  assert.equal(capped.status, 429);
  assert.equal((await capped.json()).error, 'quota');
  const db = await mf.getD1Database('AUDIENCE_DB');
  const saved = await db.prepare('SELECT * FROM reader_usage').all();
  assert.equal(saved.results.length, 3);
  assert(!JSON.stringify(saved).includes('break'));
  assert.equal(calls, 5);
  console.log(
    'URL checks, HTML extraction, SSML escaping, chunking and concurrent D1 reservations passed',
  );
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => mf.dispose());
