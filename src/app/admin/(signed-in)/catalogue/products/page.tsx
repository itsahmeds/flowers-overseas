/**
 * @purpose GET /admin/catalogue/products: every product, 50 a page, searchable by SKU or name, its status, countries, text languages and florist
 * @spec 012b
 *
 * Spec 012b §5.3 "`/admin/catalogue/products`" (TASK-297), after
 * `docs/design/wireframes/admin-products-desktop.dc.html` and `-mobile`. Admin layout, English,
 * SSR `no-store`. Every signed-in role reads the list; New product is absent, with the reason,
 * without `catalogue.edit` (spec 004 §14 A20). Names and SKUs, never a person, in the rows.
 * `q` finds a SKU or a part of the English name; fifty products a page under
 * "{first} to {last} of {total}" (TASK-596).
 */
import type { ReactElement } from "react";

import { productTypes } from "@/config/catalogue/schemas";
import { pageHref } from "@/lib/paging";
import {
  CatalogueListFilterSchema,
  adminRequestId,
  adminT,
  can,
  catalogueBackupWarning,
  catalogueList,
  requireAdminPage,
} from "@/modules/admin";
import { formatNumber } from "@/modules/i18n";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import { adminButtonClass } from "@/modules/ui/admin/AdminControls";
import {
  AdminCell,
  AdminChip,
  AdminCode,
  AdminEmpty,
  AdminFilterBar,
  AdminFilterClear,
  AdminFilterSelect,
  AdminFilterSubmit,
  AdminFilterText,
  AdminRow,
  AdminSecondLine,
  AdminTable,
  AdminTableLink,
} from "@/modules/ui/admin/AdminData";
import { AdminFrame } from "../../frame";
import { AdminListPager } from "../../list-pager";

export const dynamic = "force-dynamic";

const BASE = "/admin/catalogue/products";
/** Spec 012b §14.10 (TASK-319): the bulk upload, reached from here. */
const IMPORT = "/admin/catalogue/import";

