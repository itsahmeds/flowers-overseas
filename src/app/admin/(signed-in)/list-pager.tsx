/**
 * @purpose The admin lists' shared pager: "{first} to {last} of {total}" and Previous / Next page links
 * @spec 012
 *
 * TASK-596: the media library, the reviews queue, the audit log, the applications and the
 * catalogue products each draw this under their rows, from the `Pager` their read returns
 * (`src/lib/paging.ts`), so no list stops silently at a fixed number. The design system's
 * `.ad-pager` (`AdminPager`); nothing at all when the list is empty, where the page's empty state
 * speaks instead. `href(page)` is the list's own URL for another page, filters kept.
 */
import type { ReactElement } from "react";

import type { Pager } from "@/lib/paging";
import { adminT } from "@/modules/admin";
import { formatNumber } from "@/modules/i18n";
import { AdminPager } from "@/modules/ui/admin/AdminRecord";

export function AdminListPager({
  pager,
  href,
}: {
  readonly pager: Pager;
  readonly href: (page: number) => string;
}): ReactElement | null {
  if (pager.count === 0) return null;
  const n = (value: number): string => formatNumber(value, "en");
  return (
    <AdminPager
      label={adminT("admin.pager.label")}
      summary={adminT("admin.pager.summary", {
        first: n(pager.first),
        last: n(pager.last),
        total: n(pager.count),
      })}
      {...(pager.page > 1
        ? {
            previous: {
              href: href(pager.page - 1),
              label: adminT("admin.pager.previous"),
            },
          }
        : {})}
      {...(pager.page < pager.pages
        ? {
            next: {
              href: href(pager.page + 1),
              label: adminT("admin.pager.next"),
            },
          }
        : {})}
    />
  );
}
