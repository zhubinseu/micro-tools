import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { pageLinks } from '@/i18n/urls';
import { absoluteUrl, SITE_NAME, SITE_LOCALE } from '@/lib/seo';
import { topicPath, topics, topicTools, sectionName, type Section } from '@/lib/topics';
import { TrackableLink } from '@/components/trackable-link';

export function topicRoutes(section: Section) {
  const pages = topics.filter((t) => t.section === section);
  type Props = { params: { slug: string } };
  function read({ params }: Props) {
    return pages.find((t) => t.slug === params.slug) ?? notFound();
  }
  function generateMetadata(props: Props): Metadata {
    const t = read(props);
    const url = absoluteUrl(topicPath(t));
    const { title, description } = t;
    return {
      title,
      description,
      alternates: pageLinks(url),
      openGraph: {
        title,
        description,
        url,
        locale: SITE_LOCALE,
        siteName: SITE_NAME,
        type: section === 'guides' ? 'article' : 'website',
      },
      twitter: { card: 'summary', title, description },
    };
  }
  function Page(props: Props) {
    const t = read(props);
    const tools = topicTools(t);
    const related = topics.filter((p) => p !== t && topicTools(p).some((tool) => tools.includes(tool)));
    return (
      <article className="container max-w-4xl px-5 py-10 sm:py-16">
        <nav className="flex gap-3 text-sm text-muted-foreground">
          <Link href="/tools/" className="hover:underline">
            所有工具
          </Link>
          <span>/</span>
          {sectionName[section]}
        </nav>
        <h1 className="mt-6 text-3xl font-bold tracking-tight">{t.title}</h1>
        <p className="mt-4 leading-7 text-muted-foreground">{t.description}</p>
        <div className="my-8 grid gap-3 sm:grid-cols-2">
          {tools.map((tool) => (
            <TrackableLink
              key={tool.id}
              href={`/tools/${tool.id}/`}
              toolId={tool.id}
              category={tool.category}
              source={t.slug}
              className="rounded-xl border p-5 hover:border-indigo-500 first:bg-indigo-50 first:dark:bg-indigo-950"
            >
              <strong>{tool.name} ↗</strong>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{tool.description}</p>
            </TrackableLink>
          ))}
        </div>
        <h2 className="text-xl font-semibold">
          {section === 'categories' ? '如何选择工具' : '操作步骤'}
        </h2>
        <ol className="my-5 space-y-5">
          {t.steps.map((step, i) => (
            <li key={i} className="flex gap-4 leading-7">
              <span className="font-mono text-indigo-600 dark:text-indigo-300">0{i + 1}</span>
              <p>{step}</p>
            </li>
          ))}
        </ol>
        <nav className="mt-9 grid gap-4 border-t pt-6 text-sm">
          {related.map((p) => (
            <Link className="hover:underline" key={p.slug} href={topicPath(p)}>
              <span className="mr-3 text-muted-foreground">{sectionName[p.section]}</span>
              {p.title} →
            </Link>
          ))}
        </nav>
      </article>
    );
  }
  return { Page, generateMetadata, generateStaticParams: () => pages.map(({ slug }) => ({ slug })) };
}
