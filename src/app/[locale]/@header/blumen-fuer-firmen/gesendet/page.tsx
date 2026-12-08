import type { ReactElement } from "react";

import { RouteHeader } from "../../../route-header";

/**
 * The header of `/{locale}/blumen-fuer-firmen/gesendet`, the business enquiry's sent page (spec 043 §5.3 A; spec 048
 * AC-8; TASK-480, TASK-539): out of any destination's context, as the florists' sent page is.
 */
export default async function BusinessSentHeader({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<ReactElement> {
  const { locale } = await params;
  return (
    <RouteHeader
      locale={locale}
      segments={["blumen-fuer-firmen", "gesendet"]}
      switcherSegments={["blumen-fuer-firmen", "gesendet"]}
    />
  );
}
