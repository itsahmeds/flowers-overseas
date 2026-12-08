/**
 * What `/{locale}/checkout` shows for a request (spec 010 §2 "The checkout", §5.3, AC-7, AC-8,
 * AC-13, AC-19 render half, AC-30; §14 A-founder-2026-10-22 items 5 and 6, AC-58, AC-59 and AC-60
 * render halves; §14 A-founder-2026-10-25a item 1, the four steps, AC-105; TASK-204, TASK-418).
 *
 * `checkoutScreen()` reads the basket by its cookie, re-derives every line at `now`
 * (`assessBasket`) and decides the one screen to draw: the "not started or expired" state, the
 * `closed` state, the confirmation (a placed basket answers it), an empty basket, or one step of
 * one line. `?step=` and `&line=` only **select** a screen already reachable; anything later, or
 * malformed, draws the first incomplete screen instead (AC-7, AC-34, AC-58). The model is plain
 * data: amounts as integer `Money`, dates as ISO strings, message keys, never a formatted string,
 * so the page formats every value with `formatMoney`/`formatDate` in its own locale (AC-32).
 *
 * Read-only: nothing here writes (a `GET` of the page never changes the basket, except that
 * `loadDraft` deletes a draft it finds expired).
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { CHECKOUT_STEPS, type CheckoutStep } from "@/config/checkout";
import { type CountryIso2, isCountryIso2 } from "@/config/countries";
import type { CurrencyCode } from "@/config/currencies";
import { SkuSchema } from "@/config/catalogue/schemas";
import { type LocaleCode } from "@/config/locales";
import {
  type IntegerMoney,
  IntegerMoneySchema,
  type Tier,
  type VatSplit,
  addonPriceProjection,
  getProduct,
  listAddons,
  listTiers,
  productAlternatePaths,
} from "@/modules/catalog";
import { checkoutDeliveryWindow } from "@/modules/geo";
import type { ReferralQuote } from "@/modules/referrals";

import { type AddressFormModel, addressFormModel } from "./address";
import { checkoutFacts, stepOneDate } from "./dates";
import {
  type AssessOptions,
  type AssessedLine,
  type BasketAssessment,
  assessBasket,
  assessLine,
  summariseBasket,
} from "./basket";
import {
  type BasketLine,
  type Draft,
  type DraftBuyer,
  type DraftConnection,
  type DraftMode,
  loadDraft,
  withDraftConnection,
} from "./draft";
import {
  type AppliedDiscount,
  type DiscountFlagReader,
  type DiscountRefusal,
  type DraftDiscount,
  discountCodesOn,
  discountFlagOf,
  discountLockMinutes,
  draftDiscountOf,
} from "./discount";
import { type CheckoutFlagReader, currentCheckoutMode } from "./mode";
import {
  type DraftReductions,
  type ReferralsFlagReader,
  draftReductionsOf,
  referralsFlagOf,
  rememberReferralCookie,
} from "./reductions";
import {
  type ExpressFlagReader,
  type ExpressMethods,
  expressMethods,
} from "./express";
import { type ReminderGate, basketReminderOffered } from "./reminders/offer";
import {
  type DraftTotals,
  type QuoteCheck,
  deriveLineQuote,
  linePriceChange,
  lineTotals,
  selectionOf,
} from "./pricing";
import {
  type PlanReview,
  planCalendar,
  planCheckoutHandler,
  planReview,
} from "./plan";
import { firstIncompleteScreen } from "./steps";
import {
  type AccountScreen,
  type CheckoutAccess,
  accountScreen,
} from "./account";

/** One line as every screen lists it (the summary panel, the review, the basket notice). */
export interface ScreenLine {
  readonly position: number;
  readonly sku: string;
  readonly productName: string;
  readonly tier: Pick<Tier, "labelKey" | "stems"> | null;
  readonly countryIso: CountryIso2;
  readonly deliveryDate: string | null;
  readonly addonKeys: readonly string[];
  /** The amount charged for it now, or `null` when it is unavailable. */
  readonly amount: IntegerMoney | null;
  readonly availability: AssessedLine["availability"];
  readonly totals: DraftTotals | null;
  readonly recipient: BasketLine["recipient"];
  readonly card: BasketLine["card"];
  readonly stepsCompleted: BasketLine["stepsCompleted"];
}

/** One chip of the step 1 calendar (AC-19 render half). */
export interface CalendarDay {
  readonly date: string;
  readonly selectable: boolean;
  /** The line's price on that day minus its price with no date, when positive. */
  readonly surcharge: IntegerMoney | null;
  readonly reasonKey: string | null;
  readonly occasionKeys: readonly string[];
  /** A peak day's earlier order-by (spec 024 §5.3), in the destination's zone and its city. */
  readonly orderBy?: {
    readonly date: string;
    readonly localTime: string;
    readonly city: string;
  };
}

