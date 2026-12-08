/**
 * @purpose GET /admin/supply: every bouquet size priced in a country against every florist covering it, with the gaps flagged
 * @spec 030b
 *
 * Spec 030b §14.2 B, §14.5 (artboards `admin-supply-{desktop,mobile}.dc.html`; AC-36, AC-47 to
 * AC-49, AC-56; TASK-443). `supply.view` (admin, ops). Prices, the two money flags and the
 * figures need `finance.view`; without it no figure is computed and a money flag in the URL is a
 * field error that runs no supply query (AC-48). The CSV button needs `finance.export`. Six SQL
 * statements whatever the number of products (AC-49). Countries are data: the default is the
 * first `live` country by ISO code, else the first `demo` one.
 */
import type { ReactElement } from "react";

import { SearchParamsSchema } from "@/lib/boundary";
import { adminRequestId, adminT, can, requireAdminPage } from "@/modules/admin";
import { todayIn } from "@/modules/admin/finance";
import {
  MONEY_FLAGS,
  parseSupplyQuery,
  PRODUCT_STATUSES,
  readSupply,
  SUPPLY_FLAGS,
  SUPPLY_VIEW_ACTION,
  type SupplyCell,
  type SupplyCountry,
  type SupplyMatrix,
  supplyMatrix,
  type SupplyQuery,
} from "@/modules/admin/supply";
import { formatNumber, formatRegionName } from "@/modules/i18n";
import {
  AdminCell,
  AdminChip,
  AdminCode,
  AdminEmpty,
  AdminFilterBar,
  AdminFilterSelect,
  AdminFilterSubmit,
  AdminNote,
  AdminRow,
  AdminSecondLine,
  AdminTable,
  AdminTableLink,
} from "@/modules/ui/admin/AdminData";
import { AdminRecordHead } from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../frame";

import {
  amount,
  FlagChips,
  flagText,
  SizeLabel,
  SUPPLY_EXPORT_PATH,
  SUPPLY_PATH,
} from "./view";

export const dynamic = "force-dynamic";

function countryName(iso2: string): string {
  return formatRegionName(iso2, "en");
}

function Filters({
  countries,
  query,
  country,
  money,
  error,
}: {
  readonly countries: readonly SupplyCountry[];
  readonly query: Partial<SupplyQuery>;
  readonly country: string | undefined;
  readonly money: boolean;
  readonly error: boolean;
}): ReactElement {
  const flags = SUPPLY_FLAGS.filter(
    (flag) => money || !MONEY_FLAGS.includes(flag),
  );
  const status = query.status?.length === 1 ? query.status[0] : undefined;
  return (
    <AdminFilterBar
      label={adminT("admin.supply.filter.label")}
      action={SUPPLY_PATH}
    >
      <AdminFilterSelect
        id="supply-country"
        name="country"
        label={adminT("admin.supply.filter.country")}
        anyLabel={adminT("admin.supply.filter.countryDefault")}
        options={countries.map((c) => ({
          value: c.iso2,
          label: countryName(c.iso2),
        }))}
        value={country}
      />
      <AdminFilterSelect
        id="supply-status"
        name="status"
        label={adminT("admin.supply.filter.status")}
        anyLabel={adminT("admin.supply.filter.statusDefault")}
        options={PRODUCT_STATUSES.map((s) => ({
          value: s,
          label: adminT(`admin.catalogue.status.${s}`),
        }))}
        value={status}
      />
      <div className="grid gap-[4px]">
        <AdminFilterSelect
          id="supply-flag"
          name="flag"
          label={adminT("admin.supply.filter.flag")}
          anyLabel={adminT("admin.supply.filter.flagAll")}
          options={flags.map((flag) => ({
            value: flag,
            label: flagText(flag),
          }))}
          value={error ? undefined : query.flag}
        />
        {error ? (
          <p
            id="supply-flag-error"
            role="alert"
            className="text-danger m-0 text-[13px] font-bold"
          >
            {adminT("admin.supply.filter.flagError")}
          </p>
        ) : null}
      </div>
      <label className="flex min-h-[36px] items-center gap-[8px] text-[14px]">
        <input
          type="checkbox"
          name="includeDemo"
          value="1"
          defaultChecked={query.includeDemo === true}
        />
        {adminT("admin.supply.filter.includeDemo")}
      </label>
      <AdminFilterSubmit>
        {adminT("admin.supply.filter.show")}
      </AdminFilterSubmit>
    </AdminFilterBar>
  );
}

function Counts({
  matrix,
  money,
}: {
  readonly matrix: SupplyMatrix;
  readonly money: boolean;
}): ReactElement {
  return (
    <ul
      aria-label={adminT("admin.supply.counts")}
      className="m-0 flex list-none flex-wrap gap-[8px] p-0"
    >
      {SUPPLY_FLAGS.filter((flag) => money || !MONEY_FLAGS.includes(flag)).map(
        (flag) => (
          <li key={flag}>
            <a
              href={`${SUPPLY_PATH}?country=${matrix.country}&flag=${flag}`}
              className="text-ink inline-flex items-center gap-[6px] text-[14px] no-underline"
            >
              <AdminChip tone={matrix.counts[flag] === 0 ? "plain" : "warn"}>
                {flagText(flag)}
              </AdminChip>
              <span className="font-bold [font-variant-numeric:tabular-nums]">
                {formatNumber(matrix.counts[flag], "en")}
              </span>
            </a>
          </li>
        ),
      )}
    </ul>
  );
}

