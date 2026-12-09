import { planSegmentRoute } from "../../plan-route";

/**
 * `/{locale}/{country}/blumen-abo`: spec 049's plan page (TASK-482), on a route of its own so its
 * buy form's chunk is on no corridor or country page (TASK-566; `planSegmentRoute()` says why).
 */
const route = planSegmentRoute("blumen-abo");

export const revalidate = 3600;
export const generateStaticParams = route.generateStaticParams;
export const dynamicParams = false;
export const generateMetadata = route.generateMetadata;
export default route.Page;