/**
 * An add-on step 2 offers for the line's destination (AC-11): only priced ones, and never the
 * printed card, which every bouquet already carries (the card field above it, "Printed on our card
 * · included"). The line under the name is the allergen sentence for food, else the description.
 */
export interface OfferedAddon {
  readonly key: string;
  readonly nameKey: string;
  readonly descriptionKey: string;
  readonly allergenNoteRequired: boolean;
  readonly price: IntegerMoney;
}

export interface StepScreen {
  readonly kind: "step";
  readonly step: CheckoutStep;
  /** The line this screen is for (its position). Steps 3 and 4 are for the whole basket (`1`). */
  readonly line: number;
  readonly mode: DraftMode;
  readonly locale: LocaleCode;
  readonly lines: readonly ScreenLine[];
  readonly total: IntegerMoney | null;
  /** The basket's price-changed notice: what the buyer last saw, and the total now. */
  readonly notice: BasketAssessment["notice"];
  readonly buyer: DraftBuyer | null;
  /** The furthest screen reachable; the progress links only to steps before it. */
  readonly reachable: { readonly step: CheckoutStep; readonly line: number };
  readonly reviewReachable: boolean;
  /** Step 1: the line's address form and its calendar. */
  readonly address: AddressFormModel | null;
  readonly calendar: readonly CalendarDay[];
  /** Step 2: the add-ons on offer for the line. The buyer's fields are step 3's alone. */
  readonly addons: readonly OfferedAddon[];
  /** Where "Back to {product}" goes for the current line, when a product page exists. */
  readonly productPath: string | null;
  /**
   * Spec 047 (TASK-447): the code applied to the basket. When set, `total` is the discounted
   * total (what is charged) and `discount.subtotal` the sum of the lines.
   */
  readonly discount: AppliedDiscount | null;
  /** The applied code stopped applying since it was applied (ended, used up): why. */
  readonly discountLost: {
    readonly code: string | null;
    readonly refusal: DiscountRefusal;
  } | null;
  /**
   * The code control: `null` when `checkout.discount_codes` is off for the basket, or on a step
   * without it; else whether the field is locked and for how many minutes. Step 4 always has it;
   * step 3 has it directly above the express panel whenever the panel's server-visible conditions
   * hold (`express` not `null`; spec 047 §13 Q15 Option B, TASK-448).
   */
  readonly discountControl: { readonly lockedMinutes: number | null } | null;
  /**
   * Spec 050 (TASK-485): the friend's offer and store credit on the basket, with the VAT of what
   * is paid after them; `null` when neither is in play. When set, `total` already carries them.
   */
  readonly reductions: {
    readonly quote: ReferralQuote;
    readonly vat: readonly VatSplit[];
  } | null;
  /**
   * Spec 034 (AC-7): step 3's basket-reminder box, `null` or absent when not offered (flag off, a
   * key unreviewed in the locale, env missing). `checked` is the draft's own consent; a refused
   * post's echo decides instead on its re-render.
   */
  readonly basketReminder?: { readonly checked: boolean } | null;
  /**
   * Spec 049 (TASK-482): a monthly-flowers draft's every date and price (step 4 lists them, the
   * panel shows "{n} x {amount}"); `null` or absent for an order basket, or a plan whose first
   * date or price no longer holds (step 1 then reopens).
   */
  readonly plan?: PlanReview | null;
  /**
   * Spec 013 §14 A-founder-2026-10-25a X.2 (TASK-422): step 3's express panel, the wallet
   * methods whose flags are on, when every condition the server can see holds (`test` or
   * `live`, the locale and every destination's `checkout.express_checkout` row, a method flag,
   * every line available and no price notice pending); `null` or absent otherwise.
   */
  readonly express?: ExpressMethods | null;
  /**
   * Spec 010 §14 A-founder-2026-10-22b, A-founder-2026-10-25a item 3 (TASK-419, TASK-420): the
   * account elements of this screen; `null` or absent in `demo`, with `account` off, and on
   * every screen that draws none.
   */
  readonly account?: AccountScreen | null;
  /**
   * Step 1 (spec 010 AC-16, spec 024 AC-8; TASK-553): the basket's money on each date fee the
   * calendar offers, so the summary shows the total of the date selected before step 1 is saved;
   * `null` or absent on every other screen.
   */
  readonly dateTotals?: DateTotals | null;
}

