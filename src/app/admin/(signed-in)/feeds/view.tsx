/**
 * @purpose The two Google feeds pages' shared pieces: a feed's name, its gate chips, its last check, its address with Copy, and the preview chip
 * @spec 046
 *
 * Spec 046 §5.3 (artboards `admin-feeds-*`, `admin-feed-detail-*`; TASK-455). Every word is an
 * `admin.feeds.*` key (AC-23); country and language names come from `Intl.DisplayNames` and
 * every time from `format.ts`, in the signed-in person's zone.
 */
import type { ReactElement } from "react";

import { adminT } from "@/modules/admin";
import type { FeedIdentity, FeedRun, LastCheck } from "@/modules/admin/feeds";
import {
  formatDate,
  formatLanguageName,
  formatRegionName,
  formatTimeInZone,
} from "@/modules/i18n";
import { absoluteUrl, googleFeedPath } from "@/modules/seo";
import type { GoogleFeedBuild } from "@/modules/catalog";
import {
  AdminChip,
  type AdminChipTone,
  AdminSecondLine,
  AdminTableLink,
} from "@/modules/ui/admin/AdminData";
import { CopyField } from "@/modules/ui/admin/CopyField";

export const FEEDS_PATH = "/admin/feeds";

/** The detail page of one feed. */
export function feedHref(feedKey: string): string {
  return `${FEEDS_PATH}/${feedKey}`;
}

/** "Poland", in English (the admin language). */
export function countryName(iso2: string): string {
  return formatRegionName(iso2, "en");
}

/** "Poland · Polish": the destination and the page language, both through `Intl`. */
export function feedName(identity: FeedIdentity): string {
  return adminT("admin.feeds.feedName", {
    country: countryName(identity.iso2),
    language: formatLanguageName(identity.locale, "en"),
  });
}

/** The feed's public URL on this deployment: what the founder pastes into Merchant Center. */
export function feedUrl(feedKey: string, siteUrl: string): string {
  return absoluteUrl(googleFeedPath(feedKey), { baseUrl: siteUrl });
}

/** "1 Dec, 04:00" in the person's zone. */
export function at(instant: Date, timeZone: string): string {
  return formatDate(instant, "en", "dayMonthTime", timeZone);
}

/** "04:01" in the person's zone. */
export function clock(instant: Date, timeZone: string): string {
  return formatTimeInZone(instant, "en", timeZone);
}

/** The sky Preview chip every preview count and the preview banner carry (AC-22). */
export function PreviewChip(): ReactElement {
  return <AdminChip tone="sky">{adminT("admin.feeds.previewLabel")}</AdminChip>;
}

/** Gates 2 and 3 of one feed as two chips, said in words. */
export function GateChips({
  gates,
}: {
  readonly gates: GoogleFeedBuild["gates"];
}): ReactElement {
  return (
    <span className="flex flex-wrap items-center gap-[6px]">
      <AdminChip tone={gates.feedOn ? "ok" : "warn"}>
        {adminT(
          gates.feedOn ? "admin.feeds.gate.flagOn" : "admin.feeds.gate.flagOff",
        )}
      </AdminChip>
      <AdminChip tone={gates.checkoutReal ? "ok" : "warn"}>
        {adminT(
          gates.checkoutReal
            ? "admin.feeds.gate.checkoutReal"
            : "admin.feeds.gate.checkoutNotReal",
        )}
      </AdminChip>
    </span>
  );
}

const RUN_TONES: Readonly<Record<FeedRun["status"], AdminChipTone>> = {
  passed: "ok",
  failed: "bad",
  error: "warn",
  running: "sky",
};

/** A run's result chip. */
export function RunChip({
  status,
}: {
  readonly status: FeedRun["status"];
}): ReactElement {
  return (
    <AdminChip tone={RUN_TONES[status]}>
      {adminT(`admin.feeds.check.${status}`)}
    </AdminChip>
  );
}

/** The "Last check" cell: the newest run with its time, mismatches or error, or why there is none. */
export function LastCheckCell({
  check,
  feedKey,
  timeZone,
}: {
  readonly check: LastCheck;
  readonly feedKey: string;
  readonly timeZone: string;
}): ReactElement {
  if (check.kind !== "run") {
    return (
      <AdminSecondLine>
        {adminT(
          check.kind === "notChecked"
            ? "admin.feeds.check.notChecked"
            : "admin.feeds.check.notCheckedYet",
        )}
      </AdminSecondLine>
    );
  }
  const { run } = check;
  return (
    <span className="inline-grid gap-[2px]">
      <span>
        <RunChip status={run.status} />
      </span>
      <AdminSecondLine>
        {at(run.startedAt, timeZone)}
        {run.status === "failed" ? (
          <>
            {" · "}
            <AdminTableLink href={`${feedHref(feedKey)}#runs`}>
              {adminT("admin.feeds.check.mismatches", {
                count: run.mismatchCount,
              })}
            </AdminTableLink>
          </>
        ) : null}
        {run.status === "error" ? (
          <>
            {" · "}
            {adminT("admin.feeds.check.errorBody")}{" "}
            {run.errorCode === null ? null : <code>{run.errorCode}</code>}
          </>
        ) : null}
      </AdminSecondLine>
    </span>
  );
}

/** The feed's address with its Copy button and polite status (§8 "Accessibility"). */
export function FeedAddress({
  feedKey,
  siteUrl,
}: {
  readonly feedKey: string;
  readonly siteUrl: string;
}): ReactElement {
  return (
    <CopyField
      value={feedUrl(feedKey, siteUrl)}
      label={adminT("admin.feeds.copy")}
      accessibleLabel={adminT("admin.feeds.copyLabel", { key: feedKey })}
      copied={adminT("admin.feeds.copied")}
    />
  );
}
