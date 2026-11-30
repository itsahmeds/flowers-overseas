import { businessSentRoute } from "@/modules/business";

/**
 * `/{locale}/corporate-flowers/sent`: the business enquiry's sent page (spec 048 §2, AC-8; TASK-480). A route
 * file of its own, spec 011's pattern: `src/modules/business/ui/sent-route.tsx` says why, and
 * answers 404 for any locale whose path this is not. SSG, `noindex,nofollow`.
 */
const route = businessSentRoute(["corporate-flowers", "sent"]);

export const generateStaticParams = route.generateStaticParams;
export const dynamicParams = false;
export const generateMetadata = route.generateMetadata;
export default route.Page;
