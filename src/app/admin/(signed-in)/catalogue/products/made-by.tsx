/**
 * @purpose The product editor's Made by tab: every florist who makes the bouquet, per country, and whose bouquet it is
 * @spec 030b
 *
 * Spec 030b §14.2 B, §14.5 (artboards `admin-product-edit-made-by-{desktop,mobile}.dc.html`;
 * AC-45, AC-51, AC-56; TASK-443). Opens with the editor's permission; the money columns need
 * `finance.view` (as do the open retail prices above each country) and are computed only then (`productSuppliers`, the same `mappingMarginRow` as the
 * florist's Products and prices tab); the origin is set with `catalogue.supplier`. Demo florists
 * only behind "Include demo florists". Read only otherwise: mappings change on the florist's
 * page, prices on the Prices tab.
 */
import type { ReactElement } from "react";

import type { AdminSession } from "@/lib/auth/admin";
import { adminRequestId, adminT, can } from "@/modules/admin";
import { todayIn } from "@/modules/admin/finance";
import {
  type MappingLine,
  productSuppliers,
  readSupply,
  SUPPLY_VIEW_ACTION,
} from "@/modules/admin/supply";
import { formatRegionName } from "@/modules/i18n";
import { AdminButton } from "@/modules/ui/admin/AdminControls";
import {
  AdminCell,
  AdminChip,
  AdminEmpty,
  AdminField,
  AdminNote,
  AdminRow,
  AdminSecondLine,
  AdminTable,
  AdminTableLink,
  adminControlClass,
} from "@/modules/ui/admin/AdminData";
import { AdminSection } from "@/modules/ui/admin/AdminRecord";

import {
  amount,
  coverageText,
  figureTexts,
  RateDate,
  SaleChip,
  SizeLabel,
  SUPPLY_PATH,
  yesNo,
} from "../../supply/view";
import { PartnerStatusChip } from "../../partners/view";
import { setOriginAction } from "./actions";

const BASE = "/admin/catalogue/products";
const BASE_COLUMNS = [
  "florist",
  "size",
  "canFulfil",
  "covers",
  "saleable",
] as const;
const MONEY_COLUMNS = [
  "floristPrice",
  "shown",
  "vat",
  "net",
  "margin",
  "share",
] as const;

function OriginForm({
  productId,
  sku,
  lines,
  mayEdit,
}: {
  readonly productId: string;
  readonly sku: string;
  readonly lines: readonly MappingLine[];
  readonly mayEdit: boolean;
}): ReactElement {
  const product = lines[0]?.product;
  const originId = product?.originPartnerId ?? null;
  const florists = [
    ...new Map(lines.map((line) => [line.partner.id, line.partner])).values(),
  ];
  const owner = florists.find((partner) => partner.id === originId);
  const gone = originId !== null && owner === undefined;
  return (
    <AdminSection title={adminT("admin.catalogue.madeBy.origin.title")}>
      {mayEdit ? (
        <form
          action={setOriginAction}
          className="flex flex-wrap items-end gap-[12px]"
        >
          <input type="hidden" name="productId" value={productId} />
          <input type="hidden" name="sku" value={sku} />
          <input
            type="hidden"
            name="expectedUpdatedAt"
            value={product?.originUpdatedAt ?? ""}
          />
          <AdminField
            id="origin-partner"
            label={adminT("admin.catalogue.madeBy.origin.label")}
            hint={adminT("admin.catalogue.madeBy.origin.hint")}
          >
            <select
              id="origin-partner"
              name="partnerId"
              defaultValue={owner?.id ?? ""}
              aria-describedby="origin-partner-hint"
              className={adminControlClass(false)}
            >
              <option value="">
                {adminT("admin.catalogue.madeBy.origin.none")}
              </option>
              {florists.map((partner) => (
                <option key={partner.id} value={partner.id}>
                  {adminT("admin.catalogue.madeBy.badge", {
                    code: partner.code,
                  })}
                </option>
              ))}
            </select>
          </AdminField>
          <AdminButton tone="ghost">
            {adminT("admin.catalogue.madeBy.origin.save")}
          </AdminButton>
        </form>
      ) : (
        <p className="m-0 text-[14px]">
          {owner === undefined
            ? adminT("admin.catalogue.madeBy.origin.none")
            : adminT("admin.catalogue.madeBy.badge", { code: owner.code })}
        </p>
      )}
      {gone ? (
        <AdminNote>{adminT("admin.catalogue.madeBy.origin.gone")}</AdminNote>
      ) : null}
    </AdminSection>
  );
}

