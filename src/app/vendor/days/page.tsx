/**
 * @purpose GET {base}/days: the florist's next 60 days, booked and capacity, busy days, per-date numbers and days off (signed in)
 * @spec 024
 *
 * Spec 024 §2 "Florist area", §5.3 (AC-29, AC-30; TASK-498; artboards `florist-days-desktop` and
 * `-mobile`). The member's context as every florist page reads it (no session, or no membership
 * the policy admits, goes to sign-in); the facts are read in the member's own partner context,
 * so row-level security keeps them to its own rows; the rows are `floristDayRows`; the edits are
 * `saveDayAction`. Dates are the destination's calendar days, formatted on its clock at noon, so
 * no DST change moves one. No buyer price, no surcharge, no other florist is read or shown.
 *
 * Rendered per request (the florist layout is `force-dynamic`); `X-Robots-Tag: noindex` and
 * `Cache-Control: private, no-store` come from `floristHeaderRules()` for everything under the
 * base.
 */
import { randomUUID } from "node:crypto";

import type { Metadata } from "next";
import { createTranslator } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import type { ReactElement } from "react";

import { OCCASIONS } from "@/config/catalogue/occasions.data";
import { FLORIST_PATHS } from "@/config/florists";
import { isPausedMember, toDbContext } from "@/lib/auth/florist";
import { withDbContext } from "@/lib/db";
import { instantAt } from "@/modules/geo";
import { formatDate, formatDateParts, loadMessages } from "@/modules/i18n";
import { InboxNotice } from "@/modules/partners";
import {
  type FloristTranslator,
  floristTranslator,
} from "@/modules/partners/auth/copy";
import { floristDaysFacts } from "@/modules/partners/capacity/read";
import {
  type FloristDayRow,
  floristDayRows,
  rowsByMonth,
} from "@/modules/partners/capacity/view";
import { DayEditForm } from "@/modules/partners/ui/portal/DayEditForm";
import { DayList, type DayRowView } from "@/modules/partners/ui/portal/DayList";

import { SignedInFrame } from "../chrome";
import { currentFloristContext } from "../request";
import { saveDayAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const context = await currentFloristContext();
  const t = floristTranslator(context?.locale ?? "en");
  return { title: t("florist.days.title") };
}

const NOON = 12 * 60;

/** The occasion's name, or none for a key the catalogue does not know. */
function occasionName(
  key: string | null,
  catalog: (key: string) => string,
): string | undefined {
  const occasion = OCCASIONS.find((candidate) => candidate.key === key);
  return occasion === undefined ? undefined : catalog(occasion.labelKey);
}

function rowView(
  row: FloristDayRow,
  input: {
    readonly t: FloristTranslator;
    readonly catalog: (key: string) => string;
    readonly locale: "en" | "pl" | "de";
    readonly zone: string;
    readonly usual: number;
  },
): DayRowView {
  const { t, locale, zone } = input;
  const instant = instantAt(row.date, NOON, zone);
  const parts = formatDateParts(instant, locale, zone, "deliveryDate");
  const label = formatDate(instant, locale, "deliveryDate", zone);
  const occasion = occasionName(row.occasionKey, input.catalog);
  const status = {
    open: t("florist.days.booked", {
      booked: row.booked,
      capacity: row.capacity,
    }),
    dayOff: t("florist.days.dayOff"),
    notSet: t("florist.days.busy", { occasion: occasion ?? "" }),
    noDelivery: t("florist.days.noDelivery"),
    holiday: t("florist.days.holiday"),
  }[row.state];
  const idBase = `day-${row.date}`;
  return {
    date: row.date,
    weekday: parts.weekday,
    day: parts.day,
    status,
    tone:
      row.state === "dayOff"
        ? "off"
        : row.state === "noDelivery" || row.state === "holiday"
          ? "na"
          : "plain",
    ...(occasion === undefined || row.state === "notSet"
      ? {}
      : { busy: t("florist.days.busy", { occasion }) }),
    ...(row.setBy === null
      ? {}
      : {
          badge:
            row.setBy === "florist"
              ? t("florist.days.setByYou")
              : t("florist.days.setByUs"),
        }),
    ...(row.state === "notSet" ? { note: t("florist.days.notSet") } : {}),
    ...(row.editable
      ? {
          edit: {
            summary:
              row.state === "notSet"
                ? t("florist.days.setNumber")
                : t("florist.days.change"),
            summaryLabel:
              row.state === "notSet"
                ? t("florist.days.setNumberLabel", { date: label })
                : t("florist.days.changeLabel", { date: label }),
            form: (
              <DayEditForm
                action={saveDayAction}
                date={row.date}
                idBase={idBase}
                value={Math.max(row.capacity, row.booked)}
                min={row.booked}
                dayOff={row.state === "dayOff"}
                labels={{
                  label: t("florist.days.edit.label"),
                  have: t("florist.days.edit.have", {
                    committed: row.booked,
                  }),
                  hint: t("florist.days.edit.hint", { min: row.booked }),
                  save: t("florist.days.edit.save"),
                  saving: t("florist.days.edit.saving"),
                  useUsual: t("florist.days.edit.useUsual", {
                    usual: input.usual,
                  }),
                  dayOff: t("florist.days.edit.dayOff"),
                  reopen: t("florist.days.edit.reopen"),
                  fewer: t("florist.days.edit.fewer"),
                  more: t("florist.days.edit.more"),
                }}
              />
            ),
          },
        }
      : {}),
  };
}

