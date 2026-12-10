/**
 * Step 3 in `test` and `live`: what the `PaymentPanel` island's server actions and the return
 * route do (spec 013 §5.2 "How a paid order flows" 2 to 5; §14 A-founder-2026-10-22 item 3;
 * AC-1, AC-4, AC-5; TASK-262). The decisions are here, without Next, so they test against a
 * scratch database; `actions.ts` and the route only read the cookie and answer.
 *
 *  - `runPay(context, form)`: "Pay" pressed after `elements.submit()`. Places the basket through
 *    spec 010's `placeBasket` (the quote checks, one purchase, the orders `placed`; the step's
 *    `authorise` writes nothing for `test`/`live`), then, **outside** that transaction, the
 *    registered step's `confirm(purchaseId)`: one intent for the purchase, its client secret for
 *    the island only. A basket already placed and still unpaid (a retry, a double click, a
 *    refresh) skips placement and confirms the same purchase, so the intent is the same, once
 *    each order's date is re-read at `now` with step 1's rule: a date gone since placement (its
 *    cutoff passed while the buyer retried) confirms nothing (TASK-581).
 *  - `runPaymentDeclined(context)`: the island's call after `confirmPayment` reports a decline.
 *    `sync` reconciles the purchase (one `order.payment_attempt_failed` per order per distinct
 *    decline, by spec 013's `reconcile`) and answers our message key, never the provider's text.
 *  - `paymentReturnLocation(context)`: the return route's work. It reads **nothing** from Stripe's
 *    query parameters: the purchase comes from the `fo_checkout` cookie, `sync` reconciles it, and
 *    the answer is always `/{locale}/checkout/done` with no query (AC-4).
 *
 * A monthly-flowers draft (spec 049 §2 "Buying a plan"; TASK-482) runs the same three: "Pay" asks
 * the `subscriptions` module's registered `place` (one plan through `subscriptionService.create`,
 * at the total step 4 showed) and then the step's `confirmPlan` (one intent for the plan's total,
 * automatic capture); a decline and the return route reconcile the plan's payment with
 * `syncPlan`, and a paid plan's buyer lands on its own page.
 *
 * Every refusal is a typed answer; nothing here logs a client secret, a token or a person's data.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { type LocaleCode, isLocaleCode } from "@/config/locales";
import { logger } from "@/lib/logger";
import { TRANSACTIONAL_ROBOTS_HEADERS } from "@/modules/seo";

import { dateRefusalReason, placedOrderFacts } from "./dates";
import { type Draft, loadDraft, withDraftConnection } from "./draft";
import { PaymentProcessorSchema, paymentStepFor } from "./payment-step";
import { type PlaceContext, PlaceOrderFormSchema, placeBasket } from "./place";
import { planCheckoutHandler } from "./plan";
import { formValues, stepPath, type StepContext } from "./steps";

/** What the island is told after "Pay". */
export type PayOutcome =
  | { readonly kind: "confirm"; readonly clientSecret: string }
  /**
   * Spec 014 §5.2 "Step 3 with Airwallex" (TASK-502): the purchase's Airwallex intent, for the
   * island's redirect to the hosted payment page only; never logged, stored or put in our URLs.
   */
  | {
      readonly kind: "hosted";
      readonly intentId: string;
      readonly clientSecret: string;
    }
  | { readonly kind: "error"; readonly messageKey: string }
  | {
      readonly kind: "redirect";
      readonly location: string;
      /**
       * Spec 014 AC-4 (TASK-502): the processor changed between step 4's render and the press;
       * the action writes it into the one-hop echo so step 4, rendered again for the current
       * processor, announces `payments.error.methodsChanged`. Never sent to the island.
       */
      readonly methodsChanged?: true;
      /**
       * Spec 047 (AC-14, TASK-447): the applied code stopped applying at placement; the action
       * writes it into the one-hop echo so step 4 names the old and new totals. Never sent to
       * the island.
       */
      /** Spec 050 (AC-20; TASK-486): both totals of the price-changed notice. */
      readonly reductionsChanged?: {
        readonly old: {
          readonly amountMinor: number;
          readonly currency: string;
        };
        readonly new: {
          readonly amountMinor: number;
          readonly currency: string;
        };
      };
      readonly discountChanged?: {
        readonly code: string;
        readonly old: {
          readonly amountMinor: number;
          readonly currency: string;
        };
        readonly new: {
          readonly amountMinor: number;
          readonly currency: string;
        };
      };
    };

