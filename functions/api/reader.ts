import ipaddr from 'ipaddr.js';
import { extractArticle, decodeArticle, type ExtractionMode } from '../../lib/reader-article';
import { cloudVoices, cloudLimit, dailyLimit, monthlyLimit } from '../../lib/reader-voices';

interface Env {
  AUDIENCE_DB?: D1Database;
  AZURE_SPEECH_KEY?: string;
  AZURE_SPEECH_REGION?: string;
  READER_MONTHLY_LIMIT?: string;
}
const headers = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex',
  'X-Content-Type-Options': 'nosniff',
};
const reply = (status: number, error: string) => Response.json({ error }, { status, headers });
const encoder = new TextEncoder();

async function bytes(body: Request | Response, max: number) {
  if (!body.body || Number(body.headers.get('Content-Length')) > max) throw Error('large');
  const reader = body.body.getReader(),
    chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      void reader.cancel();
      throw Error('large');
    }
    chunks.push(value);
  }
  const data = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  return data;
}

// Guard every hop, including redirects. Only use public HTTPS DNS names.
// The actual connection uses Workers' public internet fetch, never local bindings.
async function validate(url: URL, signal: AbortSignal) {
  const host = url.hostname;
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.href.length > 2048 ||
    !/^(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/.test(host) ||
    /(?:^|\.)(?:localhost|local|internal|home|lan|test|invalid|onion)$/.test(host)
  )
    throw Error('invalid');
  const answers = await Promise.all(
    ['A', 'AAAA'].map(async (type) => {
      const r = await fetch('https://cloudflare-dns.com/dns-query?name=' + host + '&type=' + type, {
        headers: { Accept: 'application/dns-json' },
        redirect: 'manual',
        signal,
      });
      if (!r.ok) throw Error();
      const dns = (await r.json()) as { Status: number; Answer?: { type: number; data: string }[] };
      if (dns.Status !== 0) throw Error();
      return (dns.Answer || []).filter((a) => a.type === 1 || a.type === 28);
    }),
  );
  const ips = answers.flat();
  if (!ips.length || ips.some((a) => ipaddr.parse(a.data).range() !== 'unicast')) throw Error('invalid');
}

