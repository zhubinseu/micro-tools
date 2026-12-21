export const labels = {
  visitors: '真人访客',
  engaged: '有效访客',
  users: '使用工具人数',
  completed: '成功使用人数',
};
export type Metric = keyof typeof labels;
export type Counts = Record<Metric, number>;
export type Report = {
  extractions?: { mode: string; outcome: string; n: number }[];
  span: number;
  now: number;
  today: number;
  total: Counts;
  live: number;
  daily: (Counts & { day: number })[];
  ranking: { tool: string; users: number; completed: number }[];
  channels: { source: string; visitors: number }[];
  cohorts: { gap: number; base: number; retained: number }[];
};
export const sourceNames: Record<string, string> = {
  direct: '直接或未知',
  google: 'Google',
  bing: 'Bing',
  baidu: '百度',
  referral: '其他外链',
  internal: '站内跳转',
};
export const date = (day: number) => new Date(day * 86400000).toISOString().slice(0, 10);
export const pct = (value: number, total: number) =>
  total ? ((100 * value) / total).toFixed(1) + '%' : '—';
export function series(r: Report) {
  return Array.from({ length: r.span }, (_, i) => {
    const day = r.today + 1 - r.span + i;
    return (
      r.daily.find((x) => x.day === day) ?? { day, visitors: 0, engaged: 0, users: 0, completed: 0 }
    );
  });
}
export function demo(span: number): Report {
  const now = Math.floor(Date.now() / 1000),
    today = Math.floor((now + 28800) / 86400);
  const counts = (n: number) => ({
    visitors: n,
    engaged: Math.round(n * 0.81),
    users: Math.round(n * 0.62),
    completed: Math.round(n * 0.54),
  });
  const daily = Array.from({ length: span }, (_, i) => ({
    day: today - span + i + 1,
    ...counts(
      [
        418, 490, 440, 572, 610, 495, 630, 722, 655, 806, 720, 843, 902, 871, 936, 872, 980, 844, 945,
        1035, 921, 1016, 1128, 985, 1102, 1257, 1168, 1280, 1360, 1140,
      ][30 - span + i],
    ),
  }));
  const n = span === 1 ? 1140 : span === 7 ? 6860 : 21400;
  const ranking = [
    'image-compressor',
    'pdf-a3-to-a4',
    'markdown-to-word',
    'image-to-pdf',
    'id-photo',
    'html-preview',
    'excel-json',
    'image-split',
  ].map((tool, i) => {
    const users = Math.round(n * [0.21, 0.165, 0.132, 0.108, 0.092, 0.07, 0.045, 0.036][i]);
    return {
      tool,
      users,
      completed: Math.round(users * [0.95, 0.87, 0.84, 0.94, 0.78, 0.89, 0.91, 0.92][i]),
    };
  });
  return {
    span,
    today,
    now,
    daily,
    ranking,
    total: counts(n),
    live: 23,
    channels: ['google', 'direct', 'bing', 'baidu', 'referral'].map((source, i) => ({
      source,
      visitors: n * [0.4, 0.25, 0.15, 0.1, 0.1][i],
    })),
    cohorts:
      span === 1
        ? []
        : [
            { gap: 1, base: 3200, retained: 808 },
            ...(span === 30 ? [{ gap: 7, base: 7450, retained: 1012 }] : []),
          ],
  };
}