/** What the island is told after a decline. */
export type DeclineOutcome =
  | { readonly kind: "error"; readonly messageKey: string }
  | { readonly kind: "redirect"; readonly location: string };

const UNAVAILABLE = "payments.error.unavailable";
const GENERIC = "payments.error.generic";
const DATE_GONE = "checkout.error.dateGone";

function donePath(locale: string): string {
  return `/${locale}/checkout/done`;
}

/** The paying step for a placed or placeable draft: `test` or `live`, registered. */
function stepOf(mode: string) {
  if (mode !== "test" && mode !== "live") return null;
  const step = paymentStepFor(mode);
  return step?.confirm === undefined || step.sync === undefined ? null : step;
}

/** What placement is handed from a step's context. */
export function placeContextOf(
  context: StepContext,
  locale: string,
): PlaceContext {
  return {
    locale,
    token: context.token,
    ...(context.now === undefined ? {} : { now: context.now }),
    ...(context.connection === undefined
      ? {}
      : { connection: context.connection }),
    ...(context.flags === undefined ? {} : { flags: context.flags }),
    ...(context.discountFlag === undefined
      ? {}
      : { discountFlag: context.discountFlag }),
    ...(context.analytics === undefined
      ? {}
      : { analytics: context.analytics }),
    ...(context.sessionCustomerId === undefined
      ? {}
      : { sessionCustomerId: context.sessionCustomerId }),
    ...(context.access === undefined ? {} : { access: context.access }),
  };
}

/** The total step 4 displayed, as the pay form posts it, or `null`. */
function seenTotalOf(
  form: FormData,
): { readonly amountMinor: number; readonly currency: string } | null {
  const values = formValues(form);
  const parsed = PlaceOrderFormSchema.safeParse({
    seenTotalMinor: values["seenTotalMinor"],
    seenCurrency: values["seenCurrency"],
  });
  return parsed.success
    ? {
        amountMinor: parsed.data.seenTotalMinor,
        currency: parsed.data.seenCurrency,
      }
    : null;
}

/** The processor step 3 was rendered for (its hidden `processor` field), or `null`. */
function processorTagOf(form: FormData) {
  const parsed = PaymentProcessorSchema.safeParse(
    formValues(form)["processor"],
  );
  return parsed.success ? parsed.data : null;
}

/** "Pay" for a monthly-flowers draft (the file header). */
async function runPlanPay(
  context: StepContext,
  locale: LocaleCode,
  draft: Draft,
  form: FormData,
): Promise<PayOutcome> {
  const review = stepPath(locale, "review");
  const step = stepOf(draft.mode);
  const plans = planCheckoutHandler();
  if (step?.confirmPlan === undefined || plans === null) {
    return { kind: "error", messageKey: UNAVAILABLE };
  }
  const placed = await plans.place(
    placeContextOf(context, locale),
    seenTotalOf(form),
  );
  switch (placed.kind) {
    case "placed":
      break;
    case "redirect":
      return { kind: "redirect", location: placed.location };
    case "expired":
    case "closed":
      return { kind: "redirect", location: review };
    case "refused":
      return { kind: "error", messageKey: "checkout.error.unable" };
  }
  const confirmed = await step.confirmPlan(placed.subscriptionId);
  switch (confirmed.kind) {
    case "confirm":
      return { kind: "confirm", clientSecret: confirmed.clientSecret };
    case "payments_unavailable":
      logger.warn(
        { subscription_id: placed.subscriptionId },
        "checkout.pay_unavailable",
      );
      return { kind: "error", messageKey: UNAVAILABLE };
    case "not_payable":
      // Paid in another tab, or by a webhook first: step 4 sends the buyer to the plan's page.
      return { kind: "redirect", location: review };
    case "refused":
      return { kind: "error", messageKey: confirmed.messageKey };
    case "processor_changed":
    case "hosted":
      // A plan is always Stripe's (the routed step delegates `confirmPlan` to it).
      return { kind: "error", messageKey: UNAVAILABLE };
  }
}

