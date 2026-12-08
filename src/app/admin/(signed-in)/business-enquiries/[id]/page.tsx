/**
 * @purpose GET /admin/business-enquiries/[id]: one enquiry, its status history and status moves
 * @spec 048
 *
 * `business.manage` (admin). Every field, the status history (from the audit log) and one form per
 * legal move (spec 048 §2 "Admin", §5.3; AC-16); `lost` and `spam` ask for a reason. Opening the
 * page writes one `audit_log` row `business_enquiry.viewed`. Names are in `<bdi>`.
 */
import { notFound } from "next/navigation";
import type { ReactElement } from "react";
import { z } from "zod";

import { SearchParamsSchema } from "@/lib/boundary";
import {
  adminRequestId,
  adminT,
  logAdminRead,
  requireAdminPage,
} from "@/modules/admin";
import {
  type AdminBusinessEnquiry,
  type BusinessEnquiryStatus,
  getBusinessEnquiry,
  needsReason,
  nextStatuses,
} from "@/modules/business";
import { formatDate, formatRegionName } from "@/modules/i18n";
import {
  AdminButton,
  AdminRefusal,
  AdminToast,
} from "@/modules/ui/admin/AdminControls";
import { adminControlClass } from "@/modules/ui/admin/AdminData";
import {
  AdminBackLink,
  AdminCard,
  type AdminKeyValue,
  AdminKeyValues,
  AdminRecordColumns,
  AdminRecordHead,
} from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../frame";
import { moveBusinessEnquiryAction } from "../actions";
import { BusinessStatusChip, destinationName } from "../view";

const ResultSchema = z
  .enum(["moved", "illegal", "reason", "notFound", "invalid"])
  .optional()
  .catch(undefined);

function fields(row: AdminBusinessEnquiry, zone: string): AdminKeyValue[] {
  const none = adminT("admin.business.none");
  return [
    {
      key: "contact",
      label: adminT("admin.business.field.contact"),
      value: <bdi>{row.contactName}</bdi>,
    },
    {
      key: "email",
      label: adminT("admin.business.field.email"),
      value: <a href={`mailto:${row.email}`}>{row.email}</a>,
    },
    {
      key: "phone",
      label: adminT("admin.business.field.phone"),
      value:
        row.phone === null ? (
          none
        ) : (
          <a href={`tel:${row.phone}`}>{row.phone}</a>
        ),
    },
    {
      key: "companyCountry",
      label: adminT("admin.business.field.companyCountry"),
      value: formatRegionName(row.companyCountry, "en"),
    },
    {
      key: "destinations",
      label: adminT("admin.business.column.destinations"),
      value: row.destinationCountries.map(destinationName).join(", "),
    },
    {
      key: "volume",
      label: adminT("admin.business.column.volume"),
      value: row.volumeBand,
    },
    {
      key: "needs",
      label: adminT("admin.business.field.needs"),
      value: row.needs.length === 0 ? none : row.needs.join(", "),
    },
    {
      key: "firstDate",
      label: adminT("admin.business.field.firstDate"),
      value:
        row.firstDate === null
          ? none
          : formatDate(
              new Date(`${row.firstDate}T12:00:00Z`),
              "en",
              "calendarDate",
              "UTC",
            ),
    },
    {
      key: "message",
      label: adminT("admin.business.field.message"),
      value:
        row.message === null ? (
          none
        ) : (
          <span className="whitespace-pre-line">{row.message}</span>
        ),
    },
    {
      key: "received",
      label: adminT("admin.business.column.created", { zone }),
      value: formatDate(row.createdAt, "en", "dayMonthTime", zone),
    },
    {
      key: "locale",
      label: adminT("admin.business.field.locale"),
      value: row.localeCode,
    },
    {
      key: "notice",
      label: adminT("admin.business.field.notice"),
      value: row.privacyNoticeVersion,
    },
    ...(row.statusReason === null
      ? []
      : [
          {
            key: "reason",
            label: adminT("admin.business.field.reason"),
            value: row.statusReason,
          },
        ]),
  ];
}

function MoveForm({
  id,
  status,
}: {
  readonly id: string;
  readonly status: BusinessEnquiryStatus;
}): ReactElement {
  const label = adminT("admin.business.status", { status });
  const reasonId = `bz-reason-${status}`;
  return (
    <form action={moveBusinessEnquiryAction} className="grid gap-[8px]">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      {needsReason(status) ? (
        <div className="grid gap-[4px]">
          <label
            htmlFor={reasonId}
            className="text-ink-3 text-[13px] font-bold"
          >
            {adminT("admin.business.move.reason")}
          </label>
          <input
            id={reasonId}
            name="reason"
            required
            maxLength={500}
            className={adminControlClass(false)}
            aria-describedby={`${reasonId}-hint`}
          />
          <p id={`${reasonId}-hint`} className="text-ink-3 text-[13px]">
            {adminT("admin.business.move.reasonHint")}
          </p>
        </div>
      ) : null}
      <div>
        <AdminButton tone={status === "spam" ? "danger" : "ink"}>
          {adminT("admin.business.move.to", { status: label })}
        </AdminButton>
      </div>
    </form>
  );
}

export default async function AdminBusinessEnquiryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("business.manage");
  const { id } = await params;
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const row = await getBusinessEnquiry(actor, id);
  if (row === undefined) notFound();
  await logAdminRead(actor, "business_enquiry", row.id);
  const result = ResultSchema.parse(
    SearchParamsSchema.parse(await searchParams)["result"],
  );
  const zone = session.timeZone;
  return (
    <AdminFrame session={session} current="businessEnquiries">
      <div className="grid gap-[16px] md:gap-[20px]">
        <AdminBackLink href="/admin/business-enquiries">
          {adminT("admin.business.back")}
        </AdminBackLink>
        <AdminRecordHead
          title={<bdi>{row.companyName}</bdi>}
          sub={<BusinessStatusChip status={row.status} />}
        />
        {result === undefined ? null : result === "moved" ? (
          <AdminToast>{adminT("admin.business.result", { result })}</AdminToast>
        ) : (
          <AdminRefusal>
            {adminT("admin.business.result", { result })}
          </AdminRefusal>
        )}
        <AdminRecordColumns
          main={
            <>
              <AdminCard title={adminT("admin.business.details")}>
                <AdminKeyValues items={fields(row, zone)} />
              </AdminCard>
              <AdminCard title={adminT("admin.business.history")}>
                {row.history.length === 0 ? (
                  <p className="text-ink-3 text-[14px]">
                    {adminT("admin.business.historyEmpty")}
                  </p>
                ) : (
                  <ol className="grid gap-[6px] text-[14px]">
                    {row.history.map((move) => (
                      <li key={`${move.at.toISOString()}-${move.status}`}>
                        {formatDate(move.at, "en", "dayMonthTime", zone)}{" "}
                        {adminT("admin.business.historyLine", {
                          status: adminT("admin.business.status", {
                            status: move.status,
                          }),
                          actor: move.actor,
                        })}
                      </li>
                    ))}
                  </ol>
                )}
              </AdminCard>
            </>
          }
          aside={
            <AdminCard title={adminT("admin.business.move.heading")}>
              {nextStatuses(row.status).map((status) => (
                <MoveForm id={row.id} status={status} key={status} />
              ))}
            </AdminCard>
          }
        />
      </div>
    </AdminFrame>
  );
}
