/**
 * The plan checkout's half in this module (spec 049 §2 "Buying a plan", "Placement", §15
 * A-orchestrator-2026-10-25; AC-6, AC-9; TASK-482), registered with spec 010's checkout as its
 * `PlanCheckout` when the barrel loads (the checkout may not import this module).
 *
 * `placePlanDraft(context, seen)`, in one transaction under the draft's row lock:
 *
 *  1. a draft that already has its plan answers it (a double click, a second tab, a refresh after
 *     a decline): one plan, and spec 013's `startPayment` then finds its one live payment;
 *  2. the draft re-assessed at `now` (`assessBasket`, which reads a plan's mode, first date and
 *     price by the plan's rules): incomplete goes to its first screen, `closed` places nothing, a
 *     first date that no longer starts a plan **reopens step 1 with the reason** (AC-6), an open
 *     price notice goes to step 1;
 *  3. `planReview`: every date from `planSchedule` and the price from `planPriceProjection()`;
 *     its total must be the one step 4 showed (`seen`), or step 4 renders again with the total
 *     as it is;
 *  4. the buyer as a guest customer, the recipient, then `subscriptionService.create`: the plan
 *     at `pending_payment` with its N deliveries. Nothing is charged here; the pay step charges
 *     `subscription.total_minor` after the commit.
 *
 * Logs carry ids and codes only (spec 049 §8).
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { type LocaleCode, isLocaleCode } from "@/config/locales";
import { logger } from "@/lib/logger";
import {
  type Draft,
  type DraftConnection,
  type PlaceContext,
  type PlanCheckout,
  type PlanPlaceOutcome,
  assessBasket,
  basketPath,
  firstIncompleteScreen,
  loadDraftForUpdate,
  optionalText,
  planReview,
  recipientAddressLines,
  stepPath,
  withDraftConnection,
} from "@/modules/checkout";
import { createRecipient, upsertGuestCustomer } from "@/modules/customers";
import type { OrderExecutor } from "@/modules/orders";

import { createWith, isSubscriptionError } from "./service";
import { planLinkFor } from "./token";

type Seen = { readonly amountMinor: number; readonly currency: string } | null;

async function placeWith(
  executor: OrderExecutor,
  context: PlaceContext,
  locale: LocaleCode,
  seen: Seen,
  now: Date,
): Promise<PlanPlaceOutcome> {
  const lookup = await loadDraftForUpdate(executor, context.token, now);
  if (lookup.status !== "active") return { kind: "expired" };
  const draft = lookup.draft;
  const plan = draft.plan ?? null;
  if (plan === null) return { kind: "redirect", location: basketPath(locale) };
  if (plan.subscriptionId !== null) {
    return {
      kind: "placed",
      subscriptionId: plan.subscriptionId,
      replay: true,
    };
  }
  const assessed = await assessBasket(draft, {
    locale: draft.locale,
    now,
    ...(context.flags === undefined ? {} : { flags: context.flags }),
  });
  if (!assessed.complete) {
    const first = firstIncompleteScreen(draft);
    return {
      kind: "redirect",
      location: stepPath(locale, first.step, first.line),
    };
  }
  const [entry] = assessed.lines;
  if (entry === undefined) return { kind: "expired" };
  if (entry.availability.status === "unavailable") {
    return entry.availability.reason === "closed"
      ? { kind: "closed" }
      : { kind: "refused" };
  }
  if (entry.availability.status === "date_gone" || entry.notice !== null) {
    logger.info(
      {
        draft_id: draft.id,
        code:
          entry.availability.status === "date_gone"
            ? "plan_first_date_gone"
            : "price_changed",
      },
      "checkout.place_refused",
    );
    return { kind: "redirect", location: stepPath(locale, "recipient") };
  }
  const review = await planReview(entry.line, plan.deliveries, draft.locale);
  if (review === null) return { kind: "refused" };
  if (
    seen === null ||
    seen.amountMinor !== review.price.totalMinor ||
    seen.currency !== review.price.currency
  ) {
    return { kind: "redirect", location: stepPath(locale, "review") };
  }
  return createPlan(executor, draft, review, entry.line);
}

/** Step 4 of the file header: the customer, the recipient and the plan. */
async function createPlan(
  executor: OrderExecutor,
  draft: Draft,
  review: NonNullable<Awaited<ReturnType<typeof planReview>>>,
  line: Draft["lines"][number],
): Promise<PlanPlaceOutcome> {
  const buyer = draft.buyer;
  const recipient = line.recipient;
  const card = line.card;
  const city = recipient?.address["city"];
  if (
    buyer === null ||
    recipient === null ||
    card === null ||
    line.deliveryDate === null ||
    city === undefined ||
    city === ""
  ) {
    return { kind: "refused" };
  }
  if (draft.mode !== "test") {
    // A live plan writes the version of the terms it was sold under; none is published for
    // plans yet (`planReadiness()` keeps `live` closed until the lawyer's plan sections land).
    logger.error(
      { draft_id: draft.id, code: "plan_terms_version_missing" },
      "checkout.place_refused",
    );
    return { kind: "refused" };
  }
  const [product] = await executor.execute(
    sql`SELECT id FROM product WHERE sku = ${line.sku}`,
  );
  const productId = z.object({ id: z.uuid() }).safeParse(product);
  const [country] = await executor.execute(
    sql`SELECT id FROM country WHERE iso2 = ${line.countryIso}`,
  );
  const countryId = z.object({ id: z.uuid() }).safeParse(country);
  if (!productId.success || !countryId.success) return { kind: "refused" };

  const lines = recipientAddressLines(recipient.address);
  const postcode = optionalText(recipient.address["postcode"] ?? "");
  const deliveryNote = optionalText(recipient.deliveryNote);
  const { customerId } = await upsertGuestCustomer(executor, {
    email: buyer.email,
    name: buyer.buyerName,
    ...(buyer.buyerPhone === null ? {} : { phoneE164: buyer.buyerPhone }),
    countryIso2: buyer.residenceCountry,
  });
  const { recipientId } = await createRecipient(executor, {
    customerId,
    fullName: recipient.fullName,
    phoneE164: recipient.phone.e164,
    address: {
      lines,
      ...(postcode === undefined ? {} : { postalCode: postcode }),
      city,
      countryId: countryId.data.id,
      ...(deliveryNote === undefined ? {} : { deliveryNote }),
      placeKind: recipient.placeKind,
    },
  });
  const price = review.price;
  const cardMessage = optionalText(card.cardMessage);
  const signAs = optionalText(card.signAs);
  try {
    const { subscriptionId } = await createWith(executor, {
      draftId: draft.id,
      mode: draft.mode,
      localeCode: draft.locale,
      countryIso: line.countryIso,
      productId: productId.data.id,
      tierKey: line.tierKey,
      deliveries: review.deliveries,
      firstDate: line.deliveryDate,
      perDeliveryMinor: price.perDeliveryMinor,
      currency: price.currency,
      discountBp: price.discountBp,
      vatPerDelivery: price.vatPerDelivery.map((split) => ({
        rateBp: split.rateBp,
        netMinor: split.netMinor,
        vatMinor: split.vatMinor,
        grossMinor: split.grossMinor,
      })),
      fx: {
        baseCurrency: price.base.currency,
        basePerDeliveryMinor: price.base.perDeliveryMinor,
        ...(price.ratePpm === undefined ? {} : { ratePpm: price.ratePpm }),
        ...(price.fxAsOf === undefined ? {} : { fxAsOf: price.fxAsOf }),
      },
      customerId,
      recipientId,
      buyerSnapshot: {
        name: buyer.buyerName,
        email: buyer.email,
        ...(buyer.buyerPhone === null ? {} : { phoneE164: buyer.buyerPhone }),
        countryIso2: buyer.residenceCountry,
      },
      recipientSnapshot: {
        fullName: recipient.fullName,
        phoneE164: recipient.phone.e164,
        addressLines: lines,
        ...(postcode === undefined ? {} : { postcode }),
        city,
        placeKind: recipient.placeKind,
        ...(deliveryNote === undefined ? {} : { deliveryNote }),
      },
      card: {
        ...(cardMessage === undefined ? {} : { cardMessage }),
        ...(signAs === undefined ? {} : { signAs }),
      },
    });
    return { kind: "placed", subscriptionId, replay: false };
  } catch (error) {
    if (!isSubscriptionError(error)) throw error;
    logger.error(
      { draft_id: draft.id, code: error.code },
      "checkout.place_refused",
    );
    return { kind: "refused" };
  }
}

