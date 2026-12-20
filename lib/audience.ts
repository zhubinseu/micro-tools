// Only the first-party collector receives this rotating browser token.
export const browserKey = 'bayaba.audience.v1';
let last = '',
  lastTime = 0;
function channel() {
  if (!document.referrer) return 'direct';
  const host = new URL(document.referrer).hostname;
  if (host === location.hostname) return 'internal';
  if (/(^|\.)google\.[a-z.]+$/.test(host)) return 'google';
  for (const name of ['bing', 'baidu'])
    if (host === name + '.com' || host.endsWith('.' + name + '.com')) return name;
  return 'referral';
}
export function reportVisit(active: boolean, tool: string, success: boolean) {
  try {
    const now = Date.now();
    const signature = [active, tool, success].join('/');
    if (last === signature && now - lastTime < 60000) return;
    const saved = JSON.parse(localStorage.getItem(browserKey) || 'null');
    const id = saved?.until > now ? saved.id : crypto.randomUUID();
    const source = channel();
    const origin = source === 'internal' && saved?.source ? saved.source : source;
    localStorage.setItem(
      browserKey,
      JSON.stringify({
        id,
        until: saved?.until > now ? saved.until : now + 90 * 86400000,
        source: origin,
      }),
    );
    last = signature;
    lastTime = now;
    void fetch('/api/audience', {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, source: origin, active, tool, success }),
    }).catch(() => {});
  } catch {
    /* Storage and reporting must never interrupt the tool. */
  }
}