function CountryTable({
  iso2,
  lines,
  money,
}: {
  readonly iso2: string;
  readonly lines: readonly MappingLine[];
  readonly money: boolean;
}): ReactElement {
  const country = formatRegionName(iso2, "en");
  const prices = [
    ...new Set(
      lines.flatMap((line) =>
        line.countries
          .filter((entry) => entry.iso2 === iso2 && entry.price !== null)
          .map((entry) =>
            entry.price === null
              ? ""
              : amount(entry.price.grossMinor, entry.price.currency),
          ),
      ),
    ),
  ];
  const columns = [...BASE_COLUMNS, ...(money ? MONEY_COLUMNS : [])];
  return (
    <AdminSection title={country}>
      <AdminNote>
        {money
          ? `${
              prices.length === 0
                ? adminT("admin.catalogue.madeBy.noPrice", { country })
                : adminT("admin.catalogue.madeBy.prices", {
                    prices: prices.join(", "),
                  })
            } `
          : null}
        <a
          href={`${SUPPLY_PATH}?country=${iso2}`}
          className="text-link font-bold underline"
        >
          {adminT("admin.catalogue.madeBy.matrix", { country })}
        </a>
      </AdminNote>
      <div className="overflow-x-auto">
        <AdminTable
          caption={adminT("admin.catalogue.madeBy.caption", { country })}
          columns={columns.map((key) => ({
            key,
            label: adminT(`admin.catalogue.madeBy.column.${key}`, { country }),
          }))}
        >
          {lines.flatMap((line) =>
            line.countries
              .filter((entry) => entry.iso2 === iso2)
              .map(({ cell }) => {
                const figures =
                  cell.figures === null ? null : figureTexts(cell.figures);
                return (
                  <AdminRow key={`${line.partner.id}:${line.tierKey}`}>
                    <AdminCell top>
                      <AdminTableLink
                        href={`/admin/partners/${encodeURIComponent(line.partner.code)}`}
                      >
                        {line.partner.code}
                      </AdminTableLink>
                      <AdminSecondLine>
                        {line.partner.cityLabel}{" "}
                        <PartnerStatusChip status={line.partner.status} />{" "}
                        {line.origin ? (
                          <AdminChip tone="sky">
                            {adminT("admin.catalogue.madeBy.badge", {
                              code: line.partner.code,
                            })}
                          </AdminChip>
                        ) : null}
                      </AdminSecondLine>
                    </AdminCell>
                    <AdminCell top>
                      <SizeLabel tierKey={line.tierKey} />
                    </AdminCell>
                    <AdminCell top>{yesNo(line.mapping.canFulfil)}</AdminCell>
                    <AdminCell top>
                      {coverageText(
                        line.coverage.find((c) => c.iso2 === iso2) ?? null,
                      )}
                    </AdminCell>
                    <AdminCell top>
                      <SaleChip reason={cell.reason} />
                    </AdminCell>
                    {money ? (
                      <>
                        <AdminCell top align="end" nowrap>
                          {amount(
                            line.mapping.payoutMinor,
                            line.mapping.currency,
                          )}
                        </AdminCell>
                        {figures === null || cell.figures === null ? (
                          <AdminCell top colSpan={5}>
                            <span className="text-ink-3">
                              {adminT("admin.catalogue.madeBy.noFigures")}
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
                      </>
                    ) : null}
                  </AdminRow>
                );
              }),
          )}
        </AdminTable>
      </div>
    </AdminSection>
  );
}

export async function MadeByTab({
  productId,
  sku,
  session,
  includeDemo,
}: {
  readonly productId: string;
  readonly sku: string;
  readonly session: AdminSession;
  readonly includeDemo: boolean;
}): Promise<ReactElement> {
  const money = can(session.roles, "finance.view");
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const all = await readSupply(actor, SUPPLY_VIEW_ACTION, (db) =>
    productSuppliers(
      db,
      productId,
      money,
      true,
      todayIn(session.timeZone, new Date()),
    ),
  );
  const lines = includeDemo
    ? all
    : all.filter((line) => line.partner.status !== "demo");
  const countries = [
    ...new Set(lines.flatMap((line) => line.countries.map((c) => c.iso2))),
  ].sort();

  return (
    <div className="grid gap-[16px]">
      <OriginForm
        productId={productId}
        sku={sku}
        lines={all}
        mayEdit={can(session.roles, "catalogue.supplier")}
      />
      <form
        method="get"
        action={`${BASE}/${sku}`}
        className="flex flex-wrap items-center gap-[12px]"
      >
        <input type="hidden" name="tab" value="madeBy" />
        <label className="flex min-h-[36px] items-center gap-[8px] text-[14px]">
          <input
            type="checkbox"
            name="includeDemo"
            value="1"
            defaultChecked={includeDemo}
          />
          {adminT("admin.catalogue.madeBy.includeDemo")}
        </label>
        <AdminButton tone="ghost">
          {adminT("admin.catalogue.madeBy.show")}
        </AdminButton>
      </form>
      {all.length === 0 ? (
        <AdminEmpty title={adminT("admin.catalogue.madeBy.none.title")}>
          <p className="m-0 text-[14px]">
            {adminT("admin.catalogue.madeBy.none.body")}
          </p>
        </AdminEmpty>
      ) : lines.length === 0 ? (
        <AdminEmpty title={adminT("admin.catalogue.madeBy.onlyDemo.title")}>
          <p className="m-0 text-[14px]">
            {adminT("admin.catalogue.madeBy.onlyDemo.body")}
          </p>
        </AdminEmpty>
      ) : (
        countries.map((iso2) => (
          <CountryTable key={iso2} iso2={iso2} lines={lines} money={money} />
        ))
      )}
      {lines.some((line) => line.countries.length === 0) ? (
        <AdminNote>
          {adminT("admin.catalogue.madeBy.nowhere", {
            codes: [
              ...new Set(
                lines
                  .filter((line) => line.countries.length === 0)
                  .map((line) => line.partner.code),
              ),
            ].join(", "),
          })}
        </AdminNote>
      ) : null}
    </div>
  );
}
