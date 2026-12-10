import type { ReactElement } from "react";

import { RouteHeader } from "../../../route-header";

/**
 * @purpose Waitlist confirm and stop page header
 * @spec 004
 *
 * The header of `/{locale}/waitlist/{act}` (TASK-590): the out-of-context header, as the slot's
 * `default.tsx` draws it. Its language links lead to the locale homes, never to this page, so the
 * emailed `t` is printed nowhere else.
 */
export default async function WaitlistLinkHeader({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<ReactElement> {
  const { locale } = await params;
  return <RouteHeader locale={locale} segments={[]} switcherSegments={[]} />;
}
