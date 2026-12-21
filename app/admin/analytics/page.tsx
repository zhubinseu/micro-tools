'use client';
import { useEffect, useState, useRef } from 'react';
import {
  Activity,
  Layers,
  RefreshCw,
  Download,
  LogOut,
  Users,
  MousePointerClick,
  CheckCircle2,
  Timer,
  LockKeyhole,
} from 'lucide-react';
import { getToolById } from '@/lib/registry';
import { date, demo, labels, pct, series, sourceNames, type Metric, type Report } from './model';

const metrics = Object.keys(labels) as Metric[];
const icons = [Users, Timer, MousePointerClick, CheckCircle2];
const panel = 'rounded-2xl border border-slate-200 bg-white shadow-sm';
const button =
  'rounded-lg border bg-white px-3 py-2 text-sm font-medium flex items-center gap-2 hover:bg-slate-100 disabled:opacity-50';
const number = (n: number) => n.toLocaleString('zh-CN');
const toolName = (id: string) => getToolById(id)?.name ?? id;

function ExtractionStats({ r }: { r: Report }) {
  const rows = r.extractions || [];
  const names: Record<string, string> = {
    invalid: '链接无效',
    encoding: '编码异常',
    dynamic: '动态页面',
    restricted: '访问受限',
    timeout: '超时',
    large: '超出限制',
    format: '格式不符',
    network: '网络异常',
    empty: '无正文',
    redirects: '跳转过多',
  };
  const failures = new Map<string, number>();
  for (const { outcome, n } of rows)
    if (names[outcome]) failures.set(outcome, (failures.get(outcome) || 0) + n);
  return (
    <section className="mt-4 space-y-2 rounded-xl border bg-white p-4 text-sm">
      <h2 className="font-semibold">网页朗读提取</h2>
      <p className="text-xs text-slate-500">
        按链接请求次数统计，重新提取另计。成功表示返回正文，低分表示估分低于 60。
      </p>
      {!rows.length && <p>暂无提取数据</p>}
      {Object.entries({ all: '全部', auto: '智能', standard: '标准', full: '全文' }).map(
        ([key, label]) => {
          const selected = rows.filter((t) => key === 'all' || t.mode === key);
          const count = (codes?: string[]) =>
            selected.reduce((n, t) => n + (!codes || codes.includes(t.outcome) ? t.n : 0), 0);
          const total = count(),
            ok = count(['high', 'medium', 'low']);
          return total ? (
            <p key={key}>
              {label} · 成功 {ok} / {total}（{pct(ok, total)}） · 低分 {count(['low'])}
            </p>
          ) : null;
        },
      )}
      {failures.size > 0 && (
        <p className="text-amber-800">
          失败原因　{[...failures].map(([k, n]) => names[k] + ' ' + n).join(' · ')}
        </p>
      )}
    </section>
  );
}
function Trend({ r, metric }: { r: Report; metric: Metric }) {
  const rows = series(r),
    peak = Math.max(1, ...rows.map((d) => d[metric]));
  const [index, setIndex] = useState(-1);
  const selected = rows[index] ?? rows[rows.length - 1];
  const points = rows.map((d, i) => [
    rows.length === 1 ? 350 : 12 + (676 * i) / (rows.length - 1),
    186 - (160 * d[metric]) / peak,
  ]);
  const path = 'M' + points.map((p) => p.join(' ')).join(' L');
  return (
    <section className={panel + ' min-w-0 p-5'}>
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="font-semibold">{labels[metric]}趋势</h2>
        <span className="text-sm text-slate-500">
          {date(selected.day)}　<b className="text-indigo-600">{number(selected[metric])}</b>
        </span>
      </div>
      <div className="relative mt-5">
        <svg
          viewBox="0 0 700 200"
          preserveAspectRatio="none"
          className="h-52 w-full"
          role="img"
          aria-label={labels[metric] + '每日变化'}
        >
          <defs>
            <linearGradient id="shade" x2="0" y2="1">
              <stop stopColor="#6366f1" stopOpacity=".23" />
              <stop offset="1" stopColor="#6366f1" stopOpacity=".01" />
            </linearGradient>
          </defs>
          {[26, 66, 106, 146, 186].map((y) => (
            <path key={y} d={'M0 ' + y + 'H700'} stroke="#e2e8f0" strokeDasharray="4 4" />
          ))}
          {rows.length > 1 ? (
            <>
              <path d={path + ' V186 H12 Z'} fill="url(#shade)" />
              <path d={path} fill="none" stroke="#4f46e5" strokeWidth="3" strokeLinejoin="round" />
            </>
          ) : (
            <rect
              x={310}
              y={points[0][1]}
              height={186 - points[0][1]}
              width={80}
              rx="6"
              fill="#c7d2fe"
            />
          )}
          {points.map(([x, y], i) => (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={selected.day === rows[i].day ? 6 : 3}
              fill="#4f46e5"
              stroke="white"
              strokeWidth="2"
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex">
          {rows.map((row, i) => (
            <button
              key={row.day}
              aria-label={date(row.day) + ' ' + row[metric]}
              onFocus={() => setIndex(i)}
              onMouseEnter={() => setIndex(i)}
              onClick={() => setIndex(i)}
              className="min-w-0 flex-1 hover:bg-indigo-500/5"
            />
          ))}
        </div>
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-500">
        {rows
          .filter((_, i) => rows.length < 10 || (i % 7 === 0 && i < 27) || i === 29)
          .map((d) => (
            <span key={d.day}>{date(d.day).slice(5)}</span>
          ))}
      </div>
    </section>
  );
}

function exportDays(r: Report, sample: boolean) {
  const csv = [
    ['日期', ...Object.values(labels)],
    ...series(r).map((d) => [date(d.day), ...metrics.map((m) => d[m])]),
  ]
    .map((line) => line.join(','))
    .join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  link.download = (sample ? 'demo-' : '') + 'bayaba-' + date(r.today) + '-' + r.span + 'd.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

export default function Dashboard() {
  const [days, setDays] = useState(7),
    [metric, select] = useState<Metric>('visitors');
  const [r, set] = useState<Report | null>(null),
    [error, fail] = useState(''),
    [busy, wait] = useState(false);
  const [sample, preview] = useState(false),
    [key, login] = useState(''),
    [version, reload] = useState(0);
  const [sort, order] = useState<'users' | 'completed'>('users');
  const [ready, start] = useState(false);
  const pass = useRef<HTMLInputElement>(null);
  useEffect(() => {
    preview(new URLSearchParams(location.search).get('demo') === '1');
    start(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    if (sample) {
      set(demo(days));
      fail('');
      wait(false);
      return;
    }
    const controller = new AbortController();
    let loading = false;
    async function read() {
      if (loading || document.hidden) return;
      loading = true;
      wait(true);
      try {
        const res = await fetch('/api/audience?days=' + days, {
          cache: 'no-store',
          headers: key ? { Authorization: 'Bearer ' + key } : {},
          signal: controller.signal,
          redirect: 'error',
        });
        if (res.status === 401) {
          if (key) fail('访问密钥无效，请重新输入。');
          else fail('');
          set(null);
          return;
        }
        if (res.status === 403) throw Error('预览站已关闭正式数据接口。请使用演示模式。');
        if (res.status === 503) throw Error('统计服务尚未就绪，请检查 D1 绑定、数据表和访问密钥。');
        if (!res.ok) throw Error();
        const data: Report = await res.json();
        if (data.span !== days || !data.total) throw Error();
        if (!controller.signal.aborted) {
          set(data);
          fail('');
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          set(null);
          fail(
            e instanceof Error && /^[预统]/.test(e.message)
              ? e.message
              : '暂时无法读取数据，请稍后重试。',
          );
        }
      } finally {
        loading = false;
        if (!controller.signal.aborted) wait(false);
      }
    }
    void read();
    const timer = key ? setInterval(read, 60000) : undefined;
    document.addEventListener('visibilitychange', read);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', read);
    };
  }, [days, sample, key, version, ready]);
  function reset(show: boolean) {
    set(null);
    fail('');
    login('');
    preview(show);
    history.replaceState(null, '', show ? '?demo=1' : location.pathname);
  }
  return (
    <div className="min-h-screen text-sm tabular-nums">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-4 sm:px-8">
          <div className="flex items-center gap-2 text-lg font-bold">
            <Layers className="text-indigo-600" />
            Bayaba{' '}
            <span className="ml-2 border-l pl-4 text-sm font-medium text-slate-500">运营看板</span>
          </div>
          {sample ? (
            <button onClick={() => reset(false)} className={button}>
              退出演示
            </button>
          ) : key ? (
            <button className={button} onClick={() => reset(false)}>
              <LogOut size={15} />
              退出
            </button>
          ) : null}
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-8">
        {sample && (
          <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900">
            演示模式 · 以下均为模拟数据，不代表正式站流量。
          </div>
        )}
        {!r ? (
          <section className={panel + ' mx-auto mt-12 max-w-md p-8'}>
            <LockKeyhole className="mb-5 text-indigo-600" />
            <h1 className="text-2xl font-semibold">访问运营看板</h1>
            <p role="status" className="my-4 leading-6 text-slate-500">
              {busy || !ready
                ? '正在连接统计服务…'
                : error || '请输入管理员访问密钥，仅在当前页面内存中使用。'}
            </p>
            {ready && !busy && (!error || error.startsWith('访问')) ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = pass.current!.value.trim();
                  pass.current!.value = '';
                  login(value);
                  reload((v) => v + 1);
                }}
              >
                <input
                  className="w-full rounded-lg border p-3"
                  required
                  ref={pass}
                  type="password"
                  autoComplete="off"
                  placeholder="访问密钥"
                  aria-label="访问密钥"
                />
                <button className="mt-3 w-full rounded-lg bg-indigo-600 p-3 text-white">进入看板</button>
              </form>
            ) : (
              <button disabled={busy} className={button} onClick={() => reload((v) => v + 1)}>
                重新连接
              </button>
            )}
            <button className="mt-5 text-indigo-600 hover:underline" onClick={() => reset(true)}>
              浏览演示数据 →
            </button>
          </section>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold">访问概览</h1>
                <p className="mt-2 text-xs text-slate-500">
                  {date(r.today - r.span + 1)} 至 {date(r.today)} · 北京时间 ·{' '}
                  {new Date(r.now * 1000).toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai' })}{' '}
                  更新
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="flex rounded-lg border bg-white p-1">
                  {[1, 7, 30].map((d) => (
                    <button
                      key={d}
                      aria-pressed={days === d}
                      onClick={() => setDays(d)}
                      className="rounded-md px-3 py-1.5 aria-pressed:bg-indigo-600 aria-pressed:text-white"
                    >
                      {d === 1 ? '今天' : '近' + d + '天'}
                    </button>
                  ))}
                </div>
                <button
                  className={button}
                  disabled={busy}
                  onClick={() => reload((v) => v + 1)}
                  aria-label="刷新"
                >
                  <RefreshCw size={16} className={busy ? 'animate-spin' : ''} />
                </button>
                <button className={button} onClick={() => exportDays(r, sample)}>
                  <Download size={16} />
                  导出 CSV
                </button>
              </div>
            </div>
            {!r.total.visitors && (
              <p className="mb-4 rounded-lg bg-sky-50 p-4">已连接数据库。所选时段暂无访问记录。</p>
            )}
            <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
              <section className="col-span-2 rounded-2xl bg-slate-900 p-5 text-white lg:col-span-1">
                <div className="flex items-center gap-2 text-emerald-300">
                  <Activity size={18} />
                  实时活跃
                </div>
                <div className="my-3 text-3xl font-semibold">{number(r.live)}</div>
                <div className="text-xs text-slate-300">近 5 分钟 · 去重浏览器</div>
              </section>
              {metrics.map((m, i) => {
                const Icon = icons[i];
                return (
                  <button
                    key={m}
                    aria-pressed={metric === m}
                    onClick={() => select(m)}
                    className={
                      panel +
                      ' p-4 text-left aria-pressed:border-indigo-500 aria-pressed:ring-1 aria-pressed:ring-indigo-500'
                    }
                  >
                    <div className="flex items-center justify-between gap-1 text-slate-600">
                      {labels[m]}
                      <Icon size={17} className="text-indigo-500" />
                    </div>
                    <div className="my-3 text-3xl font-semibold">{number(r.total[m])}</div>
                    <div className="text-xs text-slate-500">
                      {i === 0
                        ? '按周期去重估算'
                        : i === 3
                          ? '成功占比 ' + pct(r.total.completed, r.total.users)
                          : '占访客 ' + pct(r.total[m], r.total.visitors)}
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="grid gap-5 lg:grid-cols-[1.8fr_1fr]">
              <Trend key={r.span} r={r} metric={metric} />
              <section className={panel + ' p-5'}>
                <h2 className="mb-5 font-semibold">流量来源</h2>
                {r.channels.map((c) => (
                  <div key={c.source} className="mb-3">
                    <div className="mb-1 flex justify-between">
                      <span>{sourceNames[c.source]}</span>
                      <span>
                        {number(c.visitors)}　{pct(c.visitors, r.total.visitors)}
                      </span>
                    </div>
                    <div className="h-1.5 rounded bg-slate-100">
                      <div
                        className="h-full rounded bg-teal-500"
                        style={{ width: pct(c.visitors, r.total.visitors) }}
                      />
                    </div>
                  </div>
                ))}
                <p className="text-xs text-slate-500">按周期内首次记录的来源归类</p>
              </section>
              <section className={panel + ' min-w-0 p-5'}>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h2 className="font-semibold">工具使用排行</h2>
                  <select
                    aria-label="排序"
                    className="rounded-lg border p-2 text-xs"
                    value={sort}
                    onChange={(e) => order(e.target.value as typeof sort)}
                  >
                    <option value="users">按使用人数</option>
                    <option value="completed">按成功人数</option>
                  </select>
                </div>
                <div className="max-h-80 overflow-auto">
                  <table className="w-full text-right text-xs sm:text-sm">
                    <thead className="sticky top-0 bg-white text-slate-500">
                      <tr>
                        <th className="pb-3 text-left">工具</th>
                        <th>使用</th>
                        <th>成功</th>
                        <th>成功率</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...r.ranking]
                        .sort((a, b) => b[sort] - a[sort])
                        .map((t, i) => (
                          <tr key={t.tool} className="border-t">
                            <td className="py-3 text-left">
                              <span className="mr-2 text-slate-400">{i + 1}</span>
                              {toolName(t.tool)}
                            </td>
                            <td>{number(t.users)}</td>
                            <td>{number(t.completed)}</td>
                            <td className="text-teal-700">{pct(t.completed, t.users)}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className={panel + ' p-5'}>
                <h2 className="font-semibold">新访客留存</h2>
                {[1, 7].map((g) => {
                  const c = r.cohorts.find((item) => item.gap === g);
                  return (
                    <div className="mt-5 border-b pb-5" key={g}>
                      <p className="text-slate-500">{g === 1 ? '次日' : '第 7 日'}留存</p>
                      <div className="mt-2 text-2xl font-semibold">
                        {c ? pct(c.retained, c.base) : '待观察'}
                      </div>
                      {c && (
                        <p className="mt-1 text-xs text-slate-500">
                          {number(c.base)} 位到期访客中有 {number(c.retained)} 位回访
                        </p>
                      )}
                    </div>
                  );
                })}
                <p className="mt-4 text-xs leading-5 text-slate-500">
                  以近 90
                  天内首次出现、且首访落在所选时段的浏览器为准，统计指定日再次访问的比例。今天的数据仍在变化。
                </p>
              </section>
            </div>
            <ExtractionStats r={r} />
            \n{' '}
            <footer className="py-6 text-xs leading-5 text-slate-500">
              真人访客按前台互动估算，同一浏览器在周期内只计一次。点击指标卡切换趋势。
              {!sample && '每分钟自动刷新。'}
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