/**
 * Reconciles a placed plan's payment: `paid` with the plan's page, else the decline's message
 * key. `null` when the draft is not a placed plan or nothing can read its payment.
 */
async function syncPlacedPlan(
  draft: Draft,
  locale: LocaleCode,
  connection: StepContext["connection"],
): Promise<
  | { readonly kind: "paid"; readonly location: string }
  | { readonly kind: "unpaid"; readonly messageKey: string | null }
  | null
> {
  const subscriptionId = draft.plan?.subscriptionId ?? null;
  const step = stepOf(draft.mode);
  const plans = planCheckoutHandler();
  if (subscriptionId === null || step?.syncPlan === undefined || plans === null)
    return null;
  const synced = await step.syncPlan(subscriptionId);
  if (synced.kind === "paid") {
    return {
      kind: "paid",
      location: await plans.paidPath(subscriptionId, locale, connection),
    };
  }
  return {
    kind: "unpaid",
    messageKey: synced.kind === "unpaid" ? synced.messageKey : null,
  };
}

/**
 * Why a placed purchase can no longer be paid at `now`, as the calendar's reason code, or `null`
 * (spec 010 AC-19, AC-60; TASK-581). Step 1's own rule (`dateRefusalReason`) over each order's
 * date: a day already past or today after its cutoff in the destination's zone is gone, and a
 * retry must not charge for it. Capacity is not re-read (`placedOrderFacts`).
 */
async function placedDateRefusal(
  draft: Draft,
  now: Date,
): Promise<string | null> {
  for (const line of draft.lines) {
    if (line.deliveryDate === null) continue;
    const reason = dateRefusalReason(
      line.countryIso,
      line.deliveryDate,
      now,
      await placedOrderFacts(line.countryIso, now),
    );
    if (reason !== null) return reason;
  }
  return null;
}

/**
 * A retry whose date is gone (TASK-581): nothing is confirmed. A purchase paid meanwhile goes to
 * the confirmation and one whose attempts ended to step 4, as after a decline; otherwise the
 * buyer is told to start again with a new date, and sweep (b) closes the purchase.
 */
async function dateGoneOutcome(
  step: NonNullable<ReturnType<typeof stepOf>>,
  purchaseId: string,
  locale: LocaleCode,
  reason: string,
): Promise<PayOutcome> {
  logger.info(
    { purchase_id: purchaseId, reason_key: reason },
    "checkout.pay_date_gone",
  );
  const synced = await step.sync?.(purchaseId);
  if (synced?.kind === "paid") {
    return { kind: "redirect", location: donePath(locale) };
  }
  if (synced?.kind === "ended") {
    return { kind: "redirect", location: stepPath(locale, "review") };
  }
  return { kind: "error", messageKey: DATE_GONE };
}

