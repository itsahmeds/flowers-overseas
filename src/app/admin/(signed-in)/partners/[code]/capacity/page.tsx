/**
 * @purpose GET /admin/partners/[code]/capacity: one florist's next 60 days, booked against capacity, who set each number, days off and the usual number
 * @spec 024
 *
 * Spec 024 §5.3 last row ("Admin partner detail: capacity tab, the same day list as the florist,
 * editable with `capacity.edit`"; AC-23, AC-29; TASK-498 carry-forward), after
 * `docs/design/wireframes/admin-florist-capacity-desktop.dc.html` and `-mobile`. Whoever opens
 * the florist page (`partner.edit` or `partner.payout`) opens the tab, and no one else; every
 * editor needs `capacity.edit` (admin, ops) and is absent without it, with one banner saying why. The read is the florist screen's (`floristDaysFacts`)
 * in an admin transaction, plus who set each day off and the destination's status: a `demo`
 * country says its numbers are not counted for buyers and stays editable. A florist with no
 * delivery zone has no days to show. Edits post to `saveCapacityDayAction` (bound to the code)
 * and answer in place; no query keys. SSR `no-store` under the admin layout (noindex).
 */
import { forbidden, notFound } from "next/navigation";
import type { ReactElement, ReactNode } from "react";

import { logger } from "@/lib/logger";
import {
  ADMIN_LOCALE,
  adminRequestId,
  adminT,
  can,
  requireAdminPage,
} from "@/modules/admin";
import { addDays, instantAt } from "@/modules/geo";
import { formatDate } from "@/modules/i18n";
import {
  PARTNER_ACTIONS,
  type PartnerHead,
  partnerAdminRunner,
  partnerHead,
} from "@/modules/partners";
import {
  type FloristDaysAdminFacts,
  floristDaysAdminFacts,
} from "@/modules/partners/capacity/read";
import {
  FLORIST_DAYS_WINDOW,
  floristDayRows,
  rowsByMonth,
} from "@/modules/partners/capacity/view";
import { adminDayRowView, usualWeekdays } from "./rows";
import { DayEditForm } from "@/modules/partners/ui/portal/DayEditForm";
import { DayMonths } from "@/modules/partners/ui/portal/DayList";
import { adminButtonClass } from "@/modules/ui/admin/AdminControls";
import { AdminEmpty } from "@/modules/ui/admin/AdminData";
import {
  AdminBanner,
  AdminCard,
  AdminQuiet,
  AdminRecordColumns,
  AdminSection,
} from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../../frame";
import { PartnerTabHead } from "../tabs";
import { saveCapacityDayAction } from "./actions";

export const dynamic = "force-dynamic";

const NOON = 12 * 60;

function monthHeading(month: string, zone: string): string {
  return formatDate(
    instantAt(`${month}-01`, NOON, zone),
    ADMIN_LOCALE,
    "monthYear",
    zone,
  );
}

function dayText(date: string, zone: string): string {
  return formatDate(
    instantAt(date, NOON, zone),
    ADMIN_LOCALE,
    "dayMonthYear",
    zone,
  );
}

const SUMMARY = `${adminButtonClass("ghost")} cursor-pointer list-none justify-self-start [&::-webkit-details-marker]:hidden`;

/** The rail: the usual number (editable with `capacity.edit`) and how the numbers count. */
function Rail({
  read,
  head,
  canEdit,
  action,
}: {
  readonly read: FloristDaysAdminFacts;
  readonly head: PartnerHead;
  readonly canEdit: boolean;
  readonly action: Parameters<typeof DayEditForm>[0]["action"];
}): ReactElement {
  const { facts } = read;
  return (
    <div className="grid gap-[16px]">
      <section aria-labelledby="cp-usual">
        <AdminCard>
          <h2 id="cp-usual" className="text-[20px] leading-[1.2]">
            {adminT("admin.partners.capacity.usual.title")}
          </h2>
          <p className="m-0 text-[16px] font-bold">
            {adminT("admin.partners.capacity.usual.value", {
              count: facts.usual,
            })}
            , {usualWeekdays(facts.rule)}
          </p>
          <AdminQuiet>
            {adminT("admin.partners.capacity.usual.note")}
          </AdminQuiet>
          {canEdit ? (
            <details className="grid gap-[12px]">
              <summary className={SUMMARY}>
                {adminT("admin.calendar.edit")}
              </summary>
              <DayEditForm
                action={action}
                date={null}
                idBase="cp-usual-edit"
                value={facts.usual}
                min={1}
                labels={{
                  label: adminT("admin.partners.capacity.usual.label"),
                  hint: adminT("admin.partners.capacity.usual.hint"),
                  save: adminT("admin.calendar.editor.save"),
                  saving: adminT("admin.calendar.editor.save"),
                  fewer: adminT("admin.partners.capacity.edit.fewer"),
                  more: adminT("admin.partners.capacity.edit.more"),
                  audit: adminT("admin.partners.capacity.usual.audit"),
                }}
              />
            </details>
          ) : null}
        </AdminCard>
      </section>
      <AdminCard title={adminT("admin.partners.capacity.count.title")}>
        <AdminQuiet>{adminT("admin.partners.capacity.count.body")}</AdminQuiet>
        <a
          className="text-link text-[14px] underline"
          href={`/admin/countries/${read.countryIso}/calendar`}
        >
          {adminT("admin.partners.capacity.count.link", {
            country: head.countryName,
          })}
        </a>
      </AdminCard>
    </div>
  );
}

