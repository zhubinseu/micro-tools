'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Button } from '@/components/ui/button';
import { useReader, event } from '@/hooks/use-reader';
import { cloudLimit, cloudVoices, dailyLimit } from '@/lib/reader-voices';
import type { Article, ExtractionMode } from '@/lib/reader-article';
import { eligible } from '@/lib/visits';
import { english } from '@/lib/locale';
import { field, panel, row, hint } from './writing';

const ImageText = dynamic(() => import('./image-to-text'), { ssr: false });
const example = [
  '清晨的街道还很安静。沿着小河向前走，可以听到树上的鸟鸣。',
  '点击任意一段，从这里开始朗读。',
].join('\n\n');
const api = '/api/reader';
const limit = 100000;
const tabs = ['文字输入', '网页链接', '导入文件', '图片朗读'];
const badArticle = '未能提取正文，请粘贴文字或导入静态 HTML。';
const methods = {
  site: '站点规则',
  structured: '结构化正文',
  standard: 'Readability',
  density: '段落密度',
  full: '全文',
};
const reasons: Record<string, string> = {
  invalid: '请输入公开的 HTTPS 文章链接。',
  format: '链接未返回 HTML，请检查网址。',
  restricted: '网站限制访问或要求登录，请粘贴有权阅读的正文。',
  dynamic: '网页可能需要运行脚本，请打开原文并复制正文。',
  large: '文件超过 3 MB、页面过于复杂或正文超过 10 万字符，请分段粘贴。',
  encoding: '无法识别编码，请转存为 UTF-8 后导入。',
  timeout: '读取超时，请稍后重试。',
  network: '无法读取网页，请检查链接或稍后重试。',
  redirects: '网页跳转过多，请粘贴最终网址。',
  empty: '未找到正文，请切换提取方式或粘贴原文。',
};
const quota = '已达到使用上限，请稍后再试或使用普通朗读。';
function clientId() {
  const key = 'bayaba.reader.id';
  try {
    const id = localStorage.getItem(key) || crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}
async function post(body: object, signal: AbortSignal) {
  return fetch(api, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
    credentials: 'omit',
  });
}
export default function Reader({ ocrText }: { ocrText?: string }) {
  const embedded = ocrText !== undefined;
  const [text, write] = useState(ocrText ?? '');
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [options, expand] = useState(false);
  const [sample, mark] = useState(false);
  const [title, heading] = useState('');
  const [tab, choose] = useState(0);
  const [url, address] = useState('');
  const [source, origin] = useState('');
  const [lang, select] = useState('auto');
  const [rate, speed] = useState(1);
  const [ready, enable] = useState(false);
  const [cloud, mode] = useState(false);
  const [tone, change] = useState(0);
  const [audio, save] = useState('');
  const [busy, wait] = useState(false);
  const [error, warn] = useState('');
  const [reading, view] = useState(false);
  const preview = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController>();
  const count = Array.from(text).length;
  const zh = (text.match(/\p{Script=Han}/gu) || []).length;
  const latin = (text.match(/[A-Za-z]+/g) || []).length;
  const language =
    lang === 'auto'
      ? zh || latin
        ? zh >= latin
          ? 'zh-CN'
          : 'en-US'
        : english
          ? 'en-US'
          : 'zh-CN'
      : lang;
  const reader = useReader(text.length <= limit ? text : '', language, rate, sample, embedded);
  const { index, chunks } = reader;
  const voice = cloudVoices[(language === 'zh-CN' ? 0 : 2) + tone];
  const minutes = Math.ceil((zh / 240 + latin / 150) / rate);
  const checkService = !embedded || cloud;
  useEffect(() => {
    if (!checkService) return;
    const c = new AbortController();
    fetch(api, { signal: c.signal, cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => enable(data.enabled === true))
      .catch(() => {});
    return () => {
      c.abort();
      controller.current?.abort();
    };
  }, [checkService]);
  useEffect(
    () => () => {
      if (audio) URL.revokeObjectURL(audio);
    },
    [audio],
  );
  useEffect(() => {
    const box = preview.current;
    const active = box?.querySelector<HTMLElement>('[aria-current=true]');
    if (box && active) box.scrollTop = active.offsetTop - box.clientHeight / 3;
  }, [index, reading]);
  function reset() {
    reader.reset();
    save('');
    warn('');
    view(false);
  }
  const [strategy, setStrategy] = useState<ExtractionMode>('auto');
  const [info, describe] = useState<Article>();
  const last = useRef<File | string>();
  function update(value: string, name = '', link = '', isSample = false) {
    reset();
    describe(undefined);
    last.current = undefined;
    write(value);
    heading(name);
    origin(link);
    mark(isSample);
    reader.select('');
  }
  async function load(file?: File, link = url) {
    if (busy) return;
    const c = new AbortController();
    controller.current = c;
    wait(true);
    warn('');
    reader.stop();
    try {
      let result: { title: string; text: string } | Article;
      if (file) {
        if (file.size > 3000000) throw Error('large');
        const { decodeArticle, extractArticle } = await import('@/lib/reader-article');
        const raw = decodeArticle(new Uint8Array(await file.arrayBuffer()));
        result = /\.html?$/i.test(file.name)
          ? extractArticle(raw, strategy)
          : { text: raw, title: file.name };
      } else {
        let address: URL;
        try {
          address = new URL(link);
        } catch {
          throw Error('invalid');
        }
        if (address.protocol !== 'https:' || address.username || address.password)
          throw Error('invalid');
        address.hash = '';
        const response = await post(
          { kind: 'article', url: address.href, mode: strategy, metrics: eligible() },
          c.signal,
        );
        if (response.status === 429) {
          warn(quota);
          return;
        }
        if (!response.ok) throw Error((await response.json()).error);
        result = await response.json();
      }
      if (!result.text?.trim()) throw Error('empty');
      if (result.text.length > limit) throw Error('large');
      if (!c.signal.aborted) {
        update(result.text, result.title, file ? '' : link);
        if ('score' in result) {
          describe(result);
          last.current = file || link;
        }
        choose(0);
      }
    } catch (e) {
      const key = e instanceof Error ? e.message : '';
      if (!c.signal.aborted)
        warn(Object.prototype.hasOwnProperty.call(reasons, key) ? reasons[key] : badArticle);
    } finally {
      wait(false);
    }
  }
  async function generate() {
    if (busy || !ready || !text.trim() || count > cloudLimit) return;
    const c = new AbortController();
    controller.current = c;
    wait(true);
    warn('');
    reader.stop();
    const format = sample ? 'sample' : 'mp3';
    event('started', format, embedded);
    try {
      const result = await post({ kind: 'speech', client: clientId(), voice, rate, text }, c.signal);
      if (result.status === 429) {
        warn(quota);
        return;
      }
      if (!result.ok || !result.headers.get('content-type')?.includes('audio/mpeg')) throw Error();
      const blob = await result.blob();
      if (!blob.size) throw Error();
      if (!c.signal.aborted) {
        save(URL.createObjectURL(blob));
        event('completed', format, embedded);
      }
    } catch {
      if (!c.signal.aborted) {
        warn('合成失败，请稍后重试或切换到普通朗读。');
        event('failed', format, embedded);
      }
    } finally {
      wait(false);
    }
  }
  const audioRef = useRef<HTMLAudioElement>(null);
  const start = () => {
    view(true);
    reader.toggle();
  };
  const playbackLabel =
    reader.state === 'playing'
      ? '暂停'
      : reader.state === 'paused'
        ? '继续'
        : index
          ? '从此处读到结尾'
          : '朗读全文';
  const restart = !cloud && chunks.length > 1 && (index > 0 || reader.state !== 'idle') && (
    <Button
      variant="outline"
      size="sm"
      disabled={busy || !reader.supported}
      onClick={() => {
        view(true);
        reader.play(0);
      }}
    >
      从头朗读
    </Button>
  );
  const progress = (
    <span className={hint}>
      {'全文进度'} {chunks.length ? index + 1 : 0} / {chunks.length}
    </span>
  );
  const importing = tab === 3;
  const tooLong = text.length > limit || (cloud && count > cloudLimit);
  function switchMode(next: boolean) {
    reader.stop();
    audioRef.current?.pause();
    mode(next);
    warn('');
  }
  return (
    <div className="min-w-0 space-y-4">
      <div
        className={embedded || importing ? 'space-y-3' : 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]'}
      >
        {embedded && (
          <div className="space-y-2 border-t pt-3">
            <div className={row}>
              <Button
                size="sm"
                disabled={busy || !reader.supported || !chunks.length}
                onClick={() => {
                  if (cloud) switchMode(false);
                  reader.toggle();
                }}
              >
                {playbackLabel}
              </Button>
              {restart}
              {(reader.state !== 'idle' || reader.trialPlaying) && (
                <Button size="sm" variant="outline" onClick={reader.reset}>
                  停止
                </Button>
              )}
              <Button
                size="sm"
                variant={cloud ? 'default' : 'outline'}
                disabled={busy || !text.trim()}
                aria-pressed={cloud}
                onClick={() => {
                  switchMode(!cloud);
                  expand(false);
                }}
              >
                转 MP3
              </Button>
              {!cloud && (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-expanded={options}
                  onClick={() => expand(!options)}
                >
                  朗读设置
                </Button>
              )}
            </div>
            {!cloud && chunks.length > 1 && progress}
            {!cloud && (
              <p className={hint}>
                {reader.supported
                  ? reader.voice?.localService
                    ? '当前使用本机音色。'
                    : '在线或系统音色可能将文字发送给语音服务商。'
                  : '此浏览器不支持普通朗读。'}
              </p>
            )}
            {tooLong && <p role="alert">超出当前模式上限，请分段处理。</p>}
            {reader.error && <p role="alert">朗读失败，请更换音色或检查设备语音设置。</p>}
            {error && <p role="alert">{error}</p>}
            {busy && <p role="status">正在处理，请稍候…</p>}
          </div>
        )}
        {!embedded && (
          <section className={panel}>
            <div className={row}>
              {tabs.map((t, i) => (
                <Button
                  key={i}
                  disabled={busy}
                  size="sm"
                  variant={i === tab ? 'default' : 'outline'}
                  aria-pressed={i === tab}
                  onClick={() => {
                    if (i === 3) {
                      reader.stop();
                      audioRef.current?.pause();
                    }
                    choose(i);
                  }}
                >
                  {t}
                </Button>
              ))}
              <Button
                size="sm"
                disabled={busy || !!text}
                variant="ghost"
                data-sample=""
                onClick={() => {
                  update(example, '', '', true);
                  choose(0);
                }}
              >
                试用示例
              </Button>
            </div>
            {importing ? (
              <div className="space-y-3">
                <p className={hint}>识别成功后将替换朗读正文。核对文字后，点击朗读全文。</p>
                <ImageText
                  onImport={(value) => {
                    update(value);
                    mode(false);
                    choose(0);
                    requestAnimationFrame(() => bodyRef.current?.focus());
                  }}
                />
              </div>
            ) : (
              <>
                {(tab !== 0 || info) && (
                  <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm">
                    <div className={row}>
                      <label className="flex flex-wrap items-center gap-2">
                        {'提取方式'}
                        <select
                          className="rounded-md border bg-white p-2"
                          disabled={busy}
                          value={strategy}
                          onChange={(e) => setStrategy(e.target.value as ExtractionMode)}
                        >
                          <option value="auto">智能提取</option>
                          <option value="standard">标准提取</option>
                          <option value="full">全文提取</option>
                        </select>
                      </label>
                      {tab === 0 && info && (
                        <Button
                          size="sm"
                          disabled={busy}
                          variant="secondary"
                          onClick={() => {
                            const v = last.current;
                            if (v) void (typeof v === 'string' ? load(undefined, v) : load(v));
                          }}
                        >
                          重新提取
                        </Button>
                      )}
                    </div>
                    <p className={hint}>
                      {strategy === 'auto'
                        ? '自动比较多种结果，优先保留完整正文。'
                        : strategy === 'standard'
                          ? '使用 Readability 过滤页面杂项。'
                          : '保留更多页面文字，可能包含无关内容。'}
                    </p>
                    {tab === 0 && info && (
                      <p role="status" className={info.score < 60 ? 'text-amber-800' : 'text-slate-700'}>
                        {methods[info.method]} · {'质量估分'} {info.score}/100 ·{' '}
                        {info.score >= 80
                          ? '较高，建议核对首尾。'
                          : info.score >= 60
                            ? '一般，请检查是否漏段。'
                            : '偏低，建议换一种方式重新提取。'}
                      </p>
                    )}
                  </div>
                )}
                {tab === 1 && (
                  <form
                    className="space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void load();
                    }}
                  >
                    <input
                      type="url"
                      maxLength={2048}
                      required
                      disabled={busy}
                      value={url}
                      className={field}
                      aria-label="文章网址"
                      placeholder="https://…"
                      onChange={(e) => address(e.target.value)}
                    />
                    <p className={hint}>
                      仅输入公开 HTTPS 文章。链接将发送至本站服务器，请勿粘贴含令牌或个人信息的网址。登录页、动态页面和付费内容可能无法提取。
                    </p>
                    <Button type="submit" disabled={busy}>
                      提取正文
                    </Button>
                  </form>
                )}
                {tab === 2 && (
                  <label className="block space-y-2 text-sm">
                    本机导入 HTML 或 TXT · 最大 3 MB
                    <input
                      type="file"
                      accept=".txt,.html,.htm"
                      disabled={busy}
                      className={field}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void load(file);
                      }}
                    />
                  </label>
                )}
                {tab !== 0 && !!text && <p className={hint}>导入成功后会替换当前正文。</p>}
                {title && <h2 className="break-words font-semibold">{title}</h2>}
                {source && <p className={hint + ' break-all'}>{source}</p>}
                <div className={row}>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busy || !chunks.length}
                    onClick={() => {
                      reader.stop();
                      view(!reading);
                    }}
                  >
                    {reading ? '编辑正文' : '分段阅读'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busy || (!text && !url)}
                    onClick={() => {
                      update('');
                      address('');
                      choose(0);
                    }}
                  >
                    清空
                  </Button>
                  <span className={hint}>
                    {count} {'字符'} · ≈ {minutes} 分钟
                  </span>
                </div>
                {reading ? (
                  <div ref={preview} className="relative h-80 overflow-y-auto rounded-lg border p-2">
                    {chunks.slice(Math.max(0, index - 100), index + 101).map((chunk, k) => {
                      const i = Math.max(0, index - 100) + k;
                      return (
                        <button
                          key={i}
                          type="button"
                          aria-current={index === i}
                          className="block w-full rounded-lg p-3 text-left leading-7 [overflow-wrap:anywhere] hover:bg-muted aria-[current=true]:bg-primary/10 aria-[current=true]:text-primary"
                          onClick={() => (cloud || !reader.supported ? reader.move(i) : reader.play(i))}
                        >
                          {chunk}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <textarea
                    ref={bodyRef}
                    disabled={busy}
                    className={field + ' h-80 resize-y'}
                    value={text}
                    aria-label="朗读正文"
                    placeholder="粘贴文章，或从网页和文件提取正文…"
                    onChange={(e) => update(e.target.value, title, source)}
                  />
                )}
                {!cloud && reader.error && <p role="alert">朗读失败，请更换音色或检查设备语音设置。</p>}
                {error && (
                  <p role="alert" className="text-sm text-red-600">
                    {error}
                  </p>
                )}
                {busy && <p role="status">正在处理，请稍候…</p>}
                {(text.length > limit || (cloud && count > cloudLimit)) && (
                  <p role="alert">超出当前模式上限，请分段处理。</p>
                )}
              </>
            )}
          </section>
        )}
        {!importing && (!embedded || cloud || options) && (
          <fieldset disabled={busy} className={embedded ? 'min-w-0 space-y-3' : panel}>
            {!embedded && (
              <div className={row}>
                {['普通朗读', '高清 MP3'].map((label, i) => (
                  <Button
                    type="button"
                    key={i}
                    size="sm"
                    variant={cloud === !!i ? 'default' : 'outline'}
                    aria-pressed={cloud === !!i}
                    onClick={() => switchMode(!!i)}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            )}
            <label className="block text-sm">
              朗读语言
              <select
                className={field}
                value={lang}
                onChange={(e) => {
                  reset();
                  select(e.target.value);
                  reader.select('');
                }}
              >
                <option value="auto">
                  {'自动识别'} · {language}
                </option>
                <option value="zh-CN">普通话</option>
                <option value="en-US">English</option>
              </select>
            </label>
            {cloud ? (
              <label className="block text-sm">
                高清音色
                <select
                  className={field}
                  value={tone}
                  onChange={(e) => {
                    change(+e.target.value);
                    save('');
                  }}
                >
                  <option value={0}>{language === 'zh-CN' ? '晓晓 · 女声' : 'Jenny'}</option>
                  <option value={1}>{language === 'zh-CN' ? '云希 · 男声' : 'Guy'}</option>
                </select>
              </label>
            ) : (
              <>
                <label className="block text-sm">
                  设备音色
                  <select
                    className={field}
                    value={reader.voiceId}
                    onChange={(e) => {
                      reader.stop();
                      reader.select(e.target.value);
                    }}
                  >
                    <option value="">{reader.voice?.name || '系统默认'} · Auto</option>
                    {reader.voices.map((v, i) => (
                      <option key={i} value={v.voiceURI}>
                        {v.name} · {v.lang} · {v.localService ? '本机' : '在线'}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!reader.supported}
                  onClick={() => (reader.trialPlaying ? reader.stop() : reader.play(index, true))}
                >
                  {reader.trialPlaying ? '停止试听' : '试听音色'}
                </Button>
              </>
            )}
            <label className="block text-sm">
              语速 {rate}×
              <input
                className="w-full"
                type="range"
                min=".5"
                max="2"
                step=".1"
                value={rate}
                onChange={(e) => {
                  speed(+e.target.value);
                  save('');
                }}
              />
            </label>
            {cloud ? (
              <>
                <p className={hint}>
                  生成时会将正文发送到微软 Azure。请勿提交敏感内容。每浏览器每日最多 {dailyLimit} ·{' '}
                  {cloudLimit} 字符/次，失败也可能占用额度。
                </p>
                {!ready && <p className={hint}>高清合成尚未启用，可先使用普通朗读。</p>}
              </>
            ) : (
              <>
                <label className="block text-sm">
                  音量 {Math.round(reader.volume * 100)}%
                  <input
                    className="w-full"
                    type="range"
                    min="0"
                    max="1"
                    step=".05"
                    value={reader.volume}
                    onChange={(e) => reader.volumeTo(+e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  段间停顿 {reader.gap} ms
                  <input
                    className="w-full"
                    type="range"
                    min="0"
                    max="2000"
                    step="50"
                    value={reader.gap}
                    onChange={(e) => reader.setGap(+e.target.value)}
                  />
                </label>
                <p className={hint}>
                  {reader.voice?.localService
                    ? '当前使用本机音色。'
                    : '在线或系统音色可能将文字发送给语音服务商。'}{' '}
                  最多 10 万字符，语速和音量从下一段生效。
                </p>
                {!reader.supported && <p>此浏览器不支持普通朗读。</p>}
              </>
            )}
          </fieldset>
        )}
      </div>
      {!importing && (!embedded || cloud) && (
        <div
          className={
            embedded
              ? 'space-y-2'
              : 'sticky bottom-2 z-10 space-y-2 rounded-xl border bg-background p-3 shadow-lg'
          }
        >
          {cloud ? (
            <div className={row}>
              {audio ? (
                <>
                  <audio className="w-full min-w-0 sm:w-72" ref={audioRef} controls src={audio} />
                  <Button asChild>
                    <a
                      href={audio}
                      download="bayaba.mp3"
                      onClick={() => event('exported', sample ? 'sample' : 'mp3', embedded)}
                    >
                      下载 MP3
                    </a>
                  </Button>
                </>
              ) : (
                <Button
                  disabled={!ready || busy || !text.trim() || count > cloudLimit}
                  onClick={generate}
                >
                  生成 MP3
                </Button>
              )}
            </div>
          ) : (
            <>
              <input
                type="range"
                className="block w-full"
                aria-label="朗读进度"
                min="0"
                max={Math.max(0, chunks.length - 1)}
                value={index}
                disabled={!chunks.length || busy}
                onChange={(e) => reader.move(+e.target.value)}
              />
              <div className={row + ' justify-center'}>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!index || busy}
                  onClick={() => reader.move(index - 1)}
                >
                  上一段
                </Button>
                <Button size="sm" disabled={!reader.supported || !chunks.length || busy} onClick={start}>
                  {playbackLabel}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || index + 1 >= chunks.length}
                  onClick={() => reader.move(index + 1)}
                >
                  下一段
                </Button>
                <Button variant="ghost" size="sm" onClick={reader.reset}>
                  停止
                </Button>
                {restart}
                {progress}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
