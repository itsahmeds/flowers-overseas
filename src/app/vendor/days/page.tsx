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
 * A member of two shops (TASK-585, ORD-8): `?shop=` names the shop shown, checked against the
 * memberships (`chosenShop`; the first by default, and an id that is not the member's goes back
 * to the first); the picker lists the shops by name only when there are two or more; the save
 * action is bound to the shop shown, and the paused notice is that shop's.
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
import { type FloristContext, toDbContext } from "@/lib/auth/florist";
import { SearchParamsSchema } from "@/lib/boundary";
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
import { chosenShop, type ShopLink, shopLinks } from "./shop";

export async function generateMetadata(): Promise<Metadata> {
  const context = await currentFloristContext();
  const t = floristTranslator(context?.locale ?? "en");
  return { title: t("florist.days.title") };
}

const NOON = 12 * 60;

/** The shop's days, read in the member's own context (row-level security keeps them to its rows). */
function shopDays(
  context: FloristContext,
  partnerId: string,
): Promise<FloristDaysFacts | null> {
  return withDbContext(toDbContext(context, randomUUID()), async (db) => {
    return floristDaysFacts(db, partnerId, new Date());
  });
}

/** The `catalog` messages in the member's language, for the occasion names a day carries. */
function catalogTranslator(
  locale: FloristContext["locale"],
): (key: string) => string {
  return createTranslator({
    locale,
    messages: loadMessages(locale, ["catalog"]),
  }) as unknown as (key: string) => string;
}

/** The shop picker, drawn only for a member of two or more shops. */
function ShopPicker({
  label,
  links,
}: {
  readonly label: string;
  readonly links: readonly ShopLink[];
}): ReactElement | null {
  if (links.length === 0) return null;
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-[4px]">
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          {...(link.current ? { "aria-current": "true" as const } : {})}
          className={`text-ui inline-flex min-h-[44px] items-center rounded-full px-[12px] no-underline ${link.current ? "bg-paper-3 text-ink font-bold" : "text-ink-2"}`}
        >
          {link.label}
        </a>
      ))}
    </nav>
  );
}

export default async function FloristDaysPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const context = await currentFloristContext();
  if (context === null) redirect(FLORIST_PATHS.signIn);
  setRequestLocale(context.locale);
  const requested = SearchParamsSchema.parse(await searchParams)["shop"];
  const shop = chosenShop(
    context.memberships,
    typeof requested === "string" ? requested : undefined,
  );
  if (shop === null) redirect(FLORIST_PATHS.days);
  const save = saveDayAction.bind(null, shop.partnerId);
  const t = floristTranslator(context.locale);
  const catalog = catalogTranslator(context.locale);
  const facts = await shopDays(context, shop.partnerId);
  const picker = shopLinks(context.memberships, shop);
  const paused = shop.partnerStatus === "paused";
  const notice =
    picker.length === 0 && !paused ? undefined : (
      <>
        <ShopPicker label={t("florist.days.shops")} links={picker} />
        {paused ? (
          <InboxNotice tone="note">
            {t("floristInbox.paused.notice")}
          </InboxNotice>
        ) : null}
      </>
    );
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
              action={save}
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
              action: save,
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
