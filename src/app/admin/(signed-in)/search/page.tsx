/**
 * @purpose GET /admin/search: what buyers search for, anonymised counts over 7, 30 or 90 days
 * @spec 045
 *
 * Spec 045 §2.10, §5.3 "Admin", AC-25 (TASK-408). No artboard by plan: spec 012's admin table
 * pattern (captions, header cells, end-aligned numbers, the empty state), as `/admin/feeds`.
 * `search.insights.view` first (admin, ops, content; finance 403), then the reads, then one
 * `logAdminRead` row per view. English only, SSR `no-store`; `/admin` responses carry
 * `noindex, nofollow` and `no-store, private` (`src/lib/admin-headers.ts`). The window is a set of
 * tab links and the filters a GET form, so every view is a URL; no query is ever put into one.
 */
import type { ReactElement } from "react";

import { activeCountries } from "@/config/countries";
import { launchLocales, localeConfig } from "@/config/locales";
import { SEARCH_CONFIG } from "@/config/search";
import {
  adminRequestId,
  adminT,
  logAdminRead,
  requireAdminPage,
} from "@/modules/admin";
import {
  DEFAULT_SEARCH_INSIGHT_WINDOW,
  type SearchInsights,
  type SearchInsightsQuery,
  type SearchQueryCount,
  noResultShareBp,
  parseSearchInsightsQuery,
  searchInsightWindows,
  searchInsights,
  searchInsightsViewId,
} from "@/modules/admin/search-insights";
import {
  formatLanguageName,
  formatNumber,
  formatPercentBp,
  formatRegionName,
} from "@/modules/i18n";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import {
  AdminCell,
  AdminEmpty,
  AdminFilterBar,
  AdminFilterClear,
  AdminFilterSelect,
  AdminFilterSubmit,
  AdminNote,
  AdminRow,
  AdminTable,
  AdminTabs,
} from "@/modules/ui/admin/AdminData";
import { AdminSection } from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../frame";

export const dynamic = "force-dynamic";

const BASE = "/admin/search";
const MIN = SEARCH_CONFIG.insights.minCount;

function count(value: number): string {
  return formatNumber(value, "en");
}

/** The page's URL for a window and filters; the default window is the bare path. */
function viewHref(query: SearchInsightsQuery): string {
  const params = new URLSearchParams();
  if (query.days !== DEFAULT_SEARCH_INSIGHT_WINDOW) {
    params.set("days", String(query.days));
  }
  if (query.locale !== undefined) params.set("locale", query.locale);
  if (query.destination !== undefined) params.set("to", query.destination);
  const search = params.toString();
  return search === "" ? BASE : `${BASE}?${search}`;
}

function Filters({
  query,
}: {
  readonly query: SearchInsightsQuery;
}): ReactElement {
  const filtered =
    query.locale !== undefined || query.destination !== undefined;
  return (
    <AdminFilterBar label={adminT("admin.search.filter.label")} action={BASE}>
      {query.days === DEFAULT_SEARCH_INSIGHT_WINDOW ? null : (
        <input type="hidden" name="days" value={String(query.days)} />
      )}
      <AdminFilterSelect
        id="search-filter-locale"
        name="locale"
        label={adminT("admin.search.filter.locale")}
        anyLabel={adminT("admin.search.filter.any")}
        options={launchLocales.map((code) => ({
          value: code,
          label: formatLanguageName(localeConfig(code).bcp47, "en"),
        }))}
        value={query.locale}
      />
      <AdminFilterSelect
        id="search-filter-destination"
        name="to"
        label={adminT("admin.search.filter.destination")}
        anyLabel={adminT("admin.search.filter.any")}
        options={activeCountries().map((country) => ({
          value: country.iso2,
          label: formatRegionName(country.iso2, "en"),
        }))}
        value={query.destination}
      />
      <AdminFilterSubmit>
        {adminT("admin.search.filter.apply")}
      </AdminFilterSubmit>
      {filtered ? (
        <AdminFilterClear
          href={viewHref({
            days: query.days,
            locale: undefined,
            destination: undefined,
          })}
        >
          {adminT("admin.search.filter.clear")}
        </AdminFilterClear>
      ) : null}
    </AdminFilterBar>
  );
}