/** The basket's money with the line's date set to one date of a fee class (TASK-553). */
export interface DateVariant {
  /** The class: the fee its dates' chips show, in minor units; `"0"` for no fee. */
  readonly key: string;
  readonly lines: readonly ScreenLine[];
  readonly total: IntegerMoney | null;
  readonly discount: AppliedDiscount | null;
  readonly reductions: StepScreen["reductions"];
}

/** Step 1's money by date: each selectable date's class, and each class's money. */
export interface DateTotals {
  readonly byDate: Readonly<Record<string, string>>;
  readonly variants: readonly DateVariant[];
}

export type CheckoutScreen =
  | { readonly kind: "expired" }
  | { readonly kind: "placed" }
  /**
   * Spec 013 §5.2 (TASK-262): a `test` or `live` basket placed but not paid (a decline, a
   * refresh, a failed 3DS): step 3 again, rebuilt from the purchase's orders.
   */
  | { readonly kind: "unpaid"; readonly mode: "test" | "live" }
  /**
   * Spec 021 §5.2 "Attempt cap" (AC-4; TASK-493): the 5th declined attempt closed the purchase
   * unpaid (`payment_failed` by `system:risk`): step 4 says nothing was charged, with "Start
   * again" (the first bouquet's product page, orchestrator ruling 2026-11-08) and the contact
   * line, and no retry.
   */
  | {
      readonly kind: "ended";
      readonly mode: "test" | "live";
      readonly productPath: string | null;
    }
  | { readonly kind: "empty" }
  /** Spec 049 (TASK-482): the draft's plan is paid; its own page is at `location`. */
  | { readonly kind: "plan_paid"; readonly location: string }
  | {
      readonly kind: "closed";
      readonly countryIso: CountryIso2 | null;
      readonly productPath: string | null;
    }
  | StepScreen;

export interface ScreenRequest {
  readonly locale: LocaleCode;
  readonly token: string | null;
  /** `?step=` and `?line=` as they arrived; never trusted. */
  readonly step?: string | undefined;
  readonly line?: string | undefined;
  readonly now?: () => Date;
  readonly connection?: DraftConnection;
  readonly flags?: CheckoutFlagReader;
  readonly discountFlag?: DiscountFlagReader;
  /** Spec 034: the box's flag and review gate (injected by the suites). */
  readonly reminderGate?: ReminderGate;
  /** Tests: the express flags (TASK-422); production reads the flag table. */
  readonly expressFlags?: ExpressFlagReader;
  /** Spec 050 (TASK-485): the signed-in buyer's customer id, for store credit. */
  readonly sessionCustomerId?: string | null;
  /** Spec 050: the `fo_ref` cookie's value, read by the no-store checkout page only. */
  readonly referralCookie?: string | null;
  readonly referralsFlag?: ReferralsFlagReader;
  /** Spec 010 §14 A-founder-2026-10-22b (TASK-419): the buyer account, read by the route group. */
  readonly access?: CheckoutAccess;
}

const LINE_PARAM = /^[1-9][0-9]?$/u;

function order(screen: { step: CheckoutStep; line: number }): number {
  return CHECKOUT_STEPS.indexOf(screen.step) * 100 + screen.line;
}

/**
 * The furthest screen a buyer may stand on: the first incomplete one, except that step 4 is not
 * reachable while a line is unavailable or unpriced, so step 3 "Your details" is then the
 * furthest (§14 A-founder-2026-10-25a item 1).
 */
function furthestScreen(
  draft: Pick<Draft, "lines" | "buyerSaved">,
  reviewReachable: boolean,
): { readonly step: CheckoutStep; readonly line: number } {
  const first = firstIncompleteScreen(draft);
  return first.step === "review" && !reviewReachable
    ? { step: "details", line: 1 }
    : first;
}

/**
 * The screen the URL asks for, if it is reachable; else the first incomplete one (AC-7, AC-105):
 * `?step=review` with a line's step 1 incomplete draws that step 1, and `?step=details` with a
 * line's step 2 incomplete draws that step 2.
 */
