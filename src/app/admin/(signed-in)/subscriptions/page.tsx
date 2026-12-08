/**
 * @purpose GET /admin/subscriptions: monthly-flowers plans, newest first, 50 a page
 * @spec 049
 *
 * `subscriptions.manage` (admin). Read only through `adminPlanList` (spec 049 §2 "Admin", AC-24):
 * reference, created (in the viewer's zone, named), status with the `test` marker, destination
 * city, product and size, deliveries delivered of the total, the next date and the total, filtered
 * by status, destination and next delivery date. No buyer or recipient contact data in a row.
 * Artboards `admin-subscriptions-desktop.dc.html` (table) and `-mobile` (cards).
 */
import type { ReactElement } from "react";

import { activeCountries } from "@/config/countries";
import { PLAN_LEAD_DAYS } from "@/config/plans";
import { SearchParamsSchema } from "@/lib/boundary";
import {
  adminRequestId,
  adminT,
  requireAdminPage,
  zoneCity,
} from "@/modules/admin";
import { formatDate, formatMoney, formatRegionName } from "@/modules/i18n";
import {
  ADMIN_PLAN_STATUSES,
  type AdminSubscriptionListItem,
  AdminSubscriptionFilterSchema,
  adminPlanList,
} from "@/modules/subscriptions";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import {
  AdminCardRow,
  AdminCardRows,
  AdminCell,
  AdminChip,
  AdminEmpty,
  AdminFilterBar,
  AdminFilterClear,
  AdminFilterSelect,
  AdminFilterSubmit,
  AdminRow,
  AdminTable,
  AdminTableLink,
  adminControlClass,
} from "@/modules/ui/admin/AdminData";
import { AdminPager } from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../frame";
import { PLANS_BASE, PlanStatusChip, planDay } from "./view";

function first(value: string | string[] | undefined): string | undefined {
  const one = Array.isArray(value) ? value[0] : value;
  return one === "" ? undefined : one;
}

function pageHref(
  filter: {
    readonly status?: string | undefined;
    readonly destination?: string | undefined;
    readonly nextFrom?: string | undefined;
  },
  page: number,
): string {
  const query = new URLSearchParams();
  if (filter.status !== undefined) query.set("status", filter.status);
  if (filter.destination !== undefined) {
    query.set("destination", filter.destination);
  }
  if (filter.nextFrom !== undefined) query.set("next", filter.nextFrom);
  if (page > 1) query.set("page", String(page));
  const search = query.toString();
  return search === "" ? PLANS_BASE : `${PLANS_BASE}?${search}`;
}

