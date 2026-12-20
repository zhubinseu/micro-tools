'use client';

import * as React from 'react';
import { LanguageSwitch } from '@/i18n/language-switch';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { Moon, Sun, Layers, Search } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useCommandPalette } from '@/components/command-palette';
import { trackThemeToggled } from '@/lib/analytics';

export function SiteHeader() {
  const { setTheme } = useTheme();
  const { setOpen: setPaletteOpen } = useCommandPalette();

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container flex h-16 max-w-6xl px-4 sm:px-8 items-center justify-between">
        <Link href="/" aria-label="Bayaba 工具箱" className="flex items-center gap-2">
          <Layers className="h-8 w-8 rounded-xl bg-indigo-600 p-1.5 text-white" />
          <span className="hidden min-[400px]:inline text-base font-bold tracking-tight sm:text-lg">Bayaba 工具箱</span>
        </Link>

        <nav className="flex items-center gap-3 md:gap-6 text-sm font-medium">
          <Link
            href="/"
            className="hidden sm:block text-foreground/70 transition-colors hover:text-foreground"
          >
            首页
          </Link>
          <Link
            href="/tools"
            className="text-foreground/60 transition-colors hover:text-foreground"
          >
            工具集
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger className="text-foreground/70 hover:text-foreground">
              娱乐
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center">
              <DropdownMenuItem asChild><Link href="/tools/mbti-test/">MBTI 人格测试</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href="/tools/sbti-test/">SBTI 趣味测评</Link></DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a href="https://game.bayaba.top/" target="_blank" rel="noreferrer">小游戏 ↗</a>
              </DropdownMenuItem>
              <p className="max-w-52 px-2 py-1 text-xs text-muted-foreground">
                游戏在新窗口打开。如遇超时，可先体验站内测评。
              </p>
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>

        <div className="flex items-center gap-0 sm:gap-2">
          <LanguageSwitch />
          {/* Command Palette 触发按钮 */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setPaletteOpen(true)}
            className="hidden h-9 gap-2 px-3 text-xs text-muted-foreground md:flex"
            aria-label="打开命令面板"
          >
            <Search className="h-3.5 w-3.5" />
            <span>搜索工具</span>
            <kbd className="pointer-events-none ml-1 inline-flex h-5 select-none items-center gap-0.5 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground opacity-100">
              <span className="text-xs">⌘</span>K
            </kbd>
          </Button>
          {/* 移动端仅显示图标 */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setPaletteOpen(true)}
            className="h-9 w-9 md:hidden"
            aria-label="打开命令面板"
          >
            <Search className="h-4 w-4" />
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon">
                <Sun className="h-5 w-5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                <Moon className="absolute h-5 w-5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
                <span className="sr-only">切换主题</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => { setTheme('light'); trackThemeToggled('light'); }}>
                浅色
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setTheme('dark'); trackThemeToggled('dark'); }}>
                深色
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setTheme('system'); trackThemeToggled('system'); }}>
                跟随系统
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
}
