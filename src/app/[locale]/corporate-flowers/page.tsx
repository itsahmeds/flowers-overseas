import { businessRoute } from "../business-route";

/**
 * `/{locale}/corporate-flowers`: the business page (spec 048 §2; TASK-480), on a route of its own so its
 * form's chunk is on no other page (TASK-566; `../business-route.tsx` says why). 404 for any
 * locale whose path this is not.
 */
const route = businessRoute("corporate-flowers");

export const revalidate = 3600;
export const generateStaticParams = route.generateStaticParams;
export const dynamicParams = false;
export const generateMetadata = route.generateMetadata;
export default route.Page;
