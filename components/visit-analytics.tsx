'use client';

import { browserKey } from '@/lib/audience';
import { useEffect, useState } from 'react';
import { eligible, listen, optOut } from '@/lib/visits';
import { track } from '@/lib/analytics';

export function VisitAnalytics() {
  useEffect(() => {
    if (!eligible()) return;
    if (!window.gtag) {
      const w = window as Window & { dataLayer?: unknown[] };
      const queue = (w.dataLayer ??= []);
      window.gtag = function () {
        queue.push(arguments);
      };
      window.gtag('js', new Date());
      window.gtag('config', 'G-X7TDFWHR71');
      window._hmt ??= [];
      for (const src of [
        'https://www.googletagmanager.com/gtag/js?id=G-X7TDFWHR71',
        'https://hm.baidu.com/hm.js?e454b73e32373f77a75fc4a10608150d',
      ]) {
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        document.head.append(script);
      }
    }
    return listen(track);
  }, []);
  return null;
}

export function VisitPreference() {
  const [off, setOff] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    try {
      if (location.hostname === 'bayaba.top' && (eligible() || localStorage.getItem(optOut) === '1'))
        setOff(localStorage.getItem(optOut) === '1');
    } catch {
      /* Storage disabled. */
    }
  }, []);
  if (off === null) return null;
  return (
    <div className="mt-2">
      <p>
        本站用每 90 天轮换的随机浏览器标识、工具代号、操作状态、来源分类和时间估算访客与留存。统计库保留最近 90 天的活动记录，不记录文件名或输入内容。切换后刷新本页，请先保存文件。此开关控制本站访问统计、GA4 和百度统计，不控制广告。
      </p>
      <button
        className="underline"
        onClick={() => {
          try {
            if (off) localStorage.removeItem(optOut);
            else {
              localStorage.setItem(optOut, '1');
              localStorage.removeItem('bayaba.visit.v1');
              localStorage.removeItem(browserKey);
            }
            location.reload();
          } catch {
            setError(true);
          }
        }}
      >
        {off ? '恢复此浏览器的访问统计' : '排除此浏览器的访问统计'}
      </button>
      {error && <p role="alert">无法保存设置，请检查浏览器存储权限。</p>}
    </div>
  );
}
