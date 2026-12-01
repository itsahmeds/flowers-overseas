/**
 * @purpose GET /admin/feeds: every eligible Google Merchant feed with its address, gates, served and preview counts and last check
 * @spec 046
 *
 * Spec 046 §5.3, AC-22 (artboards `admin-feeds-{desktop,mobile}.dc.html`; TASK-455).
 * `feeds.view` first (admin, content, ops; finance 403), read only, SSR `no-store`. Gate 1 (the
 * indexing environment) is one banner for every row; gates 2 and 3 are chips per row. Served now
 * is the public feed with every gate applied; Preview and Excluded are the admin preview, which
 * skips the three whole-feed gates and applies every product term, and carry the Preview chip.
 * The flag is turned on in `/admin/flags`: the link shows only to a role holding `flags.toggle`.
 */
import type { ReactElement } from "react";

import { adminRequestId, adminT, can, requireAdminPage } from "@/modules/admin";
import { type FeedSummary, feedsOverview } from "@/modules/admin/feeds";
import { formatNumber } from "@/modules/i18n";
import { deploymentDescriptor } from "@/modules/seo";
import {
  AdminCardRow,
  AdminCardRows,
  AdminCell,
  AdminCode,
  AdminEmpty,
  AdminNote,
  AdminRow,
  AdminSecondLine,
  AdminTable,
  AdminTableLink,
} from "@/modules/ui/admin/AdminData";
import { AdminBanner, AdminRecordHead } from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../frame";

import {
  FeedAddress,
  feedHref,
  feedName,
  GateChips,
  LastCheckCell,
  PreviewChip,
} from "./view";

export const dynamic = "force-dynamic";

const FLAGS_HREF = "/admin/flags#merchant.google_feed";

function count(value: number): string {
  return formatNumber(value, "en");
}

function IndexingBanner({
  indexing,
}: {
  readonly indexing: boolean;
}): ReactElement {
  return (
    <AdminBanner tone={indexing ? "plain" : "warn"}>
      <b>
        {adminT(
          indexing
            ? "admin.feeds.indexing.open"
            : "admin.feeds.indexing.closed",
        )}
      </b>
      <span>
        {adminT(
          indexing
            ? "admin.feeds.indexing.openBody"
            : "admin.feeds.indexing.closedBody",
        )}
      </span>
    </AdminBanner>
  );
}

function Gates({
  summary,
  mayToggle,
}: {
  readonly summary: FeedSummary;
  readonly mayToggle: boolean;
}): ReactElement {
  const { gates } = summary.feed.preview;
  return (
    <span className="inline-grid gap-[4px]">
      <GateChips gates={gates} />
      {!gates.feedOn && mayToggle ? (
        <AdminTableLink href={FLAGS_HREF}>
          {adminT("admin.feeds.turnOn")}
        </AdminTableLink>
      ) : null}
    </span>
  );
}

function FeedLink({
  summary,
}: {
  readonly summary: FeedSummary;
}): ReactElement {
  return (
    <AdminTableLink href={feedHref(summary.feedKey)}>
      {feedName(summary)}
    </AdminTableLink>
  );
}

