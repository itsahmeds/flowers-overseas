/**
 * @purpose Signed-in admin shell: nav, person, sign-out, and spec 012b's backup warning
 * @spec 012
 *
 * `backupWarning` (spec 012b AC-29): the catalogue, photos, countries and publish pages pass
 * `await catalogueBackupWarning()`; true puts the warning above the page's own content.
 *
 * The "Business enquiries" entry carries the count of `new` enquiries (spec 048 §2 "Admin"). A
 * count that cannot be read leaves the bare label: the shell never fails for a number.
 */
import type { ReactElement, ReactNode } from "react";

import type { AdminSession } from "@/lib/auth/admin";
import { logger } from "@/lib/logger";
import {
  type AdminNavItem,
  adminNavFor,
  adminRequestId,
  adminT,
} from "@/modules/admin";
import { countNewBusinessEnquiries } from "@/modules/business";
import { AdminShell } from "@/modules/ui/admin/AdminChrome";
import { AdminBanner } from "@/modules/ui/admin/AdminRecord";

import { adminEnvironment } from "../environment";

/** The count the business enquiries entry shows, or `0` where it cannot be read. */
async function newEnquiries(
  session: AdminSession,
  nav: readonly AdminNavItem[],
): Promise<number> {
  if (!nav.some((item) => item.key === "businessEnquiries")) return 0;
  try {
    return await countNewBusinessEnquiries({
      userId: session.userId,
      requestId: await adminRequestId(),
    });
  } catch (error) {
    logger.warn(
      { error_name: error instanceof Error ? error.name : "unknown" },
      "admin.business_count_failed",
    );
    return 0;
  }
}

export async function AdminFrame({
  session,
  current,
  backupWarning = false,
  children,
}: {
  readonly session: AdminSession;
  readonly current: AdminNavItem["key"];
  readonly backupWarning?: boolean;
  readonly children: ReactNode;
}): Promise<ReactElement> {
  const env = adminEnvironment();
  const navItems = adminNavFor(session.roles);
  const count = await newEnquiries(session, navItems);
  const navLabel = (item: AdminNavItem): string => {
    const label =
      item.key === "feeds"
        ? adminT("admin.feeds.navLabel")
        : adminT(`admin.nav.${item.key}`);
    return item.key === "businessEnquiries" && count > 0
      ? adminT("admin.navCount", { label, count })
      : label;
  };
  const roles = session.roles.map((role) => adminT(`admin.roles.${role}`));
  return (
    <AdminShell
      brand={adminT("admin.shell.brand")}
      product={adminT("admin.shell.product")}
      environment={env.environment}
      environmentLabel={env.label}
      navLabel={adminT("admin.shell.navLabel")}
      menuLabel={adminT("admin.shell.menu")}
      nav={navItems.map((item) => ({
        href: item.href,
        label: navLabel(item),
        current: item.key === current,
      }))}
      personName={session.displayName}
      personLine={adminT("admin.shell.signedInAs", {
        roles: roles.join(", "),
        timeZone: session.timeZone,
      })}
      signOutLabel={adminT("admin.shell.signOut")}
      signOutAction="/admin/api/auth/sign-out"
    >
      {backupWarning ? (
        <div className="mb-[16px]" data-backup-warning="">
          <AdminBanner tone="warn">
            <b>{adminT("admin.catalogue.backupWarning.title")}</b>
            <span>{adminT("admin.catalogue.backupWarning.body")}</span>
          </AdminBanner>
        </div>
      ) : null}
      {children}
    </AdminShell>
  );
}