export function selectScreen(
  draft: Pick<Draft, "lines" | "buyerSaved">,
  reviewReachable: boolean,
  step: string | undefined,
  line: string | undefined,
): { readonly step: CheckoutStep; readonly line: number } {
  const furthest = furthestScreen(draft, reviewReachable);
  const wanted = (CHECKOUT_STEPS as readonly string[]).includes(step ?? "")
    ? (step as CheckoutStep)
    : step === undefined
      ? null
      : "invalid";
  if (wanted === "invalid") return furthest;
  const wantedLine =
    line === undefined ? 1 : LINE_PARAM.test(line) ? Number(line) : Number.NaN;
  if (
    Number.isNaN(wantedLine) ||
    !draft.lines.some((candidate) => candidate.position === wantedLine)
  ) {
    return furthest;
  }
  if (wanted === null) {
    // `/checkout` with no step: the first incomplete screen, so a returning buyer resumes.
    return furthest;
  }
  // Steps 3 and 4 are once per order: they have no line of their own.
  const perOrder = wanted === "details" || wanted === "review";
  const target = { step: wanted, line: perOrder ? 1 : wantedLine };
  return order(target) <= order(furthest) ? target : furthest;
}

async function productPathOf(
  locale: LocaleCode,
  sku: string,
  countryIso: CountryIso2,
): Promise<string | null> {
  const paths = await productAlternatePaths({ sku, countryIso }).catch(
    () => ({}) as Readonly<Record<string, string>>,
  );
  return paths[locale] ?? null;
}

/** The closed state: what the checkout draws for a destination that takes no orders (AC-3). */
export type ClosedScreen = Extract<CheckoutScreen, { kind: "closed" }>;

/**
 * Where the start route sends a buyer whose destination is `closed` and who holds no open basket
 * (spec 010 AC-3; TASK-531, QA-05): the checkout's closed state, named by the country and the
 * product the buyer pressed. Nothing personal is in it (§8), and nothing is stored.
 */
export function closedEntryPath(
  locale: LocaleCode,
  countryIso: CountryIso2,
  sku: string,
): string {
  return `/${locale}/checkout?${new URLSearchParams({ closed: countryIso, product: sku }).toString()}`;
}

/**
 * The closed state for `closedEntryPath`'s query, or `null` when the query names no known country
 * or the country's mode is not `closed` now: the mode is read again, so a stale or crafted URL
 * never tells a buyer an open destination is closed. An unknown product only loses the link back
 * to it.
 */
export async function closedEntryScreen(request: {
  readonly locale: LocaleCode;
  readonly closed: string | undefined;
  readonly product: string | undefined;
  readonly flags?: CheckoutFlagReader;
}): Promise<ClosedScreen | null> {
  const countryIso = request.closed;
  if (countryIso === undefined || !isCountryIso2(countryIso)) return null;
  const mode = await currentCheckoutMode({
    countryIso,
    locale: request.locale,
    ...(request.flags === undefined ? {} : { flags: request.flags }),
  });
  if (mode !== "closed") return null;
  const sku = SkuSchema.safeParse(request.product);
  return {
    kind: "closed",
    countryIso,
    productPath: sku.success
      ? await productPathOf(request.locale, sku.data, countryIso)
      : null,
  };
}

/** The step 1 calendar for a line, with each day's surcharge in the basket's currency. */
async function calendarFor(
  line: BasketLine,
  mode: DraftMode,
  currency: CurrencyCode | null,
  locale: LocaleCode,
  now: Date,
): Promise<CalendarDay[]> {
  // Spec 024 §5.3: the product page's chip states, computed fresh (`no-store`).
  const facts = await checkoutFacts(line.countryIso, mode, now);
  const window = checkoutDeliveryWindow({
    countryIso: line.countryIso,
    from: now,
    calendarDays: facts.calendarDays,
    capacity: facts.capacity,
  });
  let base: number | null = null;
  const selection = { ...selectionOf(line), addonKeys: [] as string[] };
  if (currency !== null) {
    base = await deriveLineQuote(
      { ...selection, deliveryDate: null },
      currency,
      locale,
      now,
    )
      .then((quote) => quote.totalMinor)
      .catch(() => null);
  }
  const days: CalendarDay[] = [];
  for (const day of window.dates) {
    let surcharge: IntegerMoney | null = null;
    // TASK-553: every selectable date is priced, because the window here is drawn without
    // spec 005's surcharge dates (`day.surcharge` is never set): the chip's fee is the dated
    // quote's delta, the same quote saving step 1 signs.
    if (day.selectable && base !== null && currency !== null) {
      const priced = await deriveLineQuote(
        { ...selection, deliveryDate: day.date },
        currency,
        locale,
        now,
      ).catch(() => null);
      if (priced !== null && priced.totalMinor > base) {
        surcharge = IntegerMoneySchema.parse({
          amountMinor: priced.totalMinor - base,
          currency: priced.currency,
        });
      }
    }
    days.push({
      date: day.date,
      selectable: day.selectable,
      surcharge,
      reasonKey: day.reasonKey ?? null,
      occasionKeys: day.occasionKeys,
      ...(day.orderBy === undefined
        ? {}
        : {
            orderBy: {
              ...day.orderBy,
              // The zone database's exemplar city (`Europe/Warsaw` → `Warsaw`), as the product
              // page's `zoneCity()` reads it.
              city:
                (window.timeZone ?? "")
                  .split("/")
                  .at(-1)
                  ?.replaceAll("_", " ") ?? "",
            },
          }),
    });
  }
  return days;
}

