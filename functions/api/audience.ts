import { TOOL_REGISTRY } from '../../lib/registry';

const tools = new Set(TOOL_REGISTRY.map((t) => t.id));
const sources = new Set(['google', 'baidu', 'bing', 'referral', 'internal', 'direct']);
const headers = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' };
const reply = (status: number, data?: unknown) =>
  data ? Response.json(data, { status, headers }) : new Response(null, { status, headers });

interface Env {
  AUDIENCE_DB?: D1Database;
  DASHBOARD_KEY?: string;
}
export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (!local && url.origin !== 'https://bayaba.top') return reply(403);
  const db = env.AUDIENCE_DB;
  const key = env.DASHBOARD_KEY;
  if (!db || !key || key.length < 32) return reply(503, { error: 'setup' });
  const now = Math.floor(Date.now() / 1000);
  const today = Math.floor((now + 28800) / 86400);
  try {
    if (request.method === 'POST') {
      if (
        request.headers.get('Origin') !== url.origin ||
        (request.headers.has('Sec-Fetch-Site') &&
          request.headers.get('Sec-Fetch-Site') !== 'same-origin') ||
        request.headers.get('DNT') === '1' ||
        request.headers.get('Sec-GPC') === '1'
      )
        return reply(403);
      if (
        request.headers.get('Content-Type') !== 'application/json' ||
        Number(request.headers.get('Content-Length')) > 512 ||
        !request.body
      )
        return reply(400);
      const reader = request.body.getReader();
      const bytes = new Uint8Array(512);
      let length = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (length + value.length > bytes.length) {
          void reader.cancel();
          return reply(400);
        }
        bytes.set(value, length);
        length += value.length;
      }
      let body;
      try {
        body = JSON.parse(new TextDecoder().decode(bytes.subarray(0, length)));
      } catch {
        return reply(400);
      }
      if (!body || typeof body !== 'object') return reply(400);
      const { id, source, tool, success, active } = body;
      if (
        typeof id !== 'string' ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id) ||
        !sources.has(source) ||
        (tool !== '' && !tools.has(tool)) ||
        typeof active !== 'boolean' ||
        typeof success !== 'boolean' ||
        (success && !tool) ||
        (tool && !active)
      )
        return reply(400);
      await db
        .prepare(
          `INSERT INTO audience(day,visitor,tool,source,active,success,arrival,seen) VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(day,visitor,tool) DO UPDATE SET active=max(active,excluded.active),success=max(success,excluded.success),seen=max(seen,excluded.seen)`,
        )
        .bind(today, id, tool, source, +active, +success, now, now)
        .run();
      return reply(204);
    }
    if (request.method !== 'GET') return reply(405);
    const enc = new TextEncoder();
    const provided = enc.encode(request.headers.get('Authorization') || '');
    const expected = enc.encode('Bearer ' + key);
    if (provided.length !== expected.length || !crypto.subtle.timingSafeEqual(provided, expected))
      return reply(401);
    const span = Number(url.searchParams.get('days') || 7);
    if (![1, 7, 30].includes(span)) return reply(400);
    const start = today - span + 1;
    const query = (sql: string, ...params: number[]) => db.prepare(sql).bind(...params);
    const counts =
      "count(distinct visitor) visitors,count(distinct case when active=1 then visitor end) engaged,count(distinct case when tool<>'' then visitor end) users,count(distinct case when success=1 then visitor end) completed";
    const [total, daily, ranking, channels, live, cohorts] = await db.batch([
      query('SELECT ' + counts + ' FROM audience WHERE day>=?', start),
      query('SELECT day,' + counts + ' FROM audience WHERE day>=? GROUP BY day ORDER BY day', start),
      query(
        "SELECT tool,count(distinct visitor) users,count(distinct case when success=1 then visitor end) completed FROM audience WHERE day>=? AND tool<>'' GROUP BY tool ORDER BY users DESC,tool",
        start,
      ),
      query(
        'SELECT source,count(*) visitors FROM (SELECT source,row_number() over(partition by visitor order by day,arrival,tool) n FROM audience WHERE day>=?) WHERE n=1 GROUP BY source ORDER BY visitors DESC',
        start,
      ),
      query('SELECT count(distinct visitor) visitors FROM audience WHERE seen>=?', now - 300),
      query(
        `WITH firsts AS (SELECT visitor,min(day) d FROM audience WHERE day>=? GROUP BY visitor)
    SELECT offsets.gap,count(*) base,sum(EXISTS(SELECT 1 FROM audience a WHERE a.visitor=f.visitor AND a.day=f.d+offsets.gap)) retained
    FROM firsts f CROSS JOIN (SELECT 1 gap UNION ALL SELECT 7) offsets
    WHERE f.d>=? AND f.d+offsets.gap<=? GROUP BY offsets.gap`,
        today - 89,
        start,
        today,
      ),
    ]);
    const extractions = await query(
      'SELECT mode,outcome,sum(n) n FROM reader_extractions WHERE day>=? GROUP BY mode,outcome',
      start,
    )
      .all()
      .then((v) => v.results)
      .catch(() => []);
    return reply(200, {
      extractions,
      now,
      today,
      span,
      total: total.results[0],
      daily: daily.results,
      ranking: ranking.results,
      channels: channels.results,
      live: live.results[0].visitors,
      cohorts: cohorts.results,
    });
  } catch {
    return reply(503, { error: 'database' });
  }
};