async function article(address: string, mode: ExtractionMode) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      throw Error('invalid');
    }
    for (let hop = 0; hop <= 5; hop++) {
      url.hash = '';
      await validate(url, controller.signal);
      const page = await fetch(url.href, {
        headers: { Accept: 'text/html, application/xhtml+xml' },
        redirect: 'manual',
        signal: controller.signal,
      });
      if ([301, 302, 303, 307, 308].includes(page.status) && page.headers.has('location')) {
        void page.body?.cancel();
        url = new URL(page.headers.get('location')!, url);
        continue;
      }
      const mime = page.headers.get('Content-Type') || '';
      if ([401, 403, 429, 451].includes(page.status)) throw Error('restricted');
      if (!page.ok) throw Error('network');
      if (!/^(text\/html|application\/xhtml\+xml)\s*(;|$)/i.test(mime.trim())) throw Error('format');
      return extractArticle(decodeArticle(await bytes(page, 3000000), mime), mode);
    }
    throw Error('redirects');
  } catch (e) {
    if (controller.signal.aborted) throw Error('timeout');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

const traffic = new Map<string, { until: number; count: number }>();
function limited(ip: string) {
  const now = Date.now();
  if (traffic.size >= 4096) for (const [k, v] of traffic) if (v.until <= now) traffic.delete(k);
  const previous = traffic.get(ip);
  if (previous && previous.until > now) return ++previous.count > 12;
  if (traffic.size >= 4096) return true;
  traffic.set(ip, { until: now + 60000, count: 1 });
  return false;
}
async function identity(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
}

// One SQL statement checks both budgets and reserves the entire request.
// Never persist the submitted text, URL, audio or raw IP address.
async function reserve(
  db: D1Database,
  client: string,
  ip: string,
  cost: number,
  limit: number,
  secret: string,
) {
  const day = new Date().toISOString().slice(0, 10),
    month = day.slice(0, 7);
  const user = await identity(day + ':' + client);
  const network = await identity(secret + ':' + day + ':' + ip);
  await db
    .prepare(
      'CREATE TABLE IF NOT EXISTS reader_usage(day TEXT NOT NULL,visitor TEXT NOT NULL,network TEXT NOT NULL,chars INTEGER NOT NULL)',
    )
    .run();
  const result = await db
    .prepare(
      'INSERT INTO reader_usage(day,visitor,network,chars) SELECT ?,?,?,? WHERE ' +
        '(SELECT count(*) FROM reader_usage WHERE day=? AND visitor=?) < ? AND ' +
        '(SELECT count(*) FROM reader_usage WHERE day=? AND network=?) < 15 AND ' +
        '(SELECT COALESCE(sum(chars),0) FROM reader_usage WHERE day>=?) + ? <= ?',
    )
    .bind(day, user, network, cost, day, user, dailyLimit, day, network, month, cost, limit)
    .run();
  if (result.meta.changes !== 1) return false;
  await db.prepare('DELETE FROM reader_usage WHERE day<?').bind(month).run();
  return true;
}

function escapeText(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
async function synthesize(text: string, voice: string, rate: number, env: Env) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 75000);
  try {
    // Bound each utterance to avoid the service's single-response duration limit.
    const tracks: Uint8Array[] = [];
    let rest = Array.from(text);
    while (rest.length) {
      let end = Math.min(420, rest.length);
      if (end < rest.length) {
        for (let i = end - 1; i > 250; i--)
          if (/[。！？.!?\s]/u.test(rest[i])) {
            end = i + 1;
            break;
          }
      }
      const part = rest.splice(0, end).join('');
      if (!part.trim()) continue;
      const body =
        '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="' +
        voice.slice(0, 5) +
        '"><voice name="' +
        voice +
        '"><prosody rate="' +
        rate +
        '">' +
        escapeText(part) +
        '</prosody></voice></speak>';
      const result = await fetch(
        'https://' + env.AZURE_SPEECH_REGION + '.tts.speech.microsoft.com/cognitiveservices/v1',
        {
          method: 'POST',
          redirect: 'manual',
          signal: controller.signal,
          body,
          headers: {
            'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY!,
            'Content-Type': 'application/ssml+xml',
            'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
            'User-Agent': 'BayabaReader',
          },
        },
      );
      if (!result.ok || !result.headers.get('content-type')?.startsWith('audio/')) throw Error();
      const track = await bytes(result, 4000000);
      if (!track.length) throw Error();
      tracks.push(track);
    }
    return new Response(new Blob(tracks), {
      headers: {
        ...headers,
        'Content-Type': 'audio/mpeg',
        'Content-Disposition': 'attachment; filename="bayaba.mp3"',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function record(db: D1Database, mode: ExtractionMode, outcome: string) {
  const day = Math.floor((Date.now() / 1000 + 28800) / 86400);
  await db.batch([
    db.prepare(
      'CREATE TABLE IF NOT EXISTS reader_extractions(day INTEGER,mode TEXT,outcome TEXT,n INTEGER NOT NULL,PRIMARY KEY(day,mode,outcome))',
    ),
    db
      .prepare(
        'INSERT INTO reader_extractions VALUES (?,?,?,1) ON CONFLICT(day,mode,outcome) DO UPDATE SET n=n+1',
      )
      .bind(day, mode, outcome),
    db.prepare('DELETE FROM reader_extractions WHERE day<?').bind(day - 89),
  ]);
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const origin = new URL(request.url).origin;
  const limit = Number(env.READER_MONTHLY_LIMIT || monthlyLimit);
  const enabled = !!(
    env.AUDIENCE_DB &&
    env.AZURE_SPEECH_KEY?.trim() &&
    /^[a-z0-9-]{2,40}$/.test(env.AZURE_SPEECH_REGION || '') &&
    Number.isSafeInteger(limit) &&
    limit > 0
  );
  if (request.method === 'GET') return Response.json({ enabled }, { headers });
  if (
    request.method !== 'POST' ||
    request.headers.get('Origin') !== origin ||
    request.headers.get('Content-Type') !== 'application/json'
  )
    return reply(403, 'origin');
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (limited(ip)) return reply(429, 'rate');
  let input;
  try {
    input = JSON.parse(new TextDecoder().decode(await bytes(request, 20000)));
  } catch {
    return reply(400, 'input');
  }
  if (input?.kind === 'article' && typeof input.url === 'string') {
    const mode = input.mode ?? 'auto';
    if (!['auto', 'standard', 'full'].includes(mode)) return reply(400, 'input');
    let response: Response, outcome: string;
    try {
      const result = await article(input.url, mode);
      outcome = result.score >= 80 ? 'high' : result.score >= 60 ? 'medium' : 'low';
      response = Response.json(result, { headers });
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      outcome = [
        'invalid',
        'encoding',
        'dynamic',
        'restricted',
        'timeout',
        'large',
        'format',
        'empty',
        'redirects',
      ].includes(code)
        ? code
        : 'network';
      response = reply(422, outcome);
    }
    if (
      input.metrics === true &&
      env.AUDIENCE_DB &&
      request.headers.get('DNT') !== '1' &&
      request.headers.get('Sec-GPC') !== '1'
    ) {
      const saved = record(env.AUDIENCE_DB, mode, outcome).catch(() => {});
      if (context.waitUntil) context.waitUntil(saved);
      else await saved;
    }
    return response;
  }
  if (input?.kind !== 'speech') return reply(400, 'input');
  if (!enabled) return reply(503, 'disabled');
  const { voice, rate, client, text } = input;
  if (
    typeof text !== 'string' ||
    !text.trim() ||
    Array.from(text).length > cloudLimit ||
    /[\x00-\x08\x0B\x0C\x0E-\x1F\uD800-\uDFFF]/u.test(text) ||
    !cloudVoices.includes(voice) ||
    typeof rate !== 'number' ||
    !Number.isFinite(rate) ||
    rate < 0.5 ||
    rate > 2 ||
    typeof client !== 'string' ||
    !/^[\da-f-]{36}$/i.test(client)
  )
    return reply(400, 'input');
  try {
    if (
      !(await reserve(
        env.AUDIENCE_DB!,
        client,
        ip,
        Array.from(text).length,
        limit,
        env.AZURE_SPEECH_KEY!,
      ))
    )
      return reply(429, 'quota');
  } catch {
    return reply(503, 'storage');
  }
  try {
    return await synthesize(text, voice, rate, env);
  } catch {
    return reply(502, 'speech');
  }
};
