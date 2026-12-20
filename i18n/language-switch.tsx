'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { RadioItem, ItemIndicator } from '@radix-ui/react-dropdown-menu';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { browserLanguage, preference, readPreference, type Preference } from './language';

export function LanguageSwitch() {
  const path = usePathname() ?? '/';
  const english = /^\/en(?:\/|$)/.test(path);
  const [choice, setChoice] = useState<Preference>('auto');

  useEffect(() => {
    const sync = () => setChoice(readPreference(preference));
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('pageshow', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('pageshow', sync);
    };
  }, []);

  function choose(value: Preference) {
    setChoice(value);
    try {
      if (value === 'auto') localStorage.removeItem(preference);
      else localStorage.setItem(preference, value);
    } catch {
      // Navigation is still available without persistent preferences.
    }
    const next = value === 'auto' ? browserLanguage() : value;
    if ((next === 'en') === english) return;
    const url = new URL(location.href);
    url.pathname = english ? url.pathname.slice(3) || '/' : '/en' + url.pathname;
    location.assign(url.href);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="inline-flex min-h-9 items-center gap-1 rounded-md border px-2 text-sm font-medium hover:bg-muted"
        aria-label={english ? 'Language' : '选择语言'}
      >
        {english ? 'EN' : '中文'}
        <ChevronDown size={14} aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={choice}>
          {(['auto', 'zh-CN', 'en'] as const).map((value) => (
            <RadioItem
              key={value}
              value={value}
              lang={value === 'auto' ? undefined : value}
              className="relative flex cursor-pointer items-center rounded-sm py-2 pl-8 pr-3 text-sm outline-none focus:bg-accent"
              onSelect={() => choose(value)}
            >
              <ItemIndicator className="absolute left-2">
                <Check size={15} />
              </ItemIndicator>
              {value === 'auto'
                ? english
                  ? 'Auto (browser language)'
                  : '自动（跟随浏览器）'
                : value === 'en'
                  ? 'English'
                  : '简体中文'}
            </RadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