function CellText({
  cell,
  money,
}: {
  readonly cell: SupplyCell | undefined;
  readonly money: boolean;
}): ReactElement {
  if (cell === undefined) {
    return (
      <span className="text-ink-3">
        <span aria-hidden="true">·</span>
        <span className="sr-only">{adminT("admin.supply.cell.notMapped")}</span>
      </span>
    );
  }
  if (!cell.mapping.canFulfil) {
    return (
      <span className="text-ink-3">
        {adminT("admin.supply.cell.cannotMake")}
      </span>
    );
  }
  return (
    <span className="grid gap-[2px]">
      <span>
        {money
          ? amount(cell.mapping.payoutMinor, cell.mapping.currency)
          : adminT("admin.supply.cell.makes")}
      </span>
      <FlagChips flags={cell.flags} />
    </span>
  );
}

function Matrix({
  matrix,
  money,
}: {
  readonly matrix: SupplyMatrix;
  readonly money: boolean;
}): ReactElement {
  const name = countryName(matrix.country);
  return (
    <div className="overflow-x-auto">
      <AdminTable
        caption={adminT("admin.supply.caption", { country: name })}
        columns={[
          { key: "product", label: adminT("admin.supply.column.product") },
          ...matrix.columns.map((partner) => ({
            key: partner.id,
            label: partner.code,
          })),
          { key: "flags", label: adminT("admin.supply.column.flags") },
        ]}
      >
        {matrix.rows.map((row) => (
          <AdminRow key={`${row.product.id}:${row.tierKey}`}>
            <AdminCell top>
              <AdminTableLink
                href={`/admin/catalogue/products/${row.product.sku}?tab=madeBy`}
              >
                {row.product.name}
              </AdminTableLink>{" "}
              <SizeLabel tierKey={row.tierKey} />
              <AdminSecondLine>
                <AdminCode>{row.product.sku}</AdminCode>
                {money && row.price !== null ? (
                  <span>
                    {" "}
                    {adminT("admin.supply.shown", {
                      price: amount(row.price.grossMinor, row.price.currency),
                    })}
                  </span>
                ) : null}
              </AdminSecondLine>
            </AdminCell>
            {matrix.columns.map((partner) => (
              <AdminCell key={partner.id} top>
                <CellText
                  cell={row.cells.find((c) => c.partner.id === partner.id)}
                  money={money}
                />
              </AdminCell>
            ))}
            <AdminCell top>
              {row.flags.length === 0 ? (
                <span className="text-ink-3">
                  {adminT("admin.supply.noFlag")}
                </span>
              ) : (
                <FlagChips flags={row.flags} />
              )}
            </AdminCell>
          </AdminRow>
        ))}
      </AdminTable>
    </div>
  );
}

export default async function AdminSupplyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("supply.view");
  const money = can(session.roles, "finance.view");
  const mayExport = can(session.roles, "finance.export");
  const raw = SearchParamsSchema.parse(await searchParams);
  const parsed = parseSupplyQuery(raw, money);
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const view = parsed.ok
    ? await readSupply(actor, SUPPLY_VIEW_ACTION, (db) =>
        supplyMatrix(
          db,
          parsed.query,
          money,
          todayIn(session.timeZone, new Date()),
        ),
      )
    : null;
  const matrix = view?.matrix ?? null;
  const country =
    matrix?.country ??
    (typeof raw.country === "string" ? raw.country : undefined);

  let body: ReactElement;
  if (view === null) {
    body = <AdminNote>{adminT("admin.supply.notDrawn")}</AdminNote>;
  } else if (matrix === null) {
    body = (
      <AdminEmpty title={adminT("admin.supply.noCountry")}>
        <span />
      </AdminEmpty>
    );
  } else if (matrix.rows.length === 0) {
    body = (
      <AdminEmpty
        title={adminT("admin.supply.empty", {
          country: countryName(matrix.country),
        })}
      >
        <a href={SUPPLY_PATH} className="text-link font-bold underline">
          {adminT("admin.supply.clear")}
        </a>
      </AdminEmpty>
    );
  } else {
    const flagged = SUPPLY_FLAGS.some((flag) => matrix.counts[flag] > 0);
    body = (
      <>
        <Counts matrix={matrix} money={money} />
        {flagged ? null : (
          <AdminNote>{adminT("admin.supply.allSaleable")}</AdminNote>
        )}
        <Matrix matrix={matrix} money={money} />
      </>
    );
  }

  return (
    <AdminFrame session={session} current="supply">
      <div className="grid gap-[16px] md:gap-[20px]">
        <AdminRecordHead
          title={adminT("admin.supply.title")}
          sub={
            <>
              <span>{adminT("admin.supply.sub")}</span>
              {mayExport && matrix !== null ? (
                <a
                  href={`${SUPPLY_EXPORT_PATH}?country=${matrix.country}`}
                  className="text-link font-bold underline"
                >
                  {adminT("admin.supply.csv")}
                </a>
              ) : null}
            </>
          }
        />
        <Filters
          countries={view?.countries ?? []}
          query={parsed.ok ? parsed.query : {}}
          country={country}
          money={money}
          error={!parsed.ok}
        />
        {body}
      </div>
    </AdminFrame>
  );
}