/** "Pay" (the file header). */
export async function runPay(
  context: StepContext,
  form: FormData,
): Promise<PayOutcome> {
  if (!isLocaleCode(context.locale)) {
    return { kind: "redirect", location: "/" };
  }
  const locale = context.locale;
  const now = (context.now ?? (() => new Date()))();
  const lookup = await loadDraft(context.token, now, context.connection);
  if (lookup.status !== "active") {
    return { kind: "redirect", location: stepPath(locale, "review") };
  }
  const step = stepOf(lookup.draft.mode);
  if (step?.confirm === undefined) {
    return { kind: "error", messageKey: UNAVAILABLE };
  }
  if ((lookup.draft.plan ?? null) !== null) {
    return runPlanPay(context, locale, lookup.draft, form);
  }
  let purchaseId = lookup.draft.purchaseId;
  if (purchaseId === null) {
    const placed = await placeBasket(
      placeContextOf(context, locale),
      seenTotalOf(form),
    );
    switch (placed.kind) {
      case "placed":
        purchaseId = placed.purchaseId;
        break;
      case "redirect":
        return { kind: "redirect", location: placed.location };
      case "expired":
      case "closed":
        return { kind: "redirect", location: stepPath(locale, "review") };
      case "refused":
        return { kind: "error", messageKey: "checkout.error.unable" };
      case "reductions_changed":
        return {
          kind: "redirect",
          location: stepPath(locale, "review"),
          reductionsChanged: { old: placed.old, new: placed.new },
        };
      case "price_changed":
      case "buyer_invalid":
        // Express answers only (`payExpress`); "Pay" never sets `context.express`.
        return { kind: "redirect", location: stepPath(locale, "review") };
      case "discount_changed":
        return {
          kind: "redirect",
          location: stepPath(locale, "review"),
          discountChanged: {
            code: placed.code,
            old: placed.old,
            new: placed.new,
          },
        };
    }
  } else {
    const reason = await placedDateRefusal(lookup.draft, now);
    if (reason !== null) {
      return dateGoneOutcome(step, purchaseId, locale, reason);
    }
  }
  const tag = processorTagOf(form);
  const confirmed = await step.confirm(
    purchaseId,
    tag === null ? {} : { processor: tag },
  );
  switch (confirmed.kind) {
    case "confirm":
      return { kind: "confirm", clientSecret: confirmed.clientSecret };
    case "payments_unavailable":
      logger.warn({ purchase_id: purchaseId }, "checkout.pay_unavailable");
      return { kind: "error", messageKey: UNAVAILABLE };
    case "not_payable":
      // Already paid (another tab, a webhook first) or closed: the confirmation says which.
      return { kind: "redirect", location: donePath(locale) };
    case "refused":
      // Spec 021: the pre-check refused before any intent; spec 013's notice, nothing charged.
      return { kind: "error", messageKey: confirmed.messageKey };
    case "processor_changed":
      // Spec 014 AC-4: nothing was created on either processor. Step 4 renders again for the
      // current processor (the purchase is placed, so as the unpaid step) and says why.
      logger.info({ purchase_id: purchaseId }, "checkout.processor_changed");
      return {
        kind: "redirect",
        location: stepPath(locale, "review"),
        methodsChanged: true,
      };
    case "hosted":
      // Spec 014 §5.2 step 3: the island sends the buyer to the hosted page for this intent.
      return {
        kind: "hosted",
        intentId: confirmed.intentId,
        clientSecret: confirmed.clientSecret,
      };
  }
}

/** After a decline (the file header). */
export async function runPaymentDeclined(
  context: StepContext,
): Promise<DeclineOutcome> {
  if (!isLocaleCode(context.locale)) {
    return { kind: "redirect", location: "/" };
  }
  const now = (context.now ?? (() => new Date()))();
  const lookup = await loadDraft(context.token, now, context.connection);
  if (lookup.status === "active" && (lookup.draft.plan ?? null) !== null) {
    const plan = await syncPlacedPlan(
      lookup.draft,
      context.locale,
      context.connection,
    );
    if (plan === null) return { kind: "error", messageKey: GENERIC };
    return plan.kind === "paid"
      ? { kind: "redirect", location: plan.location }
      : { kind: "error", messageKey: plan.messageKey ?? GENERIC };
  }
  if (lookup.status !== "active" || lookup.draft.purchaseId === null) {
    return { kind: "error", messageKey: GENERIC };
  }
  const step = stepOf(lookup.draft.mode);
  if (step?.sync === undefined) {
    return { kind: "error", messageKey: UNAVAILABLE };
  }
  const synced = await step.sync(lookup.draft.purchaseId);
  if (synced.kind === "paid") {
    return { kind: "redirect", location: donePath(context.locale) };
  }
  if (synced.kind === "ended") {
    // Spec 021 (AC-4): step 4 renders the attempts-used-up state, with no retry.
    return { kind: "redirect", location: stepPath(context.locale, "review") };
  }
  return { kind: "error", messageKey: synced.messageKey ?? GENERIC };
}

/** The three headers of AC-4, on every answer of the return route. */
export const PAYMENT_RETURN_HEADERS = Object.freeze({
  "cache-control": "no-store",
  ...TRANSACTIONAL_ROBOTS_HEADERS,
  "referrer-policy": "no-referrer",
});