function FeedsTable({
  feeds,
  siteUrl,
  timeZone,
  mayToggle,
}: {
  readonly feeds: readonly FeedSummary[];
  readonly siteUrl: string;
  readonly timeZone: string;
  readonly mayToggle: boolean;
}): ReactElement {
  return (
    <AdminTable
      caption={adminT("admin.feeds.caption")}
      columns={[
        { key: "feed", label: adminT("admin.feeds.column.feed") },
        { key: "gates", label: adminT("admin.feeds.column.gates") },
        {
          key: "served",
          label: adminT("admin.feeds.column.served"),
          align: "end",
        },
        {
          key: "preview",
          label: adminT("admin.feeds.column.preview"),
          align: "end",
        },
        {
          key: "excluded",
          label: adminT("admin.feeds.column.excluded"),
          align: "end",
        },
        { key: "lastCheck", label: adminT("admin.feeds.column.lastCheck") },
        { key: "address", label: adminT("admin.feeds.column.address") },
      ]}
    >
      {feeds.map((summary) => (
        <AdminRow key={summary.feedKey}>
          <AdminCell nowrap>
            <FeedLink summary={summary} />
            <AdminSecondLine>
              <AdminCode>{summary.feedKey}</AdminCode> · {summary.currency}
            </AdminSecondLine>
          </AdminCell>
          <AdminCell>
            <Gates summary={summary} mayToggle={mayToggle} />
          </AdminCell>
          <AdminCell align="end">
            <b data-served={summary.feedKey}>
              {count(summary.feed.served.items.length)}
            </b>
          </AdminCell>
          <AdminCell align="end">
            <span data-preview={summary.feedKey}>
              {count(summary.feed.preview.items.length)}
            </span>{" "}
            <PreviewChip />
          </AdminCell>
          <AdminCell align="end">
            {count(summary.feed.preview.exclusions.length)}
          </AdminCell>
          <AdminCell nowrap>
            <LastCheckCell
              check={summary.lastCheck}
              feedKey={summary.feedKey}
              timeZone={timeZone}
            />
          </AdminCell>
          <AdminCell>
            <FeedAddress feedKey={summary.feedKey} siteUrl={siteUrl} />
          </AdminCell>
        </AdminRow>
      ))}
    </AdminTable>
  );
}

function FeedCards({
  feeds,
  siteUrl,
  timeZone,
  mayToggle,
}: {
  readonly feeds: readonly FeedSummary[];
  readonly siteUrl: string;
  readonly timeZone: string;
  readonly mayToggle: boolean;
}): ReactElement {
  return (
    <AdminCardRows>
      {feeds.map((summary) => (
        <AdminCardRow
          key={summary.feedKey}
          line1={
            <>
              <FeedLink summary={summary} />
              <span className="ms-auto">{summary.currency}</span>
            </>
          }
          subline={<Gates summary={summary} mayToggle={mayToggle} />}
          line2={
            <>
              {adminT("admin.feeds.column.served")}{" "}
              <b>{count(summary.feed.served.items.length)}</b>
              {" · "}
              {adminT("admin.feeds.column.preview")}{" "}
              {count(summary.feed.preview.items.length)} <PreviewChip />
              {" · "}
              {adminT("admin.feeds.column.excluded")}{" "}
              {count(summary.feed.preview.exclusions.length)}
            </>
          }
          line3={
            <>
              {adminT("admin.feeds.column.lastCheck")}{" "}
              <LastCheckCell
                check={summary.lastCheck}
                feedKey={summary.feedKey}
                timeZone={timeZone}
              />
            </>
          }
        >
          <FeedAddress feedKey={summary.feedKey} siteUrl={siteUrl} />
        </AdminCardRow>
      ))}
    </AdminCardRows>
  );
}

export default async function AdminFeedsPage(): Promise<ReactElement> {
  const session = await requireAdminPage("feeds.view");
  const deployment = deploymentDescriptor(process.env);
  const overview = await feedsOverview(
    { userId: session.userId, requestId: await adminRequestId() },
    deployment,
  );
  const mayToggle = can(session.roles, "flags.toggle");
  const props = {
    feeds: overview.feeds,
    siteUrl: deployment.siteUrl,
    timeZone: session.timeZone,
    mayToggle,
  };

  return (
    <AdminFrame session={session} current="feeds">
      <div className="grid gap-[16px] md:gap-[20px]">
        <AdminRecordHead
          title={adminT("admin.feeds.title")}
          sub={<span>{adminT("admin.feeds.sub")}</span>}
        />
        <IndexingBanner indexing={overview.indexing} />
        {overview.feeds.length === 0 ? (
          <AdminEmpty title={adminT("admin.feeds.empty.title")}>
            <AdminNote>{adminT("admin.feeds.empty.body")}</AdminNote>
            <AdminTableLink href="/admin/countries">
              {adminT("admin.feeds.empty.link")}
            </AdminTableLink>
          </AdminEmpty>
        ) : (
          <>
            <div className="hidden md:block">
              <FeedsTable {...props} />
            </div>
            <div className="md:hidden">
              <FeedCards {...props} />
            </div>
          </>
        )}
      </div>
    </AdminFrame>
  );
}
