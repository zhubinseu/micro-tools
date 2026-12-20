'use client';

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
        访问统计在本机保存上次活动时间与去重标记，不记录输入内容。切换后将刷新页面，请先保存文件。此开关仅控制本站 GA4 和百度统计。
      </p>
      <button
        className="underline"
        onClick={() => {
          try {
            if (off) localStorage.removeItem(optOut);
            else {
              localStorage.setItem(optOut, '1');
              localStorage.removeItem('bayaba.visit.v1');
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
