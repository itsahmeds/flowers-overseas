/**
 * @purpose GET /admin/coverage: florists per product and country, core range first, the warnings and the waitlist counts
 * @spec 004
 *
 * Spec 004 §14 A-founder-2026-10-24a item 12 (AC-113, AC-86's admin clause; spec 012b §14
 * A-founder-2026-10-24a pointer; TASK-396), after `docs/design/wireframes/admin-coverage-desktop
 * .dc.html` and `-mobile`. `catalogue.read`, 403 without. Server-rendered, read-only, no personal
 * data. The "Show" filter is four links, so it works without JavaScript. Every warning is text
 * beside its icon, never colour alone.
 */
import type { ReactElement } from "react";

import { SearchParamsSchema } from "@/lib/boundary";
import {
  type CoverageCell,
  type CoverageMatrix,
  type CoverageRow,
  CoverageViewSchema,
  adminRequestId,
  adminT,
  catalogueBackupWarning,
  coverageView,
  coverageViewOf,
  coverageViews,
  requireAdminPage,
} from "@/modules/admin";
import { CORE_MIN_FLORISTS } from "@/config/commerce";
import { formatNumber, formatRegionName } from "@/modules/i18n";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import {
  AdminCell,
  AdminChip,
  AdminCode,
  AdminEmpty,
  AdminRow,
  AdminSecondLine,
  AdminTable,
  AdminTabs,
} from "@/modules/ui/admin/AdminData";

import { AdminFrame } from "../frame";

export const dynamic = "force-dynamic";

const PATH = "/admin/coverage";

function Cell({ cell }: { readonly cell: CoverageCell }): ReactElement {
  const count = formatNumber(cell.florists, "en");
  if (cell.warning === "none") return <>{count}</>;
  return (
    <span className="grid gap-[2px]">
      <span>{count}</span>
      <span className="text-warning text-[12px] font-bold whitespace-nowrap">
        <span aria-hidden="true">⚠ </span>
        {cell.warning === "hidden"
          ? adminT("admin.coverage.warning.hidden")
          : adminT("admin.coverage.warning.underMin", {
              min: CORE_MIN_FLORISTS,
            })}
      </span>
    </span>
  );
}

function CoreCell({ row }: { readonly row: CoverageRow }): ReactElement {
  if (row.coreRank === null) return <>{adminT("admin.coverage.notCore")}</>;
  return (
    <>
      <AdminChip tone="ink">
        {adminT("admin.coverage.core", { rank: row.coreRank })}
      </AdminChip>
      <AdminSecondLine>
        {adminT(
          row.shownBeforeChoice
            ? "admin.coverage.shownBeforeChoice"
            : "admin.coverage.hiddenBeforeChoice",
        )}
      </AdminSecondLine>
    </>
  );
}

function Matrix({
  matrix,
}: {
  readonly matrix: CoverageMatrix;
}): ReactElement {
  return (
    <div className="overflow-x-auto">
      <AdminTable
        caption={adminT("admin.coverage.caption")}
        columns={[
          { key: "product", label: adminT("admin.coverage.column.product") },
          { key: "core", label: adminT("admin.coverage.column.core") },
          ...matrix.columns.map((column) => ({
            key: column.iso2,
            label: adminT("admin.coverage.column.country", {
              country: formatRegionName(column.iso2, "en"),
              count: column.florists,
            }),
            align: "end" as const,
          })),
          { key: "without", label: adminT("admin.coverage.column.without") },
        ]}
      >
        {matrix.rows.map((row) => (
          <AdminRow key={row.sku}>
            <AdminCell>
              {row.name}
              <AdminSecondLine>
                <AdminCode>{row.sku}</AdminCode>
              </AdminSecondLine>
            </AdminCell>
            <AdminCell>
              <CoreCell row={row} />
            </AdminCell>
            {row.cells.map((cell) => (
              <AdminCell key={cell.iso2} align="end">
                <Cell cell={cell} />
              </AdminCell>
            ))}
            <AdminCell nowrap>
              {row.coreRank === null || row.countriesWithout === 0
                ? null
                : adminT("admin.coverage.without", {
                    count: row.countriesWithout,
                  })}
            </AdminCell>
          </AdminRow>
        ))}
        <AdminRow highlight>
          <AdminCell>{adminT("admin.coverage.waitlist")}</AdminCell>
          <AdminCell>{null}</AdminCell>
          {matrix.columns.map((column) => (
            <AdminCell key={column.iso2} align="end">
              {formatNumber(column.waitlist, "en")}
            </AdminCell>
          ))}
          <AdminCell>{null}</AdminCell>
        </AdminRow>
      </AdminTable>
    </div>
  );
}

export default async function CoveragePage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("catalogue.read");
  const view = CoverageViewSchema.parse(SearchParamsSchema.parse(await searchParams)["show"]);
  const full = await coverageView({
    userId: session.userId,
    requestId: await adminRequestId(),
  });
  const matrix = coverageViewOf(full, view);

  return (
    <AdminFrame
      session={session}
      current="coverage"
      backupWarning={await catalogueBackupWarning()}
    >
      <div className="grid gap-[20px]">
        <header className="grid gap-[6px]">
          <AdminPageTitle>{adminT("admin.coverage.title")}</AdminPageTitle>
          <p className="text-ink-2 max-w-[72ch] text-[15px]">
            {adminT("admin.coverage.intro")}
          </p>
        </header>
        <AdminTabs
          label={adminT("admin.coverage.show.label")}
          tabs={coverageViews.map((key) => ({
            key,
            label: adminT(`admin.coverage.show.${key}`, {
              min: CORE_MIN_FLORISTS,
            }),
            href: key === "all" ? PATH : `${PATH}?show=${key}`,
            current: key === view,
          }))}
        />
        {matrix.rows.length === 0 ? (
          <AdminEmpty title={adminT("admin.coverage.empty")} />
        ) : (
          <Matrix matrix={matrix} />
        )}
        {full.waitlistElsewhere.length === 0 ? null : (
          <section className="grid gap-[8px]">
            <h2 className="text-[15px] font-bold">
              {adminT("admin.coverage.waitlistElsewhere")}
            </h2>
            <ul className="text-ink-2 grid gap-[4px] text-[14px]">
              {full.waitlistElsewhere.map((entry) => (
                <li key={entry.iso2}>
                  {adminT("admin.coverage.waitlistCountry", {
                    country: formatRegionName(entry.iso2, "en"),
                    count: entry.count,
                  })}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </AdminFrame>
  );
}
