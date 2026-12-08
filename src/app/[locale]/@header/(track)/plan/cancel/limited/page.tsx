import type { ReactElement } from "react";

import TrackHeader from "../../../track/[token]/page";

/**
 * @purpose Monthly flowers plan header
 * @spec 049
 *
 * The header of the cancel page's limit answer, `/{locale}/plan/cancel/limited` (spec 049 §5.3; artboards `plan-status-*` and
 * `plan-cancel-*`; TASK-483, TASK-539): the tracking page's quiet header the boards draw, the logo
 * and, from `md`, "Help & WhatsApp" with the number.
 */
export default function PlanCancelLimitedHeader({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<ReactElement> {
  return TrackHeader({ params });
}
