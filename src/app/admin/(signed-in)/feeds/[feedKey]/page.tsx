/**
 * @purpose GET /admin/feeds/[feedKey]: one Google feed's preview items, its exclusions in plain words, its gates and its last 14 parity checks
 * @spec 046
 *
 * Spec 046 §5.3, AC-6 (the exclusion listed here), AC-18 (the items table is the parity test's
 * input), AC-22 (artboards `admin-feed-detail-{desktop,mobile}.dc.html`; TASK-455). `feeds.view`
 * first; an unknown or ineligible key is a 404. The preview is labelled on the head, the banner,
 * the Preview tile and the items caption. A failed run's mismatches sit under it on the blush
 * row, named in text; an error run shows its `error_code` as stored.
 *
 * Each item row carries `data-feed-item-link`, `-price` and `-currency`: the parity test reads
 * them (AC-18) and they render nothing.
 */
import Image from "next/image";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";

import { adminRequestId, adminT, requireAdminPage } from "@/modules/admin";
import {
  type FeedDetail,
  type FeedRun,
  feedDetail,
  skuOfItemId,
} from "@/modules/admin/feeds";
import { formatLanguageName, formatMoney, formatNumber } from "@/modules/i18n";
import {
  type FeedExclusion,
  type GoogleFeedItem,
  deploymentDescriptor,
  feedPriceMoney,
} from "@/modules/seo";
import {
  AdminCardRow,
  AdminCardRows,
  AdminCell,
  AdminChip,
  AdminCode,
  AdminEmpty,
  AdminNote,
  AdminRow,
  AdminSecondLine,
  AdminTable,
  AdminTableLink,
} from "@/modules/ui/admin/AdminData";
import {
  AdminBackLink,
  AdminBanner,
  AdminCard,
  AdminChecklist,
  AdminRecordColumns,
  AdminRecordHead,
  AdminSection,
} from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../frame";
import {
  at,
  clock,
  countryName,
  FEEDS_PATH,
  FeedAddress,
  feedName,
  PreviewChip,
  RunChip,
} from "../view";

export const dynamic = "force-dynamic";

function count(value: number): string {
  return formatNumber(value, "en");
}

/** The item's price as the page shows it, in the feed's locale. */
function shownPrice(item: GoogleFeedItem, detail: FeedDetail): string {
  return formatMoney(feedPriceMoney(item.price), detail.locale);
}

/** The price as the XML sends it: `229.00 PLN`. */
function sentPrice(item: GoogleFeedItem): string {
  return `${item.price.value} ${item.price.currency}`;
}

