'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

const preference = 'bayaba.language';

export function LanguageSwitch() {
  const path = usePathname() ?? '/';
  const english = /^\/en(?:\/|$)/.test(path);
  const target = english ? path.slice(3) || '/' : '/en' + path;
  const href = target.endsWith('/') ? target : target + '/';
  const lang = english ? 'zh-CN' : 'en';

  useEffect(() => {
    // Honour explicit deep links. Only the entry page follows a saved preference.
    if (location.pathname !== '/' || document.referrer.startsWith(location.origin + '/')) return;
    try {
      if (localStorage.getItem(preference) === 'en') {
        location.replace('/en/' + location.search + location.hash);
      }
    } catch {
      /* Storage may be disabled. */
    }
  }, []);

  return (
    <a
      className="inline-flex min-h-9 items-center rounded-md border px-2 text-sm font-medium hover:bg-muted"
      lang={lang}
      hrefLang={lang}
      href={href}
      title={english ? '切换到简体中文' : 'Switch to English'}
      onClick={(event) => {
        event.currentTarget.href = href + location.search + location.hash;
        try {
          localStorage.setItem(preference, lang);
        } catch {
          /* The anchor still works. */
        }
      }}
    >
      {english ? '中文' : 'EN'}
    </a>
  );
}