export default async function AdminPartnerCapacityPage({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<ReactElement> {
  const session = await requireAdminPage();
  // Whoever opens the florist page opens the tab (spec 024 §5.3): its own check, TASK-592.
  if (
    !can(session.roles, "partner.edit") &&
    !can(session.roles, "partner.payout")
  ) {
    forbidden();
  }
  const canEdit = can(session.roles, "capacity.edit");
  const { code } = await params;
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const head = await partnerHead(actor, code);
  if (head === undefined) notFound();
  const action = saveCapacityDayAction.bind(null, head.code);

  let read: FloristDaysAdminFacts | null | "error";
  try {
    read = await partnerAdminRunner(
      { ...actor, action: PARTNER_ACTIONS.read },
      (db) => floristDaysAdminFacts(db, head.id, new Date()),
    );
  } catch (error) {
    logger.error(
      {
        code: "capacity_read_failed",
        error: error instanceof Error ? error.name : "unknown",
      },
      "admin.partners.capacity",
    );
    read = "error";
  }

  let body: ReactNode;
  if (read === null) notFound();
  if (read === "error") {
    body = (
      <AdminEmpty title={adminT("admin.partners.capacity.error.title")}>
        <p className="m-0">{adminT("admin.partners.capacity.error.body")}</p>
      </AdminEmpty>
    );
  } else if (!read.facts.hasCoverage) {
    body = (
      <AdminEmpty title={adminT("admin.partners.capacity.empty.title")}>
        <p className="m-0">{adminT("admin.partners.capacity.empty.body")}</p>
        <a
          className={adminButtonClass("ghost")}
          href={`/admin/partners/${encodeURIComponent(head.code)}`}
        >
          {adminT("admin.partners.tab.profile")}
        </a>
      </AdminEmpty>
    );
  } else {
    const { facts } = read;
    const zone = facts.timeZone;
    body = (
      <>
        {read.demo ? (
          <AdminBanner tone="warn">
            {adminT("admin.partners.capacity.demo")}
          </AdminBanner>
        ) : null}
        <AdminRecordColumns
          main={
            <div className="@container">
              <AdminSection
                title={adminT("admin.partners.capacity.range")}
                note={adminT("admin.partners.capacity.window", {
                  from: dayText(facts.today, zone),
                  to: dayText(
                    addDays(facts.today, FLORIST_DAYS_WINDOW - 1),
                    zone,
                  ),
                  city: head.cityLabel,
                })}
              >
                <DayMonths
                  months={rowsByMonth(floristDayRows(facts)).map((month) => ({
                    heading: monthHeading(month.month, zone),
                    rows: month.rows.map((row) =>
                      adminDayRowView(row, {
                        action,
                        zone,
                        usual: facts.usual,
                        canEdit,
                      }),
                    ),
                  }))}
                />
              </AdminSection>
            </div>
          }
          aside={
            <Rail read={read} head={head} canEdit={canEdit} action={action} />
          }
        />
      </>
    );
  }

  return (
    <AdminFrame session={session} current="partners">
      <div className="grid gap-[16px] md:gap-[20px]">
        <PartnerTabHead head={head} roles={session.roles} current="capacity" />
        <p className="text-ink-2 m-0 max-w-[70ch] text-[14px]">
          {adminT("admin.partners.capacity.intro")}
        </p>
        {canEdit ? null : (
          <AdminBanner>
            {adminT("admin.partners.capacity.readOnly")}
          </AdminBanner>
        )}
        {body}
      </div>
    </AdminFrame>
  );
}