async function offeredAddons(
  line: BasketLine,
  currency: CurrencyCode | null,
  locale: LocaleCode,
  now: Date,
): Promise<OfferedAddon[]> {
  const offered: OfferedAddon[] = [];
  for (const addon of await listAddons(line.countryIso)) {
    // The printed card is included with every bouquet; it is never an add-on to choose.
    if (addon.kind === "stationery") continue;
    let price: IntegerMoney | null = null;
    if (currency !== null) {
      // The add-on's own price in the basket's currency: the quote with it minus without it.
      const withIt = await deriveLineQuote(
        { ...selectionOf(line), addonKeys: [addon.key] },
        currency,
        locale,
        now,
      ).catch(() => null);
      const without = await deriveLineQuote(
        { ...selectionOf(line), addonKeys: [] },
        currency,
        locale,
        now,
      ).catch(() => null);
      if (withIt !== null && without !== null) {
        price = IntegerMoneySchema.parse({
          amountMinor: withIt.totalMinor - without.totalMinor,
          currency: withIt.currency,
        });
      }
    } else {
      const projection = await addonPriceProjection(
        addon.key,
        line.countryIso,
        locale,
        {
          now,
        },
      ).catch(() => null);
      price = projection?.displayPrice ?? null;
    }
    if (price !== null) {
      offered.push({
        key: addon.key,
        nameKey: addon.nameKey,
        descriptionKey: addon.descriptionKey,
        allergenNoteRequired: addon.allergenNoteRequired,
        price,
      });
    }
  }
  return offered;
}

const StatusRow = z.object({ status: z.string() });

/** Every order of the purchase is still `placed`: placed, not paid (spec 013 §5.2). */
async function purchaseUnpaid(
  purchaseId: string,
  connection: DraftConnection | undefined,
): Promise<boolean> {
  const rows = await withDraftConnection(connection, (executor) =>
    executor.execute(
      sql`SELECT status FROM "order" WHERE purchase_id = ${purchaseId}`,
    ),
  );
  const statuses = rows.map((row) => StatusRow.parse(row).status);
  return statuses.length > 0 && statuses.every((status) => status === "placed");
}

/** The risk module's actor (spec 021 §5.2), which closes a purchase at its 5th decline. */
const RISK_CLOSE_ACTOR = "system:risk";

/** Every order of the purchase ended `payment_failed` by the attempt cap (spec 021 AC-4). */
async function purchaseAttemptsEnded(
  purchaseId: string,
  connection: DraftConnection | undefined,
): Promise<boolean> {
  const [row] = await withDraftConnection(connection, (executor) =>
    executor.execute(sql`
      SELECT count(*)::int AS orders,
             count(*) FILTER (
               WHERE o.status = 'payment_failed'
                 AND EXISTS (SELECT 1 FROM order_event e
                              WHERE e.order_id = o.id AND e.to_status = 'payment_failed'
                                AND e.actor = ${RISK_CLOSE_ACTOR}))::int AS ended
        FROM "order" o WHERE o.purchase_id = ${purchaseId}`),
  );
  const parsed = z
    .object({ orders: z.number().int(), ended: z.number().int() })
    .parse(row);
  return parsed.orders > 0 && parsed.ended === parsed.orders;
}

/** One line as every screen lists it, its amounts from its quote (the file header). */
async function screenLineOf(
  entry: AssessedLine,
  locale: LocaleCode,
  now: Date,
): Promise<ScreenLine> {
  const line = entry.line;
  const product = await getProduct(line.sku).catch(() => null);
  const tiers = await listTiers(line.sku).catch(() => [] as readonly Tier[]);
  const tier = tiers.find((candidate) => candidate.tierKey === line.tierKey);
  return {
    position: line.position,
    sku: line.sku,
    productName: product?.name ?? line.sku,
    tier:
      tier === undefined
        ? null
        : { labelKey: tier.labelKey, stems: tier.stems },
    countryIso: line.countryIso,
    deliveryDate: line.deliveryDate,
    addonKeys: line.addonKeys,
    amount: entry.availability.status === "unavailable" ? null : entry.amount,
    availability: entry.availability,
    totals:
      entry.availability.status === "unavailable"
        ? null
        : await lineTotals(
            entry.check === null ? line : { ...line, quote: entry.check.quote },
            locale,
            now,
          ),
    recipient: line.recipient,
    card: line.card,
    stepsCompleted: line.stepsCompleted,
  };
}