export default async function AdminSubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("subscriptions.manage");
  const query = SearchParamsSchema.parse(await searchParams);
  const filter = AdminSubscriptionFilterSchema.parse({
    status: first(query["status"]),
    destination: first(query["destination"]),
    nextFrom: first(query["next"]),
    page: first(query["page"]) ?? 1,
  });
  const { items, more } = await adminPlanList(
    { userId: session.userId, requestId: await adminRequestId() },
    filter,
  );
  const filtered =
    filter.status !== undefined ||
    filter.destination !== undefined ||
    filter.nextFrom !== undefined;
  const none = adminT("admin.plan.none");
  const created = (row: AdminSubscriptionListItem): string =>
    formatDate(row.createdAt, "en", "dayMonthTime", session.timeZone);
  const href = (row: AdminSubscriptionListItem): string =>
    `${PLANS_BASE}/${row.id}`;
  const product = (row: AdminSubscriptionListItem): string =>
    adminT("admin.plan.product", { sku: row.sku, tier: row.tierKey });
  const delivered = (row: AdminSubscriptionListItem): string =>
    adminT("admin.plan.deliveredOf", {
      done: row.delivered,
      total: row.deliveries,
    });
  const next = (row: AdminSubscriptionListItem): string =>
    row.nextDate === null || row.status !== "active"
      ? none
      : planDay(row.nextDate);
  const total = (row: AdminSubscriptionListItem): string =>
    formatMoney({ amountMinor: row.totalMinor, currency: row.currency }, "en");
  const where = (row: AdminSubscriptionListItem): string =>
    row.city ?? formatRegionName(row.countryIso, "en");
  const status = (row: AdminSubscriptionListItem): ReactElement => (
    <span className="inline-flex flex-wrap gap-[6px]">
      <PlanStatusChip status={row.status} />
      {row.mode === "test" ? (
        <AdminChip tone="plain">{adminT("admin.plan.test")}</AdminChip>
      ) : null}
    </span>
  );
  const columns = [
    { key: "reference", label: adminT("admin.plan.column.reference") },
    {
      key: "created",
      label: adminT("admin.plan.column.created", {
        zone: zoneCity(session.timeZone),
      }),
    },
    { key: "status", label: adminT("admin.plan.column.status") },
    { key: "destination", label: adminT("admin.plan.column.destination") },
    { key: "product", label: adminT("admin.plan.column.product") },
    { key: "delivered", label: adminT("admin.plan.column.delivered") },
    { key: "next", label: adminT("admin.plan.column.next") },
    { key: "total", label: adminT("admin.plan.column.total") },
  ];
  return (
    <AdminFrame session={session} current="subscriptions">
      <div className="grid gap-[16px] md:gap-[20px]">
        <header>
          <AdminPageTitle>{adminT("admin.plan.title")}</AdminPageTitle>
          <p className="text-ink-3 mt-[6px] text-[14px]">
            {adminT("admin.plan.lead", { days: PLAN_LEAD_DAYS })}
          </p>
        </header>
        <AdminFilterBar label={adminT("admin.plan.filter.label")}>
          <AdminFilterSelect
            id="plan-filter-status"
            name="status"
            label={adminT("admin.plan.filter.status")}
            anyLabel={adminT("admin.plan.filter.any")}
            options={ADMIN_PLAN_STATUSES.map((value) => ({
              value,
              label: adminT("admin.plan.status", { status: value }),
            }))}
            value={filter.status}
          />
          <AdminFilterSelect
            id="plan-filter-destination"
            name="destination"
            label={adminT("admin.plan.filter.destination")}
            anyLabel={adminT("admin.plan.filter.any")}
            options={activeCountries().map((country) => ({
              value: country.iso2,
              label: formatRegionName(country.iso2, "en"),
            }))}
            value={filter.destination}
          />
          <div className="grid gap-[4px]">
            <label
              htmlFor="plan-filter-next"
              className="text-ink-3 text-[13px] font-bold"
            >
              {adminT("admin.plan.filter.nextFrom")}
            </label>
            <input
              id="plan-filter-next"
              name="next"
              type="date"
              defaultValue={filter.nextFrom ?? ""}
              className={adminControlClass(false)}
            />
          </div>
          <AdminFilterSubmit>
            {adminT("admin.plan.filter.apply")}
          </AdminFilterSubmit>
          {filtered ? (
            <AdminFilterClear href={PLANS_BASE}>
              {adminT("admin.plan.filter.clear")}
            </AdminFilterClear>
          ) : null}
        </AdminFilterBar>
        {items.length === 0 ? (
          <AdminEmpty
            title={
              filtered
                ? adminT("admin.plan.filteredEmpty")
                : adminT("admin.plan.empty")
            }
          />
        ) : (
          <>
            <div className="hidden md:block">
              <AdminTable columns={columns}>
                {items.map((row) => (
                  <AdminRow key={row.id}>
                    <AdminCell nowrap>
                      <AdminTableLink href={href(row)}>
                        {row.reference}
                      </AdminTableLink>
                    </AdminCell>
                    <AdminCell nowrap>{created(row)}</AdminCell>
                    <AdminCell>{status(row)}</AdminCell>
                    <AdminCell>
                      <bdi>{where(row)}</bdi>
                    </AdminCell>
                    <AdminCell>{product(row)}</AdminCell>
                    <AdminCell nowrap>{delivered(row)}</AdminCell>
                    <AdminCell nowrap>{next(row)}</AdminCell>
                    <AdminCell nowrap>{total(row)}</AdminCell>
                  </AdminRow>
                ))}
              </AdminTable>
            </div>
            <div className="md:hidden">
              <AdminCardRows>
                {items.map((row) => (
                  <AdminCardRow
                    key={row.id}
                    href={href(row)}
                    line1={
                      <>
                        <b>{row.reference}</b>
                        {status(row)}
                      </>
                    }
                    line2={`${where(row)} · ${product(row)} · ${total(row)}`}
                    line3={`${delivered(row)} · ${next(row)}`}
                  />
                ))}
              </AdminCardRows>
            </div>
          </>
        )}
        <AdminPager
          summary={adminT("admin.plan.page", { page: filter.page })}
          label={adminT("admin.plan.pager")}
          {...(filter.page > 1
            ? {
                previous: {
                  href: pageHref(filter, filter.page - 1),
                  label: adminT("admin.plan.previous"),
                },
              }
            : {})}
          {...(more
            ? {
                next: {
                  href: pageHref(filter, filter.page + 1),
                  label: adminT("admin.plan.next"),
                },
              }
            : {})}
        />
      </div>
    </AdminFrame>
  );
}
