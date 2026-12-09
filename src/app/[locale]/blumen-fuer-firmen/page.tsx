import { businessRoute } from "../business-route";

/**
 * `/{locale}/blumen-fuer-firmen`: the business page (spec 048 §2; TASK-480), on a route of its own so its
 * form's chunk is on no other page (TASK-566; `../business-route.tsx` says why). 404 for any
 * locale whose path this is not.
 */
const route = businessRoute("blumen-fuer-firmen");

export const revalidate = 3600;
export const generateStaticParams = route.generateStaticParams;
export const dynamicParams = false;
export const generateMetadata = route.generateMetadata;
export default route.Page;
