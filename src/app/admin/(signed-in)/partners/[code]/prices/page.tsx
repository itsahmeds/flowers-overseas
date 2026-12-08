/**
 * @purpose GET /admin/partners/[code]/prices: the florist's Products and prices tab (mappings, margins, saleability, flags, history)
 * @spec 030b
 *
 * Spec 030b §2.6 and §14.2 B (artboards `admin-partner-prices-{desktop,mobile}.dc.html`; AC-1,
 * AC-2, AC-25, AC-46, AC-56; TASK-443). `finance.view` (admin only): every other role gets 403
 * and no tab. Read only: prices change in spec 012b's catalogue. One row per mapping and country
 * with the product status, origin ("Own bouquet" or "Also makes"), saleability with the reason,
 * the figures of `mappingMarginRow` (spec 012b's `marginView` with this mapping as its payout)
 * and this florist's supply flags; then the add-on line and the price history from `audit_log`.
 */
import { notFound } from "next/navigation";
import type { ReactElement } from "react";

import { adminRequestId, adminT, can, requireAdminPage } from "@/modules/admin";
import { todayIn } from "@/modules/admin/finance";
import {
  type MappingLine,
  partnerPriceHistory,
  partnerSupply,
  type PriceChange,
  readSupply,
  SUPPLY_VIEW_ACTION,
} from "@/modules/admin/supply";
import { formatDate, formatRegionName } from "@/modules/i18n";
import { partnerHead } from "@/modules/partners";
import {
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
import { AdminSection } from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../../frame";
import {
  amount,
  coverageText,
  figureTexts,
  FlagChips,
  RateDate,
  SaleChip,
  SizeLabel,
  SUPPLY_EXPORT_PATH,
  SUPPLY_PATH,
  yesNo,
} from "../../../supply/view";
import { PartnerTabHead } from "../tabs";

export const dynamic = "force-dynamic";

const COLUMNS = [
  "product",
  "size",
  "canFulfil",
  "floristPrice",
  "country",
  "saleable",
  "retail",
  "vat",
  "net",
  "margin",
  "share",
  "flags",
] as const;

function ProductCell({ line }: { readonly line: MappingLine }): ReactElement {
  return (
    <AdminCell top>
      <AdminTableLink
        href={`/admin/catalogue/products/${line.product.sku}?tab=madeBy`}
      >
        {line.product.name}
      </AdminTableLink>
      <AdminSecondLine>
        <AdminCode>{line.product.sku}</AdminCode>{" "}
        <AdminChip tone={line.product.status === "active" ? "ok" : "plain"}>
          {adminT(`admin.catalogue.status.${line.product.status}`)}
        </AdminChip>{" "}
        <AdminChip tone={line.origin ? "sky" : "plain"}>
          {adminT(
            line.origin
              ? "admin.partners.prices.origin.own"
              : "admin.partners.prices.origin.also",
          )}
        </AdminChip>
      </AdminSecondLine>
    </AdminCell>
  );
}

function LineRows({ line }: { readonly line: MappingLine }): ReactElement {
  const head = (
    <>
      <ProductCell line={line} />
      <AdminCell top>
        <SizeLabel tierKey={line.tierKey} />
      </AdminCell>
      <AdminCell top>{yesNo(line.mapping.canFulfil)}</AdminCell>
      <AdminCell top align="end" nowrap>
        {amount(line.mapping.payoutMinor, line.mapping.currency)}
      </AdminCell>
    </>
  );
  if (line.countries.length === 0) {
    return (
      <AdminRow>
        {head}
        <AdminCell top colSpan={COLUMNS.length - 4}>
          {adminT("admin.partners.prices.nowhere")}
        </AdminCell>
      </AdminRow>
    );
  }
  return (
    <>
      {line.countries.map(({ iso2, cell, flags }, index) => {
        const figures =
          cell.figures === null ? null : figureTexts(cell.figures);
        return (
          <AdminRow key={iso2}>
            {index === 0 ? (
              head
            ) : (
              <AdminCell top colSpan={4}>
                <span className="sr-only">{line.product.name}</span>
              </AdminCell>
            )}
            <AdminCell top>
              {formatRegionName(iso2, "en")}
              <AdminSecondLine>
                {coverageText(
                  line.coverage.find((c) => c.iso2 === iso2) ?? null,
                )}
              </AdminSecondLine>
            </AdminCell>
            <AdminCell top>
              <SaleChip reason={cell.reason} />
            </AdminCell>
            {figures === null || cell.figures === null ? (
              <AdminCell top colSpan={5}>
                <span className="text-ink-3">
                  {adminT(
                    line.mapping.canFulfil
                      ? "admin.partners.prices.noPrice"
                      : "admin.partners.prices.cannotMake",
                  )}
                </span>
              </AdminCell>
            ) : (
              <>
                <AdminCell top align="end" nowrap>
                  {figures.gross}
                </AdminCell>
                <AdminCell top align="end" nowrap>
                  {figures.vat}
                </AdminCell>
                <AdminCell top align="end" nowrap>
                  {figures.net}
                </AdminCell>
                <AdminCell top align="end" nowrap>
                  {figures.margin}
                  <RateDate figures={cell.figures} />
                </AdminCell>
                <AdminCell top align="end" nowrap>
                  {figures.share}
                </AdminCell>
              </>
            )}
            <AdminCell top>
              <FlagChips flags={flags} />
            </AdminCell>
          </AdminRow>
        );
      })}
    </>
  );
}

function History({
  changes,
  zone,
}: {
  readonly changes: readonly PriceChange[];
  readonly zone: string;
}): ReactElement {
  return (
    <AdminSection title={adminT("admin.partners.prices.history.title")}>
      {changes.length === 0 ? (
        <AdminNote>{adminT("admin.partners.prices.history.none")}</AdminNote>
      ) : (
        <div className="overflow-x-auto">
          <AdminTable
            caption={adminT("admin.partners.prices.history.caption")}
            columns={[
              { key: "at", label: adminT("admin.partners.prices.history.at") },
              {
                key: "product",
                label: adminT("admin.partners.prices.column.product"),
              },
              {
                key: "before",
                label: adminT("admin.partners.prices.history.before"),
                align: "end",
              },
              {
                key: "after",
                label: adminT("admin.partners.prices.history.after"),
                align: "end",
              },
            ]}
          >
            {changes.map((change) => (
              <AdminRow
                key={`${change.at.toISOString()}:${change.sku}:${change.tierKey}`}
              >
                <AdminCell nowrap>
                  {formatDate(change.at, "en", "dayMonthYear", zone)}
                </AdminCell>
                <AdminCell>
                  {change.name} <SizeLabel tierKey={change.tierKey} />
                </AdminCell>
                <AdminCell align="end" nowrap>
                  {amount(change.beforeMinor, change.currency)}
                </AdminCell>
                <AdminCell align="end" nowrap>
                  {amount(change.afterMinor, change.currency)}
                </AdminCell>
              </AdminRow>
            ))}
          </AdminTable>
        </div>
      )}
    </AdminSection>
  );
}

export default async function AdminPartnerPricesPage({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("finance.view");
  const { code } = await params;
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const head = await partnerHead(actor, code);
  if (head === undefined) notFound();
  const today = todayIn(session.timeZone, new Date());
  const { lines, changes } = await readSupply(
    actor,
    SUPPLY_VIEW_ACTION,
    async (db) => ({
      lines: await partnerSupply(db, head.id, today),
      changes: await partnerPriceHistory(db, head.id),
    }),
  );
  const covered = lines[0]?.coverage[0]?.iso2;
  const encoded = encodeURIComponent(head.code);

  return (
    <AdminFrame session={session} current="partners">
      <div className="grid gap-[16px] md:gap-[20px]">
        <PartnerTabHead head={head} roles={session.roles} current="prices">
          <p className="text-ink-2 m-0 flex flex-wrap gap-x-[16px] gap-y-[6px] text-[14px]">
            <span>{adminT("admin.partners.prices.readOnly")}</span>
            <a
              href={
                covered === undefined
                  ? SUPPLY_PATH
                  : `${SUPPLY_PATH}?country=${covered}`
              }
              className="text-link font-bold underline"
            >
              {adminT("admin.partners.prices.matrix")}
            </a>
            {can(session.roles, "finance.export") && lines.length > 0 ? (
              <a
                href={`${SUPPLY_EXPORT_PATH}?partner=${encoded}`}
                className="text-link font-bold underline"
              >
                {adminT("admin.supply.csv")}
              </a>
            ) : null}
          </p>
        </PartnerTabHead>
        <AdminSection title={adminT("admin.partners.prices.title")}>
          {lines.length === 0 ? (
            <AdminEmpty title={adminT("admin.partners.prices.empty.title")}>
              <p className="m-0 text-[14px]">
                {adminT("admin.partners.prices.empty.body")}
              </p>
            </AdminEmpty>
          ) : (
            <div className="overflow-x-auto">
              <AdminTable
                caption={adminT("admin.partners.prices.caption")}
                columns={COLUMNS.map((column) => ({
                  key: column,
                  label: adminT(`admin.partners.prices.column.${column}`),
                }))}
              >
                {lines.map((line) => (
                  <LineRows
                    key={`${line.product.id}:${line.tierKey}`}
                    line={line}
                  />
                ))}
              </AdminTable>
            </div>
          )}
          <AdminNote>{adminT("admin.partners.prices.addons")}</AdminNote>
        </AdminSection>
        <History changes={changes} zone={session.timeZone} />
      </div>
    </AdminFrame>
  );
}