export default async function FloristDaysPage(): Promise<ReactElement> {
  const context = await currentFloristContext();
  if (context === null) redirect(FLORIST_PATHS.signIn);
  setRequestLocale(context.locale);
  const t = floristTranslator(context.locale);
  const catalog = createTranslator({
    locale: context.locale,
    messages: loadMessages(context.locale, ["catalog"]),
  }) as unknown as (key: string) => string;
  const partnerId = context.memberships[0]?.partnerId;
  const facts =
    partnerId === undefined
      ? null
      : await withDbContext(toDbContext(context, randomUUID()), (db) =>
          floristDaysFacts(db, partnerId, new Date()),
        );
  const notice = isPausedMember(context) ? (
    <InboxNotice tone="note">{t("floristInbox.paused.notice")}</InboxNotice>
  ) : undefined;
  const common = {
    title: t("florist.days.title"),
    intro: t("florist.days.intro"),
    notice,
    range: t("florist.days.range"),
  };
  const body =
    facts === null || !facts.hasCoverage ? (
      <DayList {...common} months={[]} empty={t("florist.days.empty")} />
    ) : (
      <DayList
        {...common}
        usual={{
          title: t("florist.days.usual.title"),
          value: t("florist.days.usual.value", { count: facts.usual }),
          note: t("florist.days.usual.note"),
          change: t("florist.days.usual.change"),
          changeLabel: t("florist.days.usual.changeLabel"),
          form: (
            <DayEditForm
              action={saveDayAction}
              date={null}
              idBase="days-usual"
              value={facts.usual}
              min={1}
              labels={{
                label: t("florist.days.usual.label"),
                hint: t("florist.days.usual.hint"),
                save: t("florist.days.edit.save"),
                saving: t("florist.days.edit.saving"),
                fewer: t("florist.days.edit.fewer"),
                more: t("florist.days.edit.more"),
              }}
            />
          ),
        }}
        months={rowsByMonth(floristDayRows(facts)).map((month) => ({
          heading: formatDate(
            instantAt(`${month.month}-01`, NOON, facts.timeZone),
            context.locale,
            "monthYear",
            facts.timeZone,
          ),
          rows: month.rows.map((row) =>
            rowView(row, {
              t,
              catalog,
              locale: context.locale,
              zone: facts.timeZone,
              usual: facts.usual,
            }),
          ),
        }))}
      />
    );
  return (
    <SignedInFrame
      t={t}
      context={context}
      back={FLORIST_PATHS.days}
      section="days"
    >
      <main className="@container grid content-start gap-[24px] px-[20px] pt-[20px] pb-[28px] md:px-[56px] md:pt-[36px] md:pb-[64px]">
        {body}
      </main>
    </SignedInFrame>
  );
}