/** A basket's money as a screen draws it: its lines, then the code and reductions on them. */
interface BasketMoney {
  readonly assessed: BasketAssessment;
  readonly lines: readonly ScreenLine[];
  readonly applied: DraftDiscount | null;
  readonly reduced: DraftReductions | null;
}

/** The code that applies (a friend's larger offer drops it). */
function discountOf(money: BasketMoney): AppliedDiscount | null {
  if (money.reduced !== null) return money.reduced.discount;
  return money.applied?.kind === "applied" ? money.applied.discount : null;
}

/** What is charged: after the reductions, else after the code, else the lines' sum. */
function totalOf(money: BasketMoney): IntegerMoney | null {
  return (
    money.reduced?.total ?? discountOf(money)?.total ?? money.assessed.total
  );
}

function reductionsOf(money: BasketMoney): StepScreen["reductions"] {
  const reduced = money.reduced;
  return reduced === null ? null : { quote: reduced.quote, vat: reduced.vat };
}

/**
 * Each selectable date of step 1's calendar, keyed by the fee its chip shows (TASK-553): dates
 * with one fee price the basket alike, so one variant per key serves them all.
 */
export function dateFeeKeys(
  calendar: readonly CalendarDay[],
): Record<string, string> {
  return Object.fromEntries(
    calendar
      .filter((day) => day.selectable)
      .map((day) => [day.date, String(day.surcharge?.amountMinor ?? 0)]),
  );
}

/**
 * The line on `date` exactly as saving step 1 would store it (`pricedPatch` in `steps.ts`): the
 * quote signed for the dated selection, and the amount last seen moved with it unless a price
 * notice is open. `null` when the date cannot be priced.
 */
async function lineOnDate(
  line: BasketLine,
  check: QuoteCheck | null,
  date: string,
  currency: CurrencyCode,
  locale: LocaleCode,
  now: Date,
): Promise<BasketLine | null> {
  const quote = await deriveLineQuote(
    { ...selectionOf(line), deliveryDate: date },
    currency,
    locale,
    now,
  ).catch(() => null);
  if (quote === null) return null;
  const noticeOpen =
    check?.verdict === "changed" ||
    linePriceChange({ quote: line.quote, lastSeen: line.lastSeen }) !== null;
  return {
    ...line,
    deliveryDate: date,
    quote,
    lastSeen: noticeOpen
      ? line.lastSeen
      : { amountMinor: quote.totalMinor, currency: quote.currency },
  };
}

/**
 * Step 1's money for every fee its calendar offers (spec 010 AC-16, spec 024 AC-8; TASK-553):
 * for each key of `dateFeeKeys`, the basket with the line moved to one date of that key and
 * re-assessed through the checkout's own pricing, code and reductions, so the summary shows the
 * selected date's total before step 1 is saved. The saved date's key is the saved basket itself.
 * A key whose date cannot be priced has no variant. `null` while the line is unavailable.
 */
async function dateVariants(input: {
  readonly draft: Draft;
  readonly line: BasketLine;
  readonly calendar: readonly CalendarDay[];
  readonly saved: BasketMoney;
  readonly currency: CurrencyCode;
  readonly options: AssessOptions;
  readonly moneyOf: (
    priced: Draft,
    assessed: BasketAssessment,
    lines: readonly ScreenLine[],
  ) => Promise<BasketMoney>;
}): Promise<{
  readonly totals: DateTotals;
  readonly money: ReadonlyMap<string, BasketMoney>;
} | null> {
  const { draft, line, saved, options } = input;
  const entry = saved.assessed.lines.find(
    (candidate) => candidate.line.position === line.position,
  );
  if (entry === undefined || entry.availability.status === "unavailable") {
    return null;
  }
  const byDate = dateFeeKeys(input.calendar);
  const money = new Map<string, BasketMoney>();
  const savedDate = line.deliveryDate;
  // Calendar order: each key is priced on its earliest date, the saved date's key as saved.
  for (const [date, key] of Object.entries(byDate)) {
    if (money.has(key)) continue;
    if (savedDate !== null && byDate[savedDate] === key) {
      money.set(key, saved);
      continue;
    }
    const moved = await lineOnDate(
      line,
      entry.check,
      date,
      input.currency,
      options.locale,
      options.now,
    );
    if (moved === null) continue;
    const priced: Draft = {
      ...draft,
      lines: draft.lines.map((candidate) =>
        candidate.position === moved.position ? moved : candidate,
      ),
    };
    const assessedLine = await assessLine(priced, moved, options);
    const assessed = summariseBasket(
      priced,
      saved.assessed.lines.map((candidate) =>
        candidate.line.position === moved.position ? assessedLine : candidate,
      ),
    );
    // The panel names only a saved date; the chosen one is the form's.
    const shown = {
      ...(await screenLineOf(assessedLine, options.locale, options.now)),
      deliveryDate: savedDate,
    };
    money.set(
      key,
      await input.moneyOf(
        priced,
        assessed,
        saved.lines.map((candidate) =>
          candidate.position === moved.position ? shown : candidate,
        ),
      ),
    );
  }
  return {
    money,
    totals: {
      byDate,
      variants: [...money.entries()].map(([key, priced]) => ({
        key,
        lines: priced.lines,
        total: totalOf(priced),
        discount: discountOf(priced),
        reductions: reductionsOf(priced),
      })),
    },
  };
}