/** `PlanCheckout.place` (the file header). Never throws for a buyer's input. */
export async function placePlanDraft(
  context: PlaceContext,
  seen: Seen,
): Promise<PlanPlaceOutcome> {
  if (!isLocaleCode(context.locale)) return { kind: "expired" };
  const locale = context.locale;
  const now = (context.now ?? (() => new Date()))();
  const outcome = await withDraftConnection(context.connection, (executor) =>
    placeWith(executor, context, locale, seen, now),
  );
  if (outcome.kind === "placed" && !outcome.replay) {
    logger.info(
      { subscription_id: outcome.subscriptionId },
      "checkout.plan_placed",
    );
  }
  return outcome;
}

/** Whether the plan still waits for its payment. */
export async function planAwaitingPayment(
  subscriptionId: string,
  connection?: DraftConnection,
): Promise<boolean> {
  const [row] = await withDraftConnection(connection, (executor) =>
    executor.execute(
      sql`SELECT status FROM subscription WHERE id = ${subscriptionId}`,
    ),
  );
  return (
    z.object({ status: z.string() }).safeParse(row).data?.status ===
    "pending_payment"
  );
}

/** What this module registers with the checkout. */
export const planCheckout: PlanCheckout = {
  place: placePlanDraft,
  awaitingPayment: planAwaitingPayment,
  paidPath: (subscriptionId, locale, connection) =>
    withDraftConnection(connection, (executor) =>
      planLinkFor(subscriptionId, locale, { executor }),
    ),
};
