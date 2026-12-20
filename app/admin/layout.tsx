import '../globals.css';
export const metadata = {
  title: '运营看板 · Bayaba',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
