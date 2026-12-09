import type { ReactElement } from "react";

import { RouteHeader } from "../../route-header";

/**
 * The header of `/{locale}/corporate-flowers`, the business page (spec 043 §5.3 A, T-03; spec 048;
 * TASK-566's own route, TASK-570): out of any destination's context, as `[segment]` drew it.
 */
export default async function BusinessHeader({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<ReactElement> {
  const { locale } = await params;
  return (
    <RouteHeader
      locale={locale}
      segments={["corporate-flowers"]}
      switcherSegments={["corporate-flowers"]}
    />
  );
}
