import { pageLinks } from '@/i18n/urls';
import type { Metadata } from 'next';
import Script from 'next/script';
import '../globals.css';
import { ThemeProvider } from '@/components/theme-provider';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';
import { CommandPaletteProvider } from '@/components/command-palette';
import { absoluteUrl, buildWebSiteJsonLd, toJsonLdScript, SITE_URL, SITE_NAME, SITE_DESCRIPTION, SITE_KEYWORDS } from '@/lib/seo';

// 使用系统字体栈，避免构建时依赖 Google Fonts CDN
// 符合 Micro-Tools 的"本地优先、无外部依赖"理念

export const metadata: Metadata = {
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
    other: {
      ...(process.env.BING_SITE_VERIFICATION ? { 'msvalidate.01': process.env.BING_SITE_VERIFICATION } : {}),
      ...(process.env.BAIDU_SITE_VERIFICATION ? { 'baidu-site-verification': process.env.BAIDU_SITE_VERIFICATION } : {}),
    },
  },
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Bayaba 工具箱 | 免费图片压缩、PDF 处理与 AI 文稿转换',
    template: '%s | Bayaba 工具箱',
  },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  authors: [{ name: SITE_NAME }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  openGraph: {
    title: 'Bayaba 工具箱 | 免费图片压缩、PDF 处理与 AI 文稿转换',
    description: SITE_DESCRIPTION,
    type: 'website',
    locale: 'zh_CN',
    url: absoluteUrl(),
    siteName: SITE_NAME,
  },
  twitter: {
    card: 'summary',
    title: 'Bayaba 工具箱 | 免费图片压缩、PDF 处理与 AI 文稿转换',
    description: SITE_DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  alternates: pageLinks(absoluteUrl()),
};

// 站点级 JSON-LD（WebSite schema）
const websiteJsonLd = buildWebSiteJsonLd();

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        {/* 站点级结构化数据：WebSite schema */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: toJsonLdScript(websiteJsonLd) }}
        />
      </head>
      <body className="font-sans antialiased">
        {/* 百度统计 */}
        <Script id="baidu-analytics" strategy="afterInteractive">
          {`
            var _hmt = _hmt || [];
            (function() {
              var hm = document.createElement("script");
              hm.src = "https://hm.baidu.com/hm.js?e454b73e32373f77a75fc4a10608150d";
              var s = document.getElementsByTagName("script")[0];
              s.parentNode.insertBefore(hm, s);
            })();
          `}
        </Script>
        {/* Google tag (gtag.js) */}
        <Script
          async
          src="https://www.googletagmanager.com/gtag/js?id=G-X7TDFWHR71"
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', 'G-X7TDFWHR71');
          `}
        </Script>
        {/* 谷歌 AdSense */}
        <Script
          src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8985687724746847"
          strategy="afterInteractive"
          crossOrigin="anonymous"
        />
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <CommandPaletteProvider>
            <div className="relative flex min-h-screen flex-col">
              <SiteHeader />
              <main className="flex-1">{children}</main>
              <SiteFooter />
            </div>
          </CommandPaletteProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
