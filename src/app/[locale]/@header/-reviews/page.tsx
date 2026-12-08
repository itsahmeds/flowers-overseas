import type { ReactElement } from "react";

import { RouteHeader } from "../../route-header";

/**
 * The header of the reviews page, `/{locale}/{reviews}` (spec 043 §5.3 A; spec 022a §5.4;
 * TASK-373, TASK-539). Next fills the slot from the rewritten `/{locale}/-reviews`
 * (`src/lib/reviews-routes.ts`), so the slot mirrors `-reviews` as it mirrors `-search`. Out of
 * any destination's context. `@switcher` answers the internal segment with no page of its own in
 * other locales, so its links are the locale homes, which `[]` draws here too.
 */
export default async function ReviewsHeader({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<ReactElement> {
  const { locale } = await params;
  return <RouteHeader locale={locale} segments={[]} switcherSegments={[]} />;
}
