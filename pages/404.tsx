import Head from 'next/head';

// Cloudflare Pages serves one static 404 document for both route trees.
export default function MissingPage() {
  return (
    <main style={{ fontFamily: 'system-ui', textAlign: 'center', margin: '15vh auto' }}>
      <Head>
        <title>404 · Bayaba Tools</title>
        <meta name="robots" content="noindex" />
      </Head>
      <h1>404</h1>
      <p lang="zh-CN">
        页面不存在。<a href="/">返回首页</a>
      </p>
      <p lang="en">
        Page not found. <a href="/en/">Back home</a>
      </p>
    </main>
  );
}
