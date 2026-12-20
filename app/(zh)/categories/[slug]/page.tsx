import { topicRoutes } from '@/components/topic-page';

const routes = topicRoutes('categories');
export const generateStaticParams = routes.generateStaticParams;
export const generateMetadata = routes.generateMetadata;
export default routes.Page;
