/**
 * @purpose The florist Products and prices tab's loading state: a line, no figure drawn (030b §14.5)
 * @spec 030b
 *
 * The route's loading skeleton (orchestrator ruling on the artboards, 2026-10-23; TASK-443):
 * nothing is read here, so no figure can show before the server has read it.
 */
import type { ReactElement } from "react";

import { adminT } from "@/modules/admin";

export default function Loading(): ReactElement {
  return (
    <div className="grid gap-[16px] p-[16px] md:p-[24px]">
      <p role="status" className="text-ink-2 m-0 text-[14px]">
        {adminT("admin.partners.prices.loading")}
      </p>
    </div>
  );
}
