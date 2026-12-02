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

import { FLORIST_PATHS } from "@/config/florists";
import {
  type FloristContext,
  isPausedMember,
  toDbContext,
} from "@/lib/auth/florist";
import { withDbContext } from "@/lib/db";
import { instantAt } from "@/modules/geo";
import { formatDate, loadMessages } from "@/modules/i18n";
import { InboxNotice } from "@/modules/partners";
import { floristTranslator } from "@/modules/partners/auth/copy";
import { floristDaysFacts } from "@/modules/partners/capacity/read";
import {
  type FloristDaysFacts,
  floristDayRows,
  rowsByMonth,
} from "@/modules/partners/capacity/view";
import { DayEditForm } from "@/modules/partners/ui/portal/DayEditForm";
import { DayList } from "@/modules/partners/ui/portal/DayList";
import { dayRowView } from "@/modules/partners/ui/portal/day-rows";

import { SignedInFrame } from "../chrome";
import { currentFloristContext } from "../request";
import { saveDayAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const context = await currentFloristContext();
  const t = floristTranslator(context?.locale ?? "en");
  return { title: t("florist.days.title") };
}

const NOON = 12 * 60;

/**
 * The member's first florist's days, read in its own context (row-level security keeps them to
 * its rows); `null` with no membership.
 */
async function firstMembershipDays(
  context: FloristContext,
): Promise<FloristDaysFacts | null> {
  const first = context.memberships[0];
  if (first === undefined) return null;
  return withDbContext(toDbContext(context, randomUUID()), async (db) => {
    return floristDaysFacts(db, first.partnerId, new Date());
  });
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
  const facts = await firstMembershipDays(context);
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
            dayRowView(row, {
              action: saveDayAction,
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
