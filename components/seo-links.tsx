import Link from 'next/link';
import { sectionName, topicPath, topics, topicTools } from '@/lib/topics';
import { toolContent } from '@/lib/tool-content';

export function ToolHelp({ id }: { id: string }) {
  const copy = toolContent[id];
  const links = topics.filter((t) => topicTools(t).some((tool) => tool.id === id));
  return (
    <>
      {copy && (
        <section data-tool-help className="mt-8 rounded-2xl border p-5 text-sm leading-6 sm:p-7">
          <h2 className="text-lg font-semibold">{copy.title}</h2>
          <ol className="my-4 list-decimal space-y-2 pl-5">
            {copy.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <details className="border-t pt-4">
            <summary className="cursor-pointer font-medium">{copy.question}</summary>
            <p className="mt-2 text-muted-foreground">{copy.answer}</p>
          </details>
        </section>
      )}
      {links.length > 0 && (
        <nav className="mt-6 grid gap-3 text-sm">
          {links.map((t) => (
            <Link key={t.slug} href={topicPath(t)} className="hover:underline">
              <span className="mr-3 text-muted-foreground">{sectionName[t.section]}</span>
              {t.title} →
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
export function Explore() {
  return (
    <section className="my-8">
      <h2 className="text-xl font-bold">按任务查找工具</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {topics
          .filter((t) => t.section === 'solutions')
          .map((t) => (
            <Link
              key={t.slug}
              href={topicPath(t)}
              className="rounded-2xl border p-5 hover:border-indigo-500"
            >
              <strong>{t.title} →</strong>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{t.description}</p>
            </Link>
          ))}
      </div>
      <div className="mt-5 grid gap-3 text-sm">
        {topics
          .filter((t) => t.section === 'guides')
          .map((t) => (
            <Link key={t.slug} href={topicPath(t)} className="hover:underline">
              {t.title}
            </Link>
          ))}
      </div>
    </section>
  );
}
