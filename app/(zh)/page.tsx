import HomeContent from '@/components/home-content';
import { Explore } from '@/components/seo-links';
import { topics, topicPath } from '@/lib/topics';

export default function HomePage() {
  const categories = Object.fromEntries(
    topics.filter((t) => t.category).map((t) => [t.category!, topicPath(t)]),
  );
  return (
    <HomeContent categories={categories}>
      <Explore />
    </HomeContent>
  );
}