function TotalsTable({
  totals,
}: {
  readonly totals: SearchInsights["totals"];
}): ReactElement {
  const rows: readonly (readonly [string, string, string])[] = [
    [
      "searches",
      adminT("admin.search.totals.searches"),
      count(totals.searches),
    ],
    [
      "noResults",
      adminT("admin.search.totals.noResults"),
      count(totals.noResults),
    ],
    [
      "share",
      adminT("admin.search.totals.noResultShare"),
      formatPercentBp(noResultShareBp(totals), "en"),
    ],
    [
      "withheld",
      adminT("admin.search.totals.withheld"),
      count(totals.withheld),
    ],
  ];
  return (
    <AdminTable
      caption={adminT("admin.search.totals.caption")}
      columns={[
        { key: "measure", label: adminT("admin.search.column.measure") },
        {
          key: "value",
          label: adminT("admin.search.column.value"),
          align: "end",
        },
      ]}
    >
      {rows.map(([key, label, value]) => (
        <AdminRow key={key}>
          <AdminCell>{label}</AdminCell>
          <AdminCell align="end">
            <span data-total={key}>{value}</span>
          </AdminCell>
        </AdminRow>
      ))}
    </AdminTable>
  );
}

function QueryTable({
  rows,
  caption,
  testId,
}: {
  readonly rows: readonly SearchQueryCount[];
  readonly caption: string;
  readonly testId: string;
}): ReactElement {
  if (rows.length === 0) {
    return (
      <AdminNote>
        {adminT("admin.search.belowThreshold", { min: MIN })}
      </AdminNote>
    );
  }
  return (
    <div data-table={testId}>
      <AdminTable
        caption={caption}
        columns={[
          { key: "query", label: adminT("admin.search.column.query") },
          {
            key: "searches",
            label: adminT("admin.search.column.searches"),
            align: "end",
          },
        ]}
      >
        {rows.map((row) => (
          <AdminRow key={row.query}>
            <AdminCell>
              <bdi>{row.query}</bdi>
            </AdminCell>
            <AdminCell align="end">{count(row.searches)}</AdminCell>
          </AdminRow>
        ))}
      </AdminTable>
    </div>
  );
}

export default async function AdminSearchInsightsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("search.insights.view");
  const query = parseSearchInsightsQuery(await searchParams);
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const insights = await searchInsights(actor, query);
  await logAdminRead(actor, "search_insights", searchInsightsViewId(query));

  return (
    <AdminFrame session={session} current="search">
      <div className="grid gap-[16px] md:gap-[20px]">
        <header>
          <AdminPageTitle>{adminT("admin.search.title")}</AdminPageTitle>
          <p className="text-ink-3 mt-[6px] text-[14px]">
            {adminT("admin.search.lead", { min: MIN })}
          </p>
        </header>
        <AdminTabs
          label={adminT("admin.search.window.label")}
          tabs={searchInsightWindows.map((days) => ({
            key: String(days),
            label: adminT("admin.search.window.option", { days }),
            href: viewHref({ ...query, days }),
            current: days === query.days,
          }))}
        />
        <Filters query={query} />
        {insights.totals.searches === 0 ? (
          <AdminEmpty title={adminT("admin.search.empty.title")}>
            <AdminNote>{adminT("admin.search.empty.body")}</AdminNote>
          </AdminEmpty>
        ) : (
          <>
            <AdminSection
              title={adminT("admin.search.totals.title")}
              note={adminT("admin.search.totals.withheldNote")}
            >
              <TotalsTable totals={insights.totals} />
            </AdminSection>
            <AdminSection title={adminT("admin.search.top.title")}>
              <QueryTable
                rows={insights.top}
                caption={adminT("admin.search.top.caption", { min: MIN })}
                testId="top"
              />
            </AdminSection>
            <AdminSection title={adminT("admin.search.noResults.title")}>
              <QueryTable
                rows={insights.topNoResults}
                caption={adminT("admin.search.noResults.caption", { min: MIN })}
                testId="noResults"
              />
            </AdminSection>
          </>
        )}
      </div>
    </AdminFrame>
  );
}