/** The screen for a request (the file header). */
export async function checkoutScreen(
  request: ScreenRequest,
): Promise<CheckoutScreen> {
  const now = (request.now ?? (() => new Date()))();
  const lookup = await loadDraft(request.token, now, request.connection);
  if (lookup.status !== "active") return { kind: "expired" };
  const draft = lookup.draft;
  if (draft.purchaseId !== null) {
    if (
      (draft.mode === "test" || draft.mode === "live") &&
      (await purchaseUnpaid(draft.purchaseId, request.connection))
    ) {
      return { kind: "unpaid", mode: draft.mode };
    }
    if (
      (draft.mode === "test" || draft.mode === "live") &&
      (await purchaseAttemptsEnded(draft.purchaseId, request.connection))
    ) {
      const first = draft.lines[0];
      return {
        kind: "ended",
        mode: draft.mode,
        productPath:
          first === undefined
            ? null
            : await productPathOf(request.locale, first.sku, first.countryIso),
      };
    }
    return { kind: "placed" };
  }
  const plan = draft.plan ?? null;
  if (plan?.subscriptionId != null) {
    // A placed plan: step 4 again while it waits for its payment, its own page once paid.
    const handler = planCheckoutHandler();
    if (
      handler !== null &&
      !(await handler.awaitingPayment(plan.subscriptionId, request.connection))
    ) {
      return {
        kind: "plan_paid",
        location: await handler.paidPath(
          plan.subscriptionId,
          request.locale,
          request.connection,
        ),
      };
    }
  }
  if (draft.lines.length === 0) return { kind: "empty" };
  const locale = request.locale;
  const assessed = await assessBasket(draft, {
    locale,
    now,
    ...(request.flags === undefined ? {} : { flags: request.flags }),
  });
  // Every line closed: the destination stopped taking orders (AC-3).
  if (
    assessed.lines.every(
      (entry) =>
        entry.availability.status === "unavailable" &&
        (entry.availability.reason === "closed" ||
          entry.availability.reason === "mode"),
    )
  ) {
    const first = draft.lines[0];
    const mode =
      first === undefined
        ? "closed"
        : await currentCheckoutMode({
            countryIso: first.countryIso,
            locale,
            ...(request.flags === undefined ? {} : { flags: request.flags }),
          });
    if (mode === "closed") {
      return {
        kind: "closed",
        countryIso: first?.countryIso ?? null,
        productPath:
          first === undefined
            ? null
            : await productPathOf(locale, first.sku, first.countryIso),
      };
    }
  }

  const selected = selectScreen(
    draft,
    assessed.reviewReachable,
    plan?.subscriptionId != null ? "review" : request.step,
    request.line,
  );
  const lines: ScreenLine[] = [];
  for (const entry of assessed.lines) {
    lines.push(await screenLineOf(entry, locale, now));
  }
  const current =
    draft.lines.find((line) => line.position === selected.line) ??
    draft.lines[0];
  if (current === undefined) return { kind: "empty" };
  const currency = (draft.currency ??
    current.quote?.currency ??
    null) as CurrencyCode | null;
  const address =
    selected.step === "recipient" ? addressFormModel(current.countryIso) : null;

  const calendar =
    selected.step !== "recipient"
      ? []
      : plan === null
        ? await calendarFor(current, draft.mode, currency, locale, now)
        : (await planCalendar(current.countryIso, plan.deliveries, now)).map(
            (day) => ({ ...day, surcharge: null, occasionKeys: [] }),
          );
  // Spec 013 X.2's server-visible conditions on step 3 (TASK-422), read before the code control,
  // which follows the panel onto step 3 (spec 047 §13 Q15 Option B; TASK-448).
  const express =
    selected.step === "details" &&
    assessed.notice === null &&
    assessed.lines.every((entry) => entry.availability.status === "ok")
      ? await expressMethods(draft, locale, request.expressFlags)
      : null;
  const codeStep =
    selected.step === "review" ||
    (selected.step === "details" && express !== null);
  // A plan takes no code, no friend's offer and no credit: nothing is added or taken off at
  // checkout (spec 049 §2 "No add-ons in a plan").
  const codesOn =
    plan === null &&
    (await discountCodesOn(
      draft.lines.map((entry) => entry.countryIso),
      discountFlagOf(request),
    ));
  const { lockedMinutes, money, dateTotals } = await withDraftConnection(
    request.connection,
    async (executor) => {
      // Spec 050 (TASK-485): `fo_ref` onto the draft once, then both reductions on the basket.
      const remembered =
        plan === null
          ? await rememberReferralCookie(draft, request.referralCookie, now, {
              executor,
            })
          : null;
      // Spec 047 (TASK-447): the applied code on the basket as it stands (an advisory count; the
      // binding one is at placement), then the friend's offer and the credit on what is left.
      const moneyOf = async (
        priced: Draft,
        assessedNow: BasketAssessment,
        linesNow: readonly ScreenLine[],
      ): Promise<BasketMoney> => {
        const none = { assessed: assessedNow, lines: linesNow };
        if (plan !== null || assessedNow.total === null) {
          return { ...none, applied: null, reduced: null };
        }
        const deliveries = linesNow.flatMap((entry) =>
          entry.totals === null
            ? []
            : [{ position: entry.position, totals: entry.totals }],
        );
        const found = codesOn
          ? await draftDiscountOf(executor, priced, deliveries, now)
          : null;
        return {
          ...none,
          applied: found,
          reduced: await draftReductionsOf({
            executor,
            draft:
              remembered === null
                ? priced
                : { ...priced, referralCodeId: remembered },
            deliveries,
            discount: found?.kind === "applied" ? found.discount : null,
            sessionCustomerId: request.sessionCustomerId ?? null,
            now,
            lock: false,
            referralsFlag: referralsFlagOf(request),
          }),
        };
      };
      const saved = await moneyOf(draft, assessed, lines);
      const byDate =
        selected.step === "recipient" && plan === null && currency !== null
          ? await dateVariants({
              draft,
              line: current,
              calendar,
              saved,
              currency,
              options: {
                locale,
                now,
                ...(request.flags === undefined
                  ? {}
                  : { flags: request.flags }),
              },
              moneyOf,
            })
          : null;
      return {
        lockedMinutes:
          codesOn && codeStep
            ? await discountLockMinutes(executor, draft.id, now)
            : null,
        money:
          byDate?.money.get(
            byDate.totals.byDate[
              stepOneDate(calendar, current.deliveryDate) ?? ""
            ] ?? "",
          ) ?? saved,
        dateTotals: byDate?.totals ?? null,
      };
    },
  );
  const applied = money.applied;
  const discount = discountOf(money);
  return {
    kind: "step",
    step: selected.step,
    line: selected.line,
    mode: draft.mode,
    locale,
    lines: money.lines,
    total: totalOf(money),
    notice: money.assessed.notice,
    buyer: draft.buyer,
    reachable: furthestScreen(draft, assessed.reviewReachable),
    reviewReachable: assessed.reviewReachable,
    address: address?.status === "open" ? address : null,
    calendar,
    addons:
      selected.step === "card" && plan === null
        ? await offeredAddons(current, currency, locale, now)
        : [],
    productPath: await productPathOf(locale, current.sku, current.countryIso),
    discount,
    discountLost:
      applied?.kind === "refused"
        ? { code: applied.code, refusal: applied.refusal }
        : null,
    discountControl: codesOn && codeStep ? { lockedMinutes } : null,
    reductions: reductionsOf(money),
    basketReminder:
      selected.step === "details" &&
      plan === null &&
      (await basketReminderOffered(locale, request.reminderGate))
        ? { checked: (draft.reminderConsentAt ?? null) !== null }
        : null,
    plan:
      plan === null
        ? null
        : await planReview(current, plan.deliveries, locale).catch(() => null),
    express,
    account:
      plan === null
        ? accountScreen(request.access, draft, selected.step, current)
        : null,
    dateTotals,
  };
}