function Tiles({ detail }: { readonly detail: FeedDetail }): ReactElement {
  const tiles = [
    {
      key: "served",
      value: detail.feed.served.items.length,
      preview: false,
    },
    {
      key: "preview",
      value: detail.feed.preview.items.length,
      preview: true,
    },
    {
      key: "excluded",
      value: detail.feed.preview.exclusions.length,
      preview: false,
    },
  ] as const;
  return (
    <dl
      aria-label={adminT("admin.feeds.detail.tiles.label")}
      className="m-0 grid grid-cols-3 gap-[8px] md:gap-[12px]"
    >
      {tiles.map((tile) => (
        <div
          key={tile.key}
          className="bg-card grid content-start gap-[2px] rounded-[12px] px-[14px] py-[12px] shadow-[inset_0_0_0_1px_var(--color-rule)]"
        >
          <dt className="text-ink-3 text-[12px] font-bold tracking-[0.08em] uppercase">
            {adminT(`admin.feeds.detail.tiles.${tile.key}`)}
          </dt>
          <dd className="m-0 grid justify-items-start gap-[4px]">
            <span className="font-display text-[28px] leading-[1.1] [font-variant-numeric:lining-nums_tabular-nums]">
              {count(tile.value)}
            </span>
            {tile.preview ? <PreviewChip /> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ItemsTable({
  items,
  detail,
}: {
  readonly items: readonly GoogleFeedItem[];
  readonly detail: FeedDetail;
}): ReactElement {
  return (
    <AdminTable
      caption={adminT("admin.feeds.detail.items.caption", {
        count: items.length,
      })}
      columns={[
        {
          key: "photo",
          label: adminT("admin.feeds.detail.items.column.photo"),
        },
        { key: "id", label: adminT("admin.feeds.detail.items.column.id") },
        {
          key: "title",
          label: adminT("admin.feeds.detail.items.column.title"),
        },
        {
          key: "price",
          label: adminT("admin.feeds.detail.items.column.price"),
          align: "end",
        },
        {
          key: "availability",
          label: adminT("admin.feeds.detail.items.column.availability"),
        },
        { key: "link", label: adminT("admin.feeds.detail.items.column.link") },
      ]}
    >
      {items.map((item) => {
        const sku = skuOfItemId(item.id);
        return (
          <AdminRow key={item.id}>
            <AdminCell>
              <Image
                src={item.imageLink}
                alt={adminT("admin.feeds.detail.items.photoAlt", { sku })}
                width={48}
                height={48}
                unoptimized
                className="bg-paper-3 size-[48px] rounded-[8px] object-cover"
              />
            </AdminCell>
            <AdminCell nowrap>
              <AdminCode>{item.id}</AdminCode>
              <AdminSecondLine>{sku}</AdminSecondLine>
            </AdminCell>
            <AdminCell>{item.title}</AdminCell>
            <AdminCell align="end">
              {shownPrice(item, detail)}
              <AdminSecondLine>
                <AdminCode>{sentPrice(item)}</AdminCode>
              </AdminSecondLine>
            </AdminCell>
            <AdminCell>
              <AdminCode>{item.availability}</AdminCode>
            </AdminCell>
            <AdminCell>
              <AdminTableLink href={item.link}>
                {adminT("admin.feeds.detail.items.open")}
              </AdminTableLink>
            </AdminCell>
          </AdminRow>
        );
      })}
    </AdminTable>
  );
}

function ItemCards({
  items,
  detail,
}: {
  readonly items: readonly GoogleFeedItem[];
  readonly detail: FeedDetail;
}): ReactElement {
  return (
    <AdminCardRows>
      {items.map((item) => (
        <AdminCardRow
          key={item.id}
          line1={
            <>
              <b>
                <AdminCode>{item.id}</AdminCode>
              </b>
              <span className="ms-auto">{shownPrice(item, detail)}</span>
            </>
          }
          line2={item.title}
          line3={
            <>
              {adminT("admin.feeds.detail.items.asSent")}{" "}
              <AdminCode>{sentPrice(item)}</AdminCode> ·{" "}
              <AdminCode>{item.availability}</AdminCode>
            </>
          }
        >
          <AdminTableLink href={item.link}>
            {adminT("admin.feeds.detail.items.open")}
          </AdminTableLink>
        </AdminCardRow>
      ))}
    </AdminCardRows>
  );
}

/** The parity test's input (AC-18): a `hidden` list, one marker per item, no rendered text. */
function ItemMarkers({
  items,
}: {
  readonly items: readonly GoogleFeedItem[];
}): ReactElement {
  return (
    <ul hidden data-feed-items="">
      {items.map((item) => (
        <li
          key={item.id}
          data-feed-item-link={item.link}
          data-feed-item-price={item.price.value}
          data-feed-item-currency={item.price.currency}
        />
      ))}
    </ul>
  );
}

function Items({ detail }: { readonly detail: FeedDetail }): ReactElement {
  const { items } = detail.feed.preview;
  return (
    <AdminSection title={adminT("admin.feeds.detail.items.title")}>
      <p className="text-ink-3 m-0 flex flex-wrap items-center gap-[6px] text-[13px]">
        <PreviewChip />
        <span>
          {adminT("admin.feeds.detail.items.caption", { count: items.length })}
        </span>
      </p>
      <ItemMarkers items={items} />
      {items.length === 0 ? (
        <AdminEmpty title={adminT("admin.feeds.detail.zero.title")}>
          <AdminNote>
            {adminT("admin.feeds.detail.zero.body", {
              country: countryName(detail.iso2),
            })}
          </AdminNote>
        </AdminEmpty>
      ) : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <ItemsTable items={items} detail={detail} />
          </div>
          <div className="md:hidden">
            <ItemCards items={items} detail={detail} />
          </div>
        </>
      )}
    </AdminSection>
  );
}

function Exclusions({
  exclusions,
  detail,
}: {
  readonly exclusions: readonly FeedExclusion[];
  readonly detail: FeedDetail;
}): ReactElement {
  const reason = (exclusion: FeedExclusion): string =>
    adminT(`admin.feeds.reason.${exclusion.reason}`);
  return (
    <AdminSection
      title={adminT("admin.feeds.detail.exclusions.title")}
      note={<AdminChip>{count(exclusions.length)}</AdminChip>}
    >
      {exclusions.length === 0 ? (
        <AdminNote>{adminT("admin.feeds.detail.exclusions.none")}</AdminNote>
      ) : (
        <>
          <div className="hidden md:block">
            <AdminTable
              caption={adminT("admin.feeds.detail.exclusions.caption", {
                country: countryName(detail.iso2),
              })}
              columns={[
                {
                  key: "sku",
                  label: adminT("admin.feeds.detail.exclusions.column.sku"),
                },
                {
                  key: "reason",
                  label: adminT("admin.feeds.detail.exclusions.column.reason"),
                },
                {
                  key: "code",
                  label: adminT("admin.feeds.detail.exclusions.column.code"),
                },
              ]}
            >
              {exclusions.map((exclusion) => (
                <AdminRow key={exclusion.sku}>
                  <AdminCell nowrap>{exclusion.sku}</AdminCell>
                  <AdminCell>{reason(exclusion)}</AdminCell>
                  <AdminCell>
                    <AdminCode>{exclusion.reason}</AdminCode>
                  </AdminCell>
                </AdminRow>
              ))}
            </AdminTable>
          </div>
          <div className="md:hidden">
            <AdminCardRows>
              {exclusions.map((exclusion) => (
                <AdminCardRow
                  key={exclusion.sku}
                  line1={<b>{exclusion.sku}</b>}
                  line2={reason(exclusion)}
                  line3={<AdminCode>{exclusion.reason}</AdminCode>}
                />
              ))}
            </AdminCardRows>
          </div>
        </>
      )}
    </AdminSection>
  );
}

/** A failed run's mismatches, or an error run's code, in words (never colour alone). */
function RunDetail({ run }: { readonly run: FeedRun }): ReactElement | null {
  if (run.status === "error") {
    return (
      <span>
        {adminT("admin.feeds.check.errorBody")}{" "}
        {run.errorCode === null ? null : <AdminCode>{run.errorCode}</AdminCode>}
      </span>
    );
  }
  if (run.mismatches.length === 0) return null;
  return (
    <ul className="m-0 grid list-none gap-[4px] p-0">
      {run.mismatches.map((mismatch, index) => (
        <li key={`${mismatch.itemId}:${mismatch.field}:${String(index)}`}>
          <AdminCode>{mismatch.itemId}</AdminCode> ·{" "}
          {adminT("admin.feeds.detail.mismatch.field")}{" "}
          <AdminCode>{mismatch.field}</AdminCode> ·{" "}
          {adminT("admin.feeds.detail.mismatch.feed")}{" "}
          <AdminCode>{mismatch.feedValue}</AdminCode> ·{" "}
          {adminT("admin.feeds.detail.mismatch.page")}{" "}
          <AdminCode>
            {mismatch.pageValue ??
              adminT("admin.feeds.detail.mismatch.noValue")}
          </AdminCode>
        </li>
      ))}
    </ul>
  );
}

function Runs({
  runs,
  timeZone,
}: {
  readonly runs: readonly FeedRun[];
  readonly timeZone: string;
}): ReactElement {
  const finished = (run: FeedRun): string =>
    run.finishedAt === null
      ? adminT("admin.feeds.detail.runs.notFinished")
      : clock(run.finishedAt, timeZone);
  const columns = [
    "started",
    "finished",
    "result",
    "inFeed",
    "checked",
    "mismatches",
  ] as const;
  return (
    <AdminSection title={adminT("admin.feeds.detail.runs.title")}>
      <div id="runs" className="grid gap-[10px]">
        {runs.length === 0 ? (
          <AdminEmpty title={adminT("admin.feeds.detail.noRuns.title")}>
            <AdminNote>{adminT("admin.feeds.detail.noRuns.body")}</AdminNote>
          </AdminEmpty>
        ) : (
          <>
            <div className="hidden md:block">
              <AdminTable
                caption={adminT("admin.feeds.detail.runs.caption")}
                columns={columns.map((key) => ({
                  key,
                  label: adminT(`admin.feeds.detail.runs.column.${key}`),
                  ...(key === "inFeed" ||
                  key === "checked" ||
                  key === "mismatches"
                    ? { align: "end" as const }
                    : {}),
                }))}
              >
                {runs.flatMap((run) => {
                  const fault = run.status === "failed";
                  const detail = <RunDetail run={run} />;
                  const rows = [
                    <AdminRow key={run.id} danger={fault}>
                      <AdminCell nowrap>
                        {at(run.startedAt, timeZone)}
                      </AdminCell>
                      <AdminCell nowrap>{finished(run)}</AdminCell>
                      <AdminCell>
                        <RunChip status={run.status} />
                      </AdminCell>
                      <AdminCell align="end">
                        {count(run.itemsInFeed)}
                      </AdminCell>
                      <AdminCell align="end">
                        {count(run.itemsChecked)}
                      </AdminCell>
                      <AdminCell align="end">
                        <b>{count(run.mismatchCount)}</b>
                      </AdminCell>
                    </AdminRow>,
                  ];
                  if (run.status === "error" || run.mismatches.length > 0) {
                    rows.push(
                      <AdminRow key={`${run.id}:detail`} danger={fault}>
                        <AdminCell>
                          <span className="sr-only">
                            {at(run.startedAt, timeZone)}
                          </span>
                        </AdminCell>
                        <AdminCell colSpan={columns.length - 1}>
                          {detail}
                        </AdminCell>
                      </AdminRow>,
                    );
                  }
                  return rows;
                })}
              </AdminTable>
            </div>
            <div className="md:hidden">
              <AdminCardRows>
                {runs.map((run) => (
                  <AdminCardRow
                    key={run.id}
                    line1={
                      <>
                        <b>{at(run.startedAt, timeZone)}</b>
                        <RunChip status={run.status} />
                      </>
                    }
                    line2={adminT("admin.feeds.detail.runs.line", {
                      inFeed: count(run.itemsInFeed),
                      checked: count(run.itemsChecked),
                      mismatches: count(run.mismatchCount),
                    })}
                    line3={<RunDetail run={run} />}
                  />
                ))}
              </AdminCardRows>
            </div>
          </>
        )}
      </div>
    </AdminSection>
  );
}

function Rail({
  detail,
  siteUrl,
}: {
  readonly detail: FeedDetail;
  readonly siteUrl: string;
}): ReactElement {
  const country = countryName(detail.iso2);
  const { gates } = detail.feed.preview;
  const open = detail.indexing && gates.feedOn && gates.checkoutReal;
  return (
    <div className="grid gap-[16px]">
      <AdminCard title={adminT("admin.feeds.detail.address.title")}>
        <FeedAddress feedKey={detail.feedKey} siteUrl={siteUrl} />
        <AdminNote>
          {adminT("admin.feeds.detail.address.hint", {
            country,
            language: formatLanguageName(detail.locale, "en"),
          })}
        </AdminNote>
      </AdminCard>
      <AdminCard title={adminT("admin.feeds.detail.gates.title")}>
        <AdminChecklist
          metLabel={adminT("admin.feeds.detail.gates.met")}
          missingLabel={adminT("admin.feeds.detail.gates.missing")}
          checks={[
            {
              key: "indexing",
              met: detail.indexing,
              text: adminT("admin.feeds.detail.gates.indexing"),
            },
            {
              key: "flag",
              met: gates.feedOn,
              text: adminT("admin.feeds.detail.gates.flag", { country }),
            },
            {
              key: "checkout",
              met: gates.checkoutReal,
              text: adminT("admin.feeds.detail.gates.checkout", { country }),
            },
          ]}
        />
        {open ? null : (
          <AdminNote>{adminT("admin.feeds.detail.gates.closedNote")}</AdminNote>
        )}
      </AdminCard>
    </div>
  );
}

export default async function AdminFeedPage({
  params,
}: {
  params: Promise<{ feedKey: string }>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("feeds.view");
  const { feedKey } = await params;
  const deployment = deploymentDescriptor(process.env);
  const detail = await feedDetail(
    { userId: session.userId, requestId: await adminRequestId() },
    feedKey,
    deployment,
  );
  if (detail === undefined) notFound();

  return (
    <AdminFrame session={session} current="feeds">
      <div className="grid gap-[16px] md:gap-[20px]">
        <AdminBackLink href={FEEDS_PATH}>
          {adminT("admin.feeds.detail.back")}
        </AdminBackLink>
        <AdminRecordHead
          title={feedName(detail)}
          sub={
            <>
              <AdminCode>{detail.feedKey}</AdminCode>
              <span>{detail.currency}</span>
              <PreviewChip />
            </>
          }
        />
        <AdminBanner>
          <PreviewChip />
          <span>{adminT("admin.feeds.detail.previewBanner")}</span>
        </AdminBanner>
        <AdminRecordColumns
          main={
            <>
              <Tiles detail={detail} />
              <Items detail={detail} />
              <Exclusions
                exclusions={detail.feed.preview.exclusions}
                detail={detail}
              />
              <Runs runs={detail.runs} timeZone={session.timeZone} />
            </>
          }
          aside={<Rail detail={detail} siteUrl={deployment.siteUrl} />}
        />
      </div>
    </AdminFrame>
  );
}
