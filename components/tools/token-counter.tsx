'use client';
import { useEffect, useState } from 'react';
import { Workspace, hint, field } from './writing';
function Count({ text, encoding, budget }: { text: string; encoding: string; budget: number }) {
  const [n, set] = useState<number | null>(null);
  useEffect(() => {
    if (!text) return;
    let worker: Worker | undefined;
    const timer = setTimeout(() => {
      try {
        worker = new Worker(new URL('../../workers/token.worker.ts', import.meta.url));
        worker.onmessage = (e) => {
          clearTimeout(timeout);
          set(e.data);
          worker?.terminate();
        };
        worker.onerror = () => {
          clearTimeout(timeout);
          set(-1);
          worker?.terminate();
        };
        worker.postMessage({ text, encoding });
      } catch {
        set(-1);
      }
    }, 350);
    const timeout = setTimeout(() => {
      worker?.terminate();
      set(-1);
    }, 15000);
    return () => {
      clearTimeout(timer);
      clearTimeout(timeout);
      worker?.terminate();
    };
  }, [text, encoding]);
  const count = text ? n : 0;
  if (count === null) return <p role="status">正在本地分词…</p>;
  if (count < 0) return <p role="alert">分词失败或超时，请缩短文本后重试。</p>;
  return (
    <div aria-live="polite">
      <output className="text-3xl font-semibold">{count} tokens</output>
      {Number.isSafeInteger(budget) && budget > 0 ? (
        <>
          <progress className="my-4 w-full" max={budget} value={Math.min(count, budget)} />
          <p>
            {count > budget ? '超出预算' : '剩余额度'} {Math.abs(budget - count)}
          </p>
        </>
      ) : (
        <p>请输入正整数预算。</p>
      )}
    </div>
  );
}
export default function Counter() {
  const [encoding, select] = useState('o200k_base');
  const [budget, change] = useState('8192');
  return (
    <Workspace id="token-counter">
      {(text) => (
        <>
          <label className="block">
            分词编码
            <select className={field} value={encoding} onChange={(e) => select(e.target.value)}>
              <option>o200k_base</option>
              <option>cl100k_base</option>
            </select>
          </label>
          <label className="block">
            Token 预算
            <input
              type="number"
              min="1"
              className={field}
              value={budget}
              onChange={(e) => change(e.target.value)}
            />
          </label>
          <Count key={encoding + text} text={text} encoding={encoding} budget={Number(budget)} />
          <p className={hint}>仅统计输入文本，不含对话历史、系统消息和模型回复。</p>
        </>
      )}
    </Workspace>
  );
}
