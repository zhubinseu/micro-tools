import { topicRoutes } from '@/components/topic-page';

const routes = topicRoutes('guides');
export const generateStaticParams = routes.generateStaticParams;
export const generateMetadata = routes.generateMetadata;
export default routes.Page;
