/**
 * A subscription draft on spec 010's four-step checkout (spec 049 §2 "Buying a plan", §5.3, §15
 * A-orchestrator-2026-10-25; AC-6, AC-7; TASK-482).
 *
 * A plan's draft is a draft of `kind = 'subscription'` with one line: the plan product, the size,
 * the **first** date and the signed quote of one delivery on that date. Its money is the line's
 * times the number of deliveries, and `planPriceProjection()` must agree with that to the minor
 * unit, or nothing is sold (`planPriceFor`): the plan page, step 4, the plan row and the charge
 * read one number.
 *
 *  - `planFirstDateStatus` / `planCalendar`: spec 009's checkout window with the plan's two rules
 *    (a standard date, at least `PLAN_FIRST_DATE_MIN_DAYS` ahead in the destination) and a
 *    schedule `planSchedule` accepts, re-read at `now` on every render and action (AC-6).
 *  - `planReview`: every delivery date and the price, for step 4 and for placement.
 *  - `registerPlanCheckout`: the `subscriptions` module's placement and paid page, registered when
 *    it loads (this module may not import it: it imports this one).
 */
import type { CountryIso2 } from "@/config/countries";
import type { LocaleCode } from "@/config/locales";
import { PLAN_FIRST_DATE_MIN_DAYS, type PlanLength } from "@/config/plans";
import {
  PLAN_FIRST_DATE_REASONS,
  type PlanPrice,
  planFirstDate,
  planPriceProjection,
  standardDateSources,
} from "@/modules/catalog";
import {
  addDays,
  checkoutDeliveryWindow,
  isStandardDate,
  planSchedule,
  zonedDate,
} from "@/modules/geo";

import type { LineDateStatus } from "./dates";
import type { BasketLine, DraftConnection } from "./draft";
import type { PlaceContext } from "./place";

/** One chip of a plan's step 1 calendar. */
export interface PlanCalendarDay {
  readonly date: string;
  readonly selectable: boolean;
  readonly reasonKey: string | null;
}

/** Spec 009's checkout window for a plan of `deliveries` at `now` (the file header). */
export async function planCalendar(
  countryIso: CountryIso2,
  deliveries: PlanLength,
  now: Date,
): Promise<PlanCalendarDay[]> {
  const window = checkoutDeliveryWindow({ countryIso, from: now });
  if (window.timeZone === undefined) return [];
  const today = zonedDate(now, window.timeZone);
  const sources = await standardDateSources(countryIso, today);
  const startsAPlan = (date: string): boolean =>
    isStandardDate(countryIso, date, sources) &&
    planSchedule({ countryIso, firstDate: date, deliveries, ...sources }).ok;
  return window.dates.map((day) => {
    const verdict = planFirstDate(
      day,
      addDays(today, PLAN_FIRST_DATE_MIN_DAYS),
      startsAPlan,
    );
    return {
      date: verdict.date,
      selectable: verdict.selectable,
      reasonKey: verdict.reasonKey ?? null,
    };
  });
}

/** A plan's first date at `now`: `gone` carries the reason and the next date that starts one. */
export async function planFirstDateStatus(
  countryIso: CountryIso2,
  firstDate: string | null,
  deliveries: PlanLength,
  now: Date,
): Promise<LineDateStatus> {
  if (firstDate === null) return { status: "none" };
  const calendar = await planCalendar(countryIso, deliveries, now);
  const chip = calendar.find((day) => day.date === firstDate);
  if (chip?.selectable === true) return { status: "ok" };
  return {
    status: "gone",
    next: calendar.find((day) => day.selectable)?.date ?? null,
    reasonKey: chip?.reasonKey ?? PLAN_FIRST_DATE_REASONS.tooSoon,
  };
}

/** What step 4 and placement read for a plan: every date and the one price. */
export interface PlanReview {
  readonly deliveries: PlanLength;
  readonly dates: readonly string[];
  readonly price: PlanPrice;
}

/**
 * The plan's price, refused (`null`) unless its per-delivery price is the line's signed quote: a
 * plan length with a discount would charge another amount than the quote step 4 verifies, so
 * it is not sold through this checkout until the quote carries the discount.
 */
export async function planPriceFor(
  line: Pick<BasketLine, "sku" | "countryIso" | "tierKey" | "quote">,
  deliveries: PlanLength,
  locale: LocaleCode,
): Promise<PlanPrice | null> {
  if (line.quote === null) return null;
  const price = await planPriceProjection(
    line.sku,
    line.countryIso,
    line.tierKey,
    locale,
    deliveries,
  );
  return price.perDeliveryMinor === line.quote.totalMinor &&
    price.currency === line.quote.currency
    ? price
    : null;
}

/** Every date and the price of the plan on `line`, or `null` when it cannot be sold as it is. */
export async function planReview(
  line: BasketLine,
  deliveries: PlanLength,
  locale: LocaleCode,
): Promise<PlanReview | null> {
  if (line.deliveryDate === null) return null;
  const sources = await standardDateSources(line.countryIso, line.deliveryDate);
  const schedule = planSchedule({
    countryIso: line.countryIso,
    firstDate: line.deliveryDate,
    deliveries,
    ...sources,
  });
  const price = await planPriceFor(line, deliveries, locale);
  if (!schedule.ok || price === null) return null;
  return { deliveries, dates: schedule.dates, price };
}

/* -------------------------------------------------------------------------- */
/* The subscriptions module's half, registered when it loads                   */
/* -------------------------------------------------------------------------- */

/** What placing a plan decided (`subscriptionService.create` behind it). */
export type PlanPlaceOutcome =
  | {
      readonly kind: "placed";
      readonly subscriptionId: string;
      /** True when this call found the plan already created for the draft. */
      readonly replay: boolean;
    }
  | { readonly kind: "redirect"; readonly location: string }
  | { readonly kind: "expired" }
  | { readonly kind: "closed" }
  | { readonly kind: "refused" };

export interface PlanCheckout {
  /** Places the cookie's subscription draft at the total step 4 showed (`seen`). */
  place(
    context: PlaceContext,
    seen: { readonly amountMinor: number; readonly currency: string } | null,
  ): Promise<PlanPlaceOutcome>;
  /** Whether the plan is still waiting for its payment. */
  awaitingPayment(
    subscriptionId: string,
    connection?: DraftConnection,
  ): Promise<boolean>;
  /** Where the buyer lands once the plan is paid: its own page. */
  paidPath(
    subscriptionId: string,
    locale: LocaleCode,
    connection?: DraftConnection,
  ): Promise<string>;
}

let planCheckout: PlanCheckout | null = null;

/** The `subscriptions` module registers its half here, once per process. */
export function registerPlanCheckout(registered: PlanCheckout): void {
  planCheckout = registered;
}

/** The registered half, or `null` (a plan is then not placeable: fail closed). */
export function planCheckoutHandler(): PlanCheckout | null {
  return planCheckout;
}
