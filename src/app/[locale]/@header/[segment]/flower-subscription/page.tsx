import type { ReactElement } from "react";

import { RouteHeader } from "../../../route-header";

/**
 * The header of `/{locale}/{country}/flower-subscription`, spec 049's plan page (spec 043 §5.3 A,
 * T-03; TASK-566's own route, TASK-570): in that country's context, as `[segment]/[child]` drew it.
 */
export default async function PlanHeader({
  params,
}: {
  params: Promise<{ locale: string; segment: string }>;
}): Promise<ReactElement> {
  const { locale, segment } = await params;
  return (
    <RouteHeader
      locale={locale}
      segments={[segment, "flower-subscription"]}
      switcherSegments={[segment, "flower-subscription"]}
    />
  );
}
