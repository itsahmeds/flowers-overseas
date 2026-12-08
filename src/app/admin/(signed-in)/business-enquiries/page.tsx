/**
 * @purpose GET /admin/business-enquiries: business enquiries, newest first, 50 a page
 * @spec 048
 *
 * `business.manage` (admin). Read only through `listBusinessEnquiries` (spec 048 §2 "Admin",
 * AC-15): received (in the viewer's zone, named), company, gifts a year, where the gifts go and
 * the status, filtered by status and destination. No email and no phone in a row; the company
 * name is in `<bdi>`. Artboards `admin-business-enquiries-desktop.dc.html` (table) and `-mobile`
 * (cards).
 */
import type { ReactElement } from "react";

import { activeCountries } from "@/config/countries";
import { SearchParamsSchema } from "@/lib/boundary";
import {
  adminRequestId,
  adminT,
  requireAdminPage,
  zoneCity,
} from "@/modules/admin";
import {
  type AdminBusinessEnquiryListItem,
  BusinessEnquiryFilterSchema,
  BusinessEnquiryStatusSchema,
  listBusinessEnquiries,
} from "@/modules/business";
import { formatDate, formatRegionName } from "@/modules/i18n";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import {
  AdminCardRow,
  AdminCardRows,
  AdminCell,
  AdminEmpty,
  AdminFilterBar,
  AdminFilterClear,
  AdminFilterSelect,
  AdminFilterSubmit,
  AdminRow,
  AdminTable,
  AdminTableLink,
} from "@/modules/ui/admin/AdminData";
import { AdminPager } from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../frame";
import { BusinessStatusChip, destinationName } from "./view";

const BASE = "/admin/business-enquiries";

function pageHref(
  filter: {
    readonly status?: string | undefined;
    readonly destination?: string | undefined;
  },
  page: number,
): string {
  const query = new URLSearchParams();
  if (filter.status !== undefined) query.set("status", filter.status);
  if (filter.destination !== undefined) {
    query.set("destination", filter.destination);
  }
  if (page > 1) query.set("page", String(page));
  const search = query.toString();
  return search === "" ? BASE : `${BASE}?${search}`;
}

function first(value: string | string[] | undefined): string | undefined {
  const one = Array.isArray(value) ? value[0] : value;
  return one === "" ? undefined : one;
}

export default async function AdminBusinessEnquiriesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("business.manage");
  const query = SearchParamsSchema.parse(await searchParams);
  const filter = BusinessEnquiryFilterSchema.parse({
    status: first(query["status"]),
    destination: first(query["destination"]),
    page: first(query["page"]) ?? 1,
  });
  const { items, more } = await listBusinessEnquiries(
    { userId: session.userId, requestId: await adminRequestId() },
    filter,
  );
  const filtered =
    filter.status !== undefined || filter.destination !== undefined;
  const received = (row: AdminBusinessEnquiryListItem): string =>
    formatDate(row.createdAt, "en", "dayMonthTime", session.timeZone);
  const href = (row: AdminBusinessEnquiryListItem): string =>
    `${BASE}/${row.id}`;
  const where = (row: AdminBusinessEnquiryListItem): string =>
    row.destinationCountries.map(destinationName).join(", ");
  const columns = [
    {
      key: "created",
      label: adminT("admin.business.column.created", {
        zone: zoneCity(session.timeZone),
      }),
    },
    { key: "company", label: adminT("admin.business.column.company") },
    { key: "volume", label: adminT("admin.business.column.volume") },
    {
      key: "destinations",
      label: adminT("admin.business.column.destinations"),
    },
    { key: "status", label: adminT("admin.business.column.status") },
  ];
  return (
    <AdminFrame session={session} current="businessEnquiries">
      <div className="grid gap-[16px] md:gap-[20px]">
        <header>
          <AdminPageTitle>{adminT("admin.business.title")}</AdminPageTitle>
          <p className="text-ink-3 mt-[6px] text-[14px]">
            {adminT("admin.business.lead")}
          </p>
        </header>
        <AdminFilterBar label={adminT("admin.business.filter.label")}>
          <AdminFilterSelect
            id="bz-filter-status"
            name="status"
            label={adminT("admin.business.filter.status")}
            anyLabel={adminT("admin.business.filter.any")}
            options={BusinessEnquiryStatusSchema.options.map((status) => ({
              value: status,
              label: adminT("admin.business.status", { status }),
            }))}
            value={filter.status}
          />
          <AdminFilterSelect
            id="bz-filter-destination"
            name="destination"
            label={adminT("admin.business.filter.destination")}
            anyLabel={adminT("admin.business.filter.any")}
            options={[
              ...activeCountries().map((country) => ({
                value: country.iso2,
                label: formatRegionName(country.iso2, "en"),
              })),
              { value: "other", label: adminT("admin.business.other") },
            ]}
            value={filter.destination}
          />
          <AdminFilterSubmit>
            {adminT("admin.business.filter.apply")}
          </AdminFilterSubmit>
          {filtered ? (
            <AdminFilterClear href={BASE}>
              {adminT("admin.business.filter.clear")}
            </AdminFilterClear>
          ) : null}
        </AdminFilterBar>
        {items.length === 0 ? (
          <AdminEmpty
            title={
              filtered
                ? adminT("admin.business.filteredEmpty")
                : adminT("admin.business.empty")
            }
          />
        ) : (
          <>
            <div className="hidden md:block">
              <AdminTable columns={columns}>
                {items.map((row) => (
                  <AdminRow key={row.id} highlight={row.status === "new"}>
                    <AdminCell nowrap>{received(row)}</AdminCell>
                    <AdminCell>
                      <AdminTableLink href={href(row)}>
                        <bdi>{row.companyName}</bdi>
                      </AdminTableLink>
                    </AdminCell>
                    <AdminCell>{row.volumeBand}</AdminCell>
                    <AdminCell>{where(row)}</AdminCell>
                    <AdminCell>
                      <BusinessStatusChip status={row.status} />
                    </AdminCell>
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
                    highlight={row.status === "new"}
                    line1={
                      <>
                        <bdi className="font-bold">{row.companyName}</bdi>
                        <BusinessStatusChip status={row.status} />
                      </>
                    }
                    line2={where(row)}
                    line3={received(row)}
                  />
                ))}
              </AdminCardRows>
            </div>
          </>
        )}
        <AdminPager
          summary={adminT("admin.business.page", { page: filter.page })}
          label={adminT("admin.business.pager")}
          {...(filter.page > 1
            ? {
                previous: {
                  href: pageHref(filter, filter.page - 1),
                  label: adminT("admin.business.previous"),
                },
              }
            : {})}
          {...(more
            ? {
                next: {
                  href: pageHref(filter, filter.page + 1),
                  label: adminT("admin.business.next"),
                },
              }
            : {})}
        />
      </div>
    </AdminFrame>
  );
}