/** The return route's 303 target, after reconciling the cookie's purchase (AC-4). */
export async function paymentReturnLocation(
  context: StepContext,
): Promise<string> {
  const locale = z.string().refine(isLocaleCode).safeParse(context.locale);
  if (!locale.success) return "/";
  const now = (context.now ?? (() => new Date()))();
  const lookup = await loadDraft(context.token, now, context.connection);
  if (lookup.status === "active" && (lookup.draft.plan ?? null) !== null) {
    const plan = await syncPlacedPlan(
      lookup.draft,
      locale.data,
      context.connection,
    );
    return plan?.kind === "paid"
      ? plan.location
      : stepPath(locale.data, "review");
  }
  if (lookup.status === "active" && lookup.draft.purchaseId !== null) {
    const step = stepOf(lookup.draft.mode);
    if (step?.sync !== undefined) {
      const synced = await step.sync(lookup.draft.purchaseId);
      if (synced.kind === "ended") return stepPath(locale.data, "review");
    }
  }
  return donePath(locale.data);
}

const UnpaidRow = z.object({
  total_minor: z.coerce.number().int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/u),
  buyer_country: z
    .string()
    .regex(/^[A-Z]{2}$/u)
    .nullable(),
  buyer_name: z.string().nullable(),
  buyer_email: z.string().nullable(),
  destinations: z.array(z.string().regex(/^[A-Z]{2}$/u)),
});

/** What step 3 needs to resume an unpaid purchase: its total and the declared buyer country. */
export interface UnpaidPurchase {
  readonly purchaseId: string;
  readonly total: { readonly amountMinor: number; readonly currency: string };
  readonly buyerCountry: string;
  /** Spec 014 §5.2: the purchase's destination countries, which choose the processor. */
  readonly destinationCountries: readonly string[];
  /** The buyer's email and name from the snapshot, for Link on the resumed step (X.5). */
  readonly buyer: { readonly email: string; readonly name: string } | null;
}

/**
 * The cookie's purchase while it is placed and unpaid (a refresh after a decline, AC-5): read
 * from the purchase and its first order's buyer snapshot, since placement cleared the draft's
 * personal fields. `null` for anything else.
 */
export async function unpaidPurchase(
  context: StepContext,
): Promise<UnpaidPurchase | null> {
  const now = (context.now ?? (() => new Date()))();
  const lookup = await loadDraft(context.token, now, context.connection);
  if (lookup.status !== "active" || lookup.draft.purchaseId === null) {
    return null;
  }
  const purchaseId = lookup.draft.purchaseId;
  const [raw] = await withDraftConnection(context.connection, (executor) =>
    executor.execute(sql`
      SELECT p.total_minor::text AS total_minor, p.buyer_currency_code AS currency,
             fo.buyer_snapshot ->> 'countryIso2' AS buyer_country,
             fo.buyer_snapshot ->> 'name' AS buyer_name,
             fo.buyer_snapshot ->> 'email' AS buyer_email,
             ARRAY(SELECT DISTINCT c.iso2 FROM "order" o
                     JOIN country c ON c.id = o.destination_country_id
                    WHERE o.purchase_id = p.id ORDER BY c.iso2) AS destinations
        FROM purchase p
        LEFT JOIN LATERAL (SELECT o.buyer_snapshot FROM "order" o
                            WHERE o.purchase_id = p.id
                            ORDER BY o.created_at, o.id LIMIT 1) fo ON true
       WHERE p.id = ${purchaseId}
         AND NOT EXISTS (SELECT 1 FROM "order" o
                          WHERE o.purchase_id = p.id AND o.status <> 'placed')`),
  );
  if (raw === undefined) return null;
  const row = UnpaidRow.parse(raw);
  if (row.buyer_country === null) return null;
  return {
    purchaseId,
    total: { amountMinor: row.total_minor, currency: row.currency },
    buyerCountry: row.buyer_country,
    destinationCountries: row.destinations,
    buyer:
      row.buyer_email === null || row.buyer_name === null
        ? null
        : { email: row.buyer_email, name: row.buyer_name },
  };
}