export default async function CatalogueProductsPage({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage();
  const filter = CatalogueListFilterSchema.parse(await searchParams);
  const actor = {
    userId: session.userId,
    requestId: await adminRequestId(),
    roles: session.roles,
  };
  const { rows, counts, pager } = await catalogueList(actor, filter);
  const mayEdit = can(session.roles, "catalogue.edit");
  const newButton = mayEdit ? (
    <div className="flex flex-wrap gap-[10px]">
      <a href={IMPORT} className={adminButtonClass("ghost")}>
        {adminT("admin.catalogue.uploadLink")}
      </a>
      <a href={`${BASE}/new`} className={adminButtonClass("primary")}>
        {adminT("admin.catalogue.newProduct")}
      </a>
    </div>
  ) : (
    <p className="text-ink-3 text-[13px]">
      {adminT("admin.catalogue.readOnly")}
    </p>
  );
  const n = (value: number): string => formatNumber(value, "en");

  return (
    <AdminFrame
      session={session}
      current="catalogue"
      backupWarning={await catalogueBackupWarning()}
    >
      <div className="grid gap-[20px]">
        <header className="flex flex-wrap items-end justify-between gap-[12px]">
          <div>
            <AdminPageTitle>{adminT("admin.catalogue.title")}</AdminPageTitle>
            {counts.products === 0 ? null : (
              <p className="text-ink-3 mt-[6px] text-[14px]">
                {adminT("admin.catalogue.summary", {
                  total: counts.products,
                  florist: n(counts.florist),
                  seed: n(counts.seed),
                })}
              </p>
            )}
          </div>
          {newButton}
        </header>
        {counts.products === 0 ? (
          <AdminEmpty title={adminT("admin.catalogue.empty.title")}>
            <p>{adminT("admin.catalogue.empty.body")}</p>
          </AdminEmpty>
        ) : (
          <>
            <AdminFilterBar label={adminT("admin.catalogue.filters.label")}>
              <AdminFilterText
                id="catalogue-q"
                name="q"
                label={adminT("admin.catalogue.filters.search")}
                value={filter.q}
              />
              <AdminFilterSelect
                id="catalogue-type"
                name="type"
                label={adminT("admin.catalogue.filters.type")}
                anyLabel={adminT("admin.catalogue.filters.anyType")}
                options={productTypes.map((type) => ({
                  value: type,
                  label: adminT(`admin.catalogue.type.${type}`),
                }))}
                value={filter.type}
              />
              <AdminFilterSelect
                id="catalogue-status"
                name="status"
                label={adminT("admin.catalogue.filters.status")}
                anyLabel={adminT("admin.catalogue.filters.anyStatus")}
                options={(["draft", "active", "retired"] as const).map(
                  (status) => ({
                    value: status,
                    label: adminT(`admin.catalogue.status.${status}`),
                  }),
                )}
                value={filter.status}
              />
              <AdminFilterSelect
                id="catalogue-source"
                name="source"
                label={adminT("admin.catalogue.filters.source")}
                anyLabel={adminT("admin.catalogue.filters.anySource")}
                options={(["seed", "real"] as const).map((source) => ({
                  value: source,
                  label: adminT(`admin.catalogue.source.${source}`),
                }))}
                value={filter.source}
              />
              <AdminFilterSubmit>
                {adminT("admin.catalogue.filters.apply")}
              </AdminFilterSubmit>
              <AdminFilterClear href={BASE}>
                {adminT("admin.catalogue.filters.clear")}
              </AdminFilterClear>
            </AdminFilterBar>
            {rows.length === 0 ? (
              <AdminEmpty title={adminT("admin.catalogue.filteredEmpty.title")}>
                <a href={BASE} className={adminButtonClass("ghost")}>
                  {adminT("admin.catalogue.filteredEmpty.clear")}
                </a>
              </AdminEmpty>
            ) : (
              <div className="overflow-x-auto">
                <AdminTable
                  columns={[
                    {
                      key: "product",
                      label: adminT("admin.catalogue.columns.product"),
                    },
                    {
                      key: "type",
                      label: adminT("admin.catalogue.columns.type"),
                    },
                    {
                      key: "priced",
                      label: adminT("admin.catalogue.columns.pricedIn"),
                    },
                    {
                      key: "status",
                      label: adminT("admin.catalogue.columns.status"),
                    },
                    {
                      key: "text",
                      label: adminT("admin.catalogue.columns.text"),
                    },
                    {
                      key: "notes",
                      label: adminT("admin.catalogue.columns.notes"),
                    },
                  ]}
                >
                  {rows.map((row) => (
                    <AdminRow key={row.id} muted={row.status === "retired"}>
                      <AdminCell>
                        <AdminTableLink href={`${BASE}/${row.sku}`}>
                          {row.name ?? row.sku}
                        </AdminTableLink>
                        <AdminSecondLine>
                          <AdminCode>{row.sku}</AdminCode>
                          {row.florists.length === 0
                            ? null
                            : ` · ${row.florists.join(", ")}`}
                        </AdminSecondLine>
                      </AdminCell>
                      <AdminCell nowrap>
                        {adminT(`admin.catalogue.type.${row.productType}`)}
                      </AdminCell>
                      <AdminCell nowrap>
                        {adminT("admin.catalogue.pricedIn", {
                          count: row.pricedIn,
                        })}
                      </AdminCell>
                      <AdminCell nowrap>
                        <AdminChip
                          tone={row.status === "active" ? "ok" : "plain"}
                        >
                          {adminT(`admin.catalogue.status.${row.status}`)}
                        </AdminChip>
                      </AdminCell>
                      <AdminCell nowrap>{row.copyLocales.join(" ")}</AdminCell>
                      <AdminCell nowrap>
                        {row.source === "seed" ? (
                          <AdminChip tone="demo">
                            {adminT("admin.catalogue.placeholderChip")}
                          </AdminChip>
                        ) : null}
                      </AdminCell>
                    </AdminRow>
                  ))}
                </AdminTable>
              </div>
            )}
            <AdminListPager
              pager={pager}
              href={(page) =>
                pageHref(
                  BASE,
                  {
                    q: filter.q,
                    type: filter.type,
                    status: filter.status,
                    source: filter.source,
                  },
                  page,
                )
              }
            />
          </>
        )}
      </div>
    </AdminFrame>
  );
}
