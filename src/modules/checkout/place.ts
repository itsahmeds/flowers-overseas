/**
 * Placing a basket (spec 010 §2 "Placing the order", §5.2 `placeOrderAction`, §8, §11; AC-2,
 * AC-15, AC-16, AC-19 placement half, AC-20 placement half, AC-21, AC-27, AC-28, AC-52; §14
 * A-founder-2026-10-22 items 1 D9 and 4, AC-63 placement half, AC-64, AC-65, AC-67; TASK-205).
 *
 * One transaction, all or nothing, in this order:
 *
 *  1. **the basket by its token, under its row lock** (`loadDraftForUpdate`): none or expired →
 *     `expired`; already placed → the same confirmation, writing nothing (AC-21, AC-65: a double
 *     click, a refresh of the POST and a concurrent call all end on one purchase);
 *  2. **every line re-derived at `now`** (`assessBasket`): a screen not yet saved sends the buyer
 *     there; a line unavailable sends them to the basket, where it is marked (AC-59); a line whose
 *     date can no longer be met reopens **that line's step 1**, which names the reason and the next
 *     date (AC-19, AC-60, AC-64); an open price notice reopens the first line that has one (AC-17,
 *     AC-61); the total the review displayed (posted as `seenTotalMinor`/`seenCurrency`) must be
 *     the total now, so nothing is ever written at an amount the buyer did not see last;
 *  3. **the mode's payment step** (`payment-step.ts`): none registered → `closed`;
 *  4. **the daily demo cap, counted in orders** (`orders today + lines > cap` → `cap`, AC-27,
 *     AC-67), under a transaction-level advisory lock so two placements cannot both pass it;
 *  5. inside a savepoint: the guest customer once, each line's product and add-ons resolved by
 *     their natural keys in the `product` and `addon` tables (no row → `unable`, AC-28), a recipient
 *     per line, `placePurchase` (one purchase, one order per line), the payment step's
 *     authorisation per order (`demo`: `order.authorised` by `system:demo_guard`, no provider, no
 *     `payment` row, AC-2), `demoRoute` per order, then the draft marked placed with the buyer's,
 *     recipients' and cards' details cleared (`markDraftPlaced`). Any refusal or engine error rolls
 *     back to the savepoint: no purchase, order, line, event, assignment or outbox row survives
 *     (AC-28, AC-64).
 *
 * Every amount is the line's signed quote (`lineTotals`), the same integers every step showed;
 * nothing here reads `country_price` or `addon_country_price` (AC-28's source scan) or converts
 * a currency. Logs carry ids, counts, codes and durations only (§8, AC-78).
 */
import { randomUUID } from "node:crypto";

import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";

import { DEMO_DAILY_ORDER_CAP } from "@/config/checkout";
import type { CurrencyCode } from "@/config/currencies";
import { type LocaleCode, isLocaleCode } from "@/config/locales";
import { logger } from "@/lib/logger";
import { captureWarning } from "@/lib/sentry";
import {
  type IntegerMoney,
  IntegerMoneySchema,
  VatLineSchema,
  vatBreakdown,
} from "@/modules/catalog";
import { type AnalyticsContext, recordOrderContext } from "@/modules/analytics";
import { createRecipient, upsertGuestCustomer } from "@/modules/customers";
import { emailKey, toBaseMinor } from "@/modules/discounts";
import { MoneySchema } from "@/modules/i18n";
import {
  CreditChangedError,
  ReferralChangedError,
  commitReferralReductions,
  orderTotals,
} from "@/modules/referrals";
import {
  type CapacityGate,
  type FilledDate,
  type OrderExecutor,
  type PlaceOrderInput,
  isOrderEngineError,
  orderService,
} from "@/modules/orders";

import {
  type CheckoutAccess,
  isUnsaveablePlaceKind,
  recipientsFor,
  signedInFor,
} from "./account";
import { assessBasket } from "./basket";
import {
  type AppliedDiscount,
  type DiscountFlagReader,
  discountCodesOn,
  discountFlagOf,
  draftDiscountOf,
  pricedDeliveries,
} from "./discount";
import {
  type BasketLine,
  type Draft,
  type DraftBuyer,
  type DraftConnection,
  loadDraftForUpdate,
  markDraftPlaced,
  saveDraft,
  saveDraftDiscount,
  withDraftConnection,
} from "./draft";
import {
  attributeRecovery,
  cancelPendingForDraft,
} from "./reminders/attribution";
import type { CheckoutFlagReader } from "./mode";
import { paymentStepFor } from "./payment-step";
import {
  type DraftReductions,
  type ReferralsFlagReader,
  draftReductionsOf,
  referralsFlagOf,
} from "./reductions";
import { type DraftTotals, lineTotals } from "./pricing";
import { splitDateSurcharge } from "./surcharge-line";
import {
  type StepOutcome,
  basketPath,
  firstIncompleteScreen,
  formValues,
  stepPath,
} from "./steps";

/** Why a placement was refused where the buyer stands (step 3). */
export const placementRefusals = ["cap", "unable"] as const;
export type PlacementRefusal = (typeof placementRefusals)[number];

/** What a placement decided. */
export type PlaceOutcome =
  | {
      readonly kind: "placed";
      readonly purchaseId: string;
      readonly orderIds: readonly string[];
      /** True when this call found the basket already placed (AC-21, AC-65). */
      readonly replay: boolean;
      /** The dates this placement filled (spec 024 AC-24): purged after commit. */
      readonly filled?: readonly FilledDate[];
      /** Spec 010 AC-84 (TASK-419): the ticked lines' orders, saved after commit. */
      readonly saves?: readonly RecipientSave[];
    }
  | { readonly kind: "redirect"; readonly location: string }
  | { readonly kind: "expired" }
  | { readonly kind: "closed" }
  | { readonly kind: "refused"; readonly reason: PlacementRefusal }
  /**
   * Spec 047 §5.2 (AC-14, TASK-447): the applied code no longer applies (ended, disabled, used up,
   * the flag off). Nothing was written but the code's removal from the draft; step 4 shows the old
   * and new totals and the buyer presses again.
   */
  | {
      readonly kind: "discount_changed";
      readonly code: string;
      readonly old: IntegerMoney;
      readonly new: IntegerMoney;
    }
  /**
   * Spec 050 §2.4 (AC-20; TASK-486): with the friend's offer or store credit in play, the total
   * differs from the one step 4 showed. Nothing was written; step 4 names both totals.
   */
  | {
      readonly kind: "reductions_changed";
      readonly old: IntegerMoney;
      readonly new: IntegerMoney;
    }
  /**
   * Spec 013 §14 A-founder-2026-10-25a X.4 (TASK-421), express only: the total the wallet sheet
   * showed is not the basket's payable total, or a line's price moved. Nothing was written.
   */
  | {
      readonly kind: "price_changed";
      readonly old: IntegerMoney;
      readonly new: IntegerMoney;
    }
  /** Express only (X.4): the payer is not a valid buyer. Nothing was written. */
  | { readonly kind: "buyer_invalid" };

/**
 * Spec 013 §14 A-founder-2026-10-25a X.4 (TASK-421): a placement from the express panel. `buyer`
 * is the payer mapped onto step 3's buyer (`null` when it did not pass `BuyerStepSchema`); it is
 * written to the draft under the draft's row lock only after the total checks pass, and every
 * order gets `checkout_channel = 'checkout_express'`.
 */
export interface ExpressPlacement {
  readonly buyer: DraftBuyer | null;
}

/** What a placement is handed; production passes the locale, the token and nothing else. */
export interface PlaceContext {
  readonly locale: string;
  readonly token: string | null;
  readonly now?: () => Date;
  readonly connection?: DraftConnection;
  readonly flags?: CheckoutFlagReader;
  /** Replaces `DEMO_DAILY_ORDER_CAP` (tests: T-27, T-67). */
  readonly dailyCap?: number;
  /** Replaces the `checkout.discount_codes` reader (spec 047; tests). */
  readonly discountFlag?: DiscountFlagReader;
  /**
   * Spec 050 §5.2 (TASK-485): the signed-in buyer's customer id, read by the action from the
   * buyer session; store credit applies only with it, never from a typed email.
   */
  readonly sessionCustomerId?: string | null;
  /** Replaces the `referrals.enabled` reader (spec 050; tests). */
  readonly referralsFlag?: ReferralsFlagReader;
  /** Replaces the `delivery.capacity` reader `place` consults (spec 024; tests). */
  readonly capacityGate?: CapacityGate;
  /** Replaces `invalidate()` for the `delivery:{iso2}` purge of a filled date (spec 024; tests). */
  readonly invalidate?: (tags: readonly string[]) => Promise<unknown>;
  /**
   * Spec 023 §5.2 (TASK-491): the request's analytics context (consent snapshot, GA ids), read by
   * the action from the request cookies. Given, each placed `test` or `live` order gets its
   * `order_analytics` row after the placement commits; a failure there never fails the order.
   */
  readonly analytics?: AnalyticsContext;
  /** Spec 013 X.4 (TASK-421): set by `payExpress` only. */
  readonly express?: ExpressPlacement;
  /** Spec 010 §14 A-founder-2026-10-22b (TASK-419): the buyer account, read by the route group. */
  readonly access?: CheckoutAccess;
}

/** One ticked line's order, whose recipient becomes a saved recipient after commit (AC-84). */
export interface RecipientSave {
  readonly position: number;
  readonly orderId: string;
  /** Why nothing may be saved for it: the session ended, or `account.recipients` is off. */
  readonly refused?: "session" | "flag_off";
}

/** The step 3 form: the total the review displayed. */
export const PlaceOrderFormSchema = z
  .object({
    seenTotalMinor: z
      .string()
      .regex(/^\d{1,15}$/u)
      .transform(Number),
    seenCurrency: MoneySchema.shape.currency,
  })
  .strict();

/** Place-to-routed above this logs a warning (§11). */
export const PLACE_WARN_MS = 2000;

/** One Sentry warning per UTC day when the cap is reached (§11). */
let capReportedOn: string | null = null;

/** A refusal raised inside the savepoint, so everything written is rolled back. */
class PlacementRefused extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = "PlacementRefused";
    this.code = code;
  }
}

const IdRow = z.object({ id: z.uuid() });
const CountRow = z.object({ count: z.coerce.number().int().nonnegative() });

async function idOf(
  executor: OrderExecutor,
  query: SQL,
  code: string,
): Promise<string> {
  const [row] = await executor.execute(query);
  if (row === undefined) throw new PlacementRefused(code);
  return IdRow.parse(row).id;
}

/** The UTC calendar day of `now`, as `[start, end)`. */
function utcDay(now: Date): { readonly start: Date; readonly end: Date } {
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  return { start, end: new Date(start.getTime() + 86_400_000) };
}

/** Demo orders created on `now`'s UTC day (AC-27: the cap counts orders, AC-67). */
async function demoOrdersOn(
  executor: OrderExecutor,
  now: Date,
): Promise<number> {
  const { start, end } = utcDay(now);
  // One placement at a time past this point, so two cannot both see room for their lines.
  await executor.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext('checkout.demo_daily_cap'))`,
  );
  const [row] = await executor.execute(sql`
    SELECT count(*)::int AS count FROM "order"
     WHERE mode = 'demo'
       AND created_at >= ${start.toISOString()}::timestamptz
       AND created_at <  ${end.toISOString()}::timestamptz`);
  return CountRow.parse(row).count;
}

/** The recipient's address lines, in the format's order, blank ones dropped (at most four). */
export function recipientAddressLines(
  address: Readonly<Record<string, string>>,
): string[] {
  const street = [address["street"], address["houseNumber"]]
    .filter((part): part is string => part !== undefined && part !== "")
    .join(" ");
  return [
    street,
    address["addressLine1"],
    address["addressLine2"],
    address["careOf"],
    address["apartment"],
    address["region"],
  ]
    .filter((line): line is string => line !== undefined && line !== "")
    .slice(0, 4);
}

/** Optional text: absent when blank (a blank card message means no card, §2). */
export function optionalText(value: string): string | undefined {
  return value === "" ? undefined : value;
}

/** One line's order, resolved and written inside the savepoint. */
async function orderInput(
  executor: OrderExecutor,
  draft: Draft,
  line: BasketLine,
  totals: DraftTotals,
  customerId: string,
  discount: AppliedDiscount | null,
  reductions: PlacedReductions | null,
  channel: "checkout" | "checkout_express",
): Promise<Omit<PlaceOrderInput, "purchaseId">> {
  const recipient = line.recipient;
  const card = line.card;
  const buyer = draft.buyer;
  if (
    recipient === null ||
    card === null ||
    buyer === null ||
    line.deliveryDate === null
  ) {
    throw new PlacementRefused("incomplete_line");
  }
  // AC-28: the SKU and every add-on resolve to rows of the seeded tables, or nothing is placed.
  const productId = await idOf(
    executor,
    sql`SELECT id FROM product WHERE sku = ${line.sku}`,
    "product_not_in_database",
  );
  const countryId = await idOf(
    executor,
    sql`SELECT id FROM country WHERE iso2 = ${line.countryIso}`,
    "country_not_in_database",
  );
  const city = recipient.address["city"];
  const lines = recipientAddressLines(recipient.address);
  if (city === undefined || city === "" || lines.length === 0) {
    throw new PlacementRefused("incomplete_address");
  }
  const postcode = optionalText(recipient.address["postcode"] ?? "");
  const deliveryNote = optionalText(recipient.deliveryNote);
  const created = await createRecipient(executor, {
    customerId,
    fullName: recipient.fullName,
    phoneE164: recipient.phone.e164,
    address: {
      lines,
      ...(postcode === undefined ? {} : { postalCode: postcode }),
      city,
      countryId,
      ...(deliveryNote === undefined ? {} : { deliveryNote }),
      placeKind: recipient.placeKind,
    },
  });
  // Spec 047 (TASK-447): this delivery's share of the purchase's discount, line by line, in the
  // order `totals.lines` lists them (the allocation's `index`). Spec 050 (TASK-485): each line
  // also carries its share of the friend's offer and of store credit.
  const codeShares = totals.lines.map(
    (_entry, index) =>
      discount?.allocation.find(
        (share) => share.position === line.position && share.index === index,
      )?.shareMinor ?? 0,
  );
  const shares =
    reductions === null
      ? codeShares
      : totals.lines.map(
          (_entry, index) =>
            reductions.value.lineShares.get(`${line.position}:${index}`) ?? 0,
        );
  const shareMinor = shares.reduce((sum, share) => sum + share, 0);
  const codeMinor = codeShares.reduce((sum, share) => sum + share, 0);
  const referral =
    reductions === null
      ? { friendMinor: 0, creditMinor: 0 }
      : orderTotals(reductions.value.quote, line.position);
  const shareOf = (minor: number) =>
    minor > 0 ? { discountMinor: minor } : {};
  const share = (index: number) => shareOf(shares[index] ?? 0);
  const orderLines: PlaceOrderInput["lines"] = [];
  for (const [index, entry] of totals.lines.entries()) {
    if (entry.kind === "product") {
      // Spec 024 AC-8 (TASK-540): the date's fee is its own line, cut from the signed amount.
      const bouquet = splitDateSurcharge({
        grossMinor: entry.amount.amountMinor,
        surchargeMinor: entry.dateSurcharge?.amount.amountMinor ?? 0,
        shareMinor: shares[index] ?? 0,
        currency: entry.amount.currency,
      });
      orderLines.push({
        kind: "product",
        productId,
        tierKey: entry.tierKey,
        qty: 1,
        unitRetailMinor: bouquet.product.retailMinor,
        vatRateBp: entry.vatRateBp,
        ...shareOf(bouquet.product.shareMinor),
      });
      if (bouquet.surcharge !== null) {
        orderLines.push({
          kind: "surcharge",
          qty: 1,
          unitRetailMinor: bouquet.surcharge.retailMinor,
          vatRateBp: entry.vatRateBp,
          ...shareOf(bouquet.surcharge.shareMinor),
        });
      }
    } else {
      const addonId = await idOf(
        executor,
        sql`SELECT id FROM addon WHERE key = ${entry.addonKey}`,
        "addon_not_in_database",
      );
      orderLines.push({
        kind: "addon",
        addonId,
        qty: 1,
        unitRetailMinor: entry.amount.amountMinor,
        vatRateBp: entry.vatRateBp,
        ...share(index),
      });
    }
  }
  const cardMessage = optionalText(card.cardMessage);
  const signAs = optionalText(card.signAs);
  const converted = totals.base.currency !== totals.total.currency;
  const baseShareMinor =
    shareMinor === 0
      ? 0
      : toBaseMinor(shareMinor, converted ? totals.ratePpm : null);
  // VAT on what is paid, rate by rate (spec 047 §2 "Money"); unchanged when no share.
  const vat =
    shareMinor === 0
      ? totals.vat
      : vatBreakdown(
          totals.lines.map((entry, index) =>
            VatLineSchema.parse({
              rateBp: entry.vatRateBp,
              grossMinor: entry.amount.amountMinor - (shares[index] ?? 0),
              currency: entry.amount.currency,
            }),
          ),
        );
  return {
    mode: draft.mode,
    localeCode: draft.locale,
    customerId,
    recipientId: created.recipientId,
    destinationCountryId: countryId,
    ...(postcode === undefined ? {} : { destinationPostcode: postcode }),
    deliveryDate: line.deliveryDate,
    buyerCurrency: totals.total.currency,
    buyerTotalMinor: totals.total.amountMinor - shareMinor,
    ...(converted && totals.ratePpm !== null
      ? { fxRatePpm: totals.ratePpm }
      : {}),
    baseCurrency: totals.base.currency,
    baseTotalMinor: totals.base.amountMinor - baseShareMinor,
    ...(discount === null || codeMinor === 0
      ? {}
      : {
          discount: {
            discountCodeId: discount.codeId,
            codeSnapshot: discount.code,
            kind: discount.kind,
            percentBp: discount.percentBp,
            amountMinor: codeMinor,
            baseAmountMinor: toBaseMinor(
              codeMinor,
              converted ? totals.ratePpm : null,
            ),
            emailKeySha256: emailKey(buyer.email),
          },
        }),
    ...(reductions === null
      ? {}
      : {
          reductions: [
            ...(referral.friendMinor > 0
              ? [
                  {
                    kind: "referral_friend" as const,
                    sourceId: reductions.referralId,
                    amountMinor: referral.friendMinor,
                  },
                ]
              : []),
            ...(referral.creditMinor > 0 && reductions.creditOwnerId !== null
              ? [
                  {
                    kind: "store_credit" as const,
                    sourceId: reductions.creditOwnerId,
                    amountMinor: referral.creditMinor,
                  },
                ]
              : []),
          ],
        }),
    vatBreakdown: vat.map((split) => ({
      rateBp: split.rateBp,
      netMinor: split.netMinor,
      vatMinor: split.vatMinor,
      grossMinor: split.grossMinor,
    })),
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
      ...(cardMessage === undefined ? {} : { cardMessage }),
      ...(signAs === undefined ? {} : { signAs }),
    },
    lines: orderLines,
    checkoutChannel: channel,
  };
}

/** The basket's referral reductions at placement, with the ids their rows are written under. */
interface PlacedReductions {
  readonly value: DraftReductions;
  /** The id the friend's referral row gets, the `order_reduction` source of the offer. */
  readonly referralId: string;
  /** The signed-in buyer whose store credit is spent, the source of the credit reduction. */
  readonly creditOwnerId: string | null;
}

const SAVEPOINT = "checkout_place";

/** The decision and the writes, inside the caller's transaction (the file header). */
async function placeWith(
  executor: OrderExecutor,
  context: PlaceContext,
  locale: LocaleCode,
  seen: { readonly amountMinor: number; readonly currency: string } | null,
  now: Date,
): Promise<PlaceOutcome> {
  const lookup = await loadDraftForUpdate(executor, context.token, now);
  if (lookup.status !== "active") return { kind: "expired" };
  const express = context.express;
  // Express (X.4): every check below reads the payer as the saved buyer; nothing is written
  // until the totals match.
  const loaded: Draft =
    express === undefined
      ? lookup.draft
      : {
          ...lookup.draft,
          buyer: express.buyer ?? lookup.draft.buyer,
          buyerSaved: true,
        };
  // AC-81: while a session counts (`test` or `live`, `account` on), every order's buyer email is
  // the account's and its customer is the session's; without one, the guest path below.
  const signedIn = signedInFor(context.access, loaded.mode);
  const draft: Draft =
    signedIn === null || loaded.buyer === null
      ? loaded
      : {
          ...loaded,
          buyer: { ...loaded.buyer, email: signedIn.profile.email },
        };
  if (draft.purchaseId !== null) {
    return {
      kind: "placed",
      purchaseId: draft.purchaseId,
      orderIds: draft.lines.flatMap((line) =>
        line.orderId === null ? [] : [line.orderId],
      ),
      replay: true,
    };
  }
  if (draft.lines.length === 0) {
    return { kind: "redirect", location: basketPath(locale) };
  }

  const assessed = await assessBasket(draft, {
    locale,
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
  const unavailable = assessed.lines.find(
    (entry) => entry.availability.status === "unavailable",
  );
  if (unavailable !== undefined) {
    if (
      assessed.lines.every(
        (entry) =>
          entry.availability.status === "unavailable" &&
          entry.availability.reason === "closed",
      )
    ) {
      return { kind: "closed" };
    }
    return { kind: "redirect", location: basketPath(locale) };
  }
  const gone = assessed.lines.find(
    (entry) => entry.availability.status === "date_gone",
  );
  if (gone !== undefined) {
    logger.info(
      { draft_id: draft.id, position: gone.line.position, code: "date_gone" },
      "checkout.place_refused",
    );
    return {
      kind: "redirect",
      location: stepPath(locale, "recipient", gone.line.position),
    };
  }
  const noticed = assessed.lines.find((entry) => entry.notice !== null);
  if (express !== undefined && assessed.notice !== null) {
    return {
      kind: "price_changed",
      old: IntegerMoneySchema.parse(assessed.notice.previous),
      new: IntegerMoneySchema.parse(assessed.notice.current),
    };
  }
  if (noticed !== undefined) {
    return {
      kind: "redirect",
      location: stepPath(locale, "recipient", noticed.line.position),
    };
  }
  const total = assessed.total;
  if (total === null || !assessed.placeable) {
    return { kind: "refused", reason: "unable" };
  }

  // Spec 047 §5.2 (AC-14, AC-15; TASK-447): the applied code again, under its row lock, in this
  // transaction. A refusal writes nothing but the code's removal from the draft; the buyer sees
  // the new total and presses again. Only when the review already showed the undiscounted total
  // (the page was drawn after the code stopped applying) does the placement go on without it.
  let discount: AppliedDiscount | null = null;
  const deliveries = await pricedDeliveries(assessed.lines, locale, now);
  if (draft.discountCodeId !== null) {
    const on = await discountCodesOn(
      draft.lines.map((line) => line.countryIso),
      discountFlagOf(context),
    );
    const result = await draftDiscountOf(executor, draft, deliveries, now, on);
    if (on && result?.kind === "applied") {
      discount = result.discount;
    } else {
      await saveDraftDiscount(draft.id, null, now, { executor });
      logger.info(
        {
          draft_id: draft.id,
          discount_code_id: draft.discountCodeId,
          reason:
            on && result?.kind === "refused" ? result.refusal.reason : "closed",
        },
        "checkout.discount_changed_at_placement",
      );
      const sawUndiscounted =
        seen !== null &&
        seen.amountMinor === total.amountMinor &&
        seen.currency === total.currency;
      if (!sawUndiscounted) {
        const code =
          result?.kind === "applied" ? result.discount.code : result?.code;
        return {
          kind: "discount_changed",
          code: code ?? "",
          old:
            seen === null || seen.currency !== total.currency
              ? total
              : IntegerMoneySchema.parse({
                  amountMinor: seen.amountMinor,
                  currency: total.currency,
                }),
          new: total,
        };
      }
    }
  }
  // Spec 050 §5.2 (TASK-485): the friend's offer and store credit again, under the code's and the
  // credit's row locks. Anything changed since step 4 (the programme off, the code disabled, a
  // setting changed, credit spent or expired) gives another total, so nothing is written below.
  const reduced = await draftReductionsOf({
    executor,
    draft,
    deliveries,
    discount,
    sessionCustomerId: context.sessionCustomerId ?? null,
    now,
    lock: true,
    referralsFlag: referralsFlagOf(context),
  });
  if (reduced !== null) discount = reduced.discount;
  const reductions: PlacedReductions | null =
    reduced === null
      ? null
      : {
          value: reduced,
          referralId: randomUUID(),
          creditOwnerId: context.sessionCustomerId ?? null,
        };
  const payable = reduced?.total ?? discount?.total ?? total;
  if (
    express !== undefined &&
    (seen === null ||
      seen.amountMinor !== payable.amountMinor ||
      seen.currency !== payable.currency)
  ) {
    return {
      kind: "price_changed",
      old: IntegerMoneySchema.parse(seen ?? payable),
      new: payable,
    };
  }
  if (express?.buyer === null) return { kind: "buyer_invalid" };
  if (
    seen === null ||
    seen.amountMinor !== payable.amountMinor ||
    seen.currency !== payable.currency
  ) {
    if (
      reduced !== null &&
      seen !== null &&
      seen.currency === payable.currency
    ) {
      return {
        kind: "reductions_changed",
        old: IntegerMoneySchema.parse(seen),
        new: payable,
      };
    }
    // The review showed another total (a line changed in another tab): show it again.
    return { kind: "redirect", location: stepPath(locale, "review") };
  }

  const step = paymentStepFor(draft.mode);
  if (step === null) {
    logger.info(
      { draft_id: draft.id, mode: draft.mode, code: "no_payment_step" },
      "checkout.closed",
    );
    return { kind: "closed" };
  }

  if (draft.mode === "demo") {
    const cap = context.dailyCap ?? DEMO_DAILY_ORDER_CAP;
    const today = await demoOrdersOn(executor, now);
    if (today + draft.lines.length > cap) {
      const day = utcDay(now).start.toISOString().slice(0, 10);
      logger.warn(
        { draft_id: draft.id, order_count: draft.lines.length, code: "cap" },
        "checkout.demo_cap_reached",
      );
      if (capReportedOn !== day) {
        capReportedOn = day;
        captureWarning("checkout.demo_cap_reached", { cap });
      }
      return { kind: "refused", reason: "cap" };
    }
  }

  const buyer = draft.buyer;
  if (buyer === null) {
    const first = firstIncompleteScreen({ ...draft, buyerSaved: false });
    return {
      kind: "redirect",
      location: stepPath(locale, first.step, first.line),
    };
  }

  await executor.execute(sql.raw(`SAVEPOINT ${SAVEPOINT}`));
  try {
    // Express (X.4): the payer becomes the draft's buyer under the row lock `loadDraftForUpdate`
    // took, inside the savepoint, so a refused placement leaves the draft as it was.
    if (
      express !== undefined &&
      !(await saveDraft(draft.id, { buyer, buyerSaved: true }, now, {
        executor,
      }))
    ) {
      throw new PlacementRefused("draft_changed");
    }
    const customerId =
      signedIn?.customerId ??
      (
        await upsertGuestCustomer(executor, {
          email: buyer.email,
          name: buyer.buyerName,
          ...(buyer.buyerPhone === null ? {} : { phoneE164: buyer.buyerPhone }),
          countryIso2: buyer.residenceCountry,
        })
      ).customerId;
    const orders: Omit<PlaceOrderInput, "purchaseId">[] = [];
    for (const line of draft.lines) {
      const totals = await lineTotals(line, locale, now);
      if (totals === null) throw new PlacementRefused("no_price");
      orders.push(
        await orderInput(
          executor,
          draft,
          line,
          totals,
          customerId,
          discount,
          reductions,
          express === undefined ? "checkout" : "checkout_express",
        ),
      );
    }
    const { purchaseId, orderIds, filled } = await orderService.placePurchase(
      {
        mode: draft.mode,
        buyerCurrency: payable.currency as CurrencyCode,
        totalMinor: payable.amountMinor,
        localeCode: draft.locale,
        customerId,
        orders,
      },
      {
        executor,
        ...(context.capacityGate === undefined
          ? {}
          : { capacityGate: context.capacityGate }),
      },
    );
    if (reductions !== null && draft.mode !== "demo") {
      await commitReferralReductions(executor, {
        quote: reductions.value.quote,
        mode: draft.mode,
        currency: payable.currency,
        purchaseId,
        buyerCustomerId: customerId,
        referralId: reductions.referralId,
        orders: draft.lines.map((line, index) => ({
          orderKey: line.position,
          orderId: orderIds[index] ?? "",
        })),
        recipients: draft.lines.flatMap((line) =>
          line.recipient === null
            ? []
            : [
                {
                  phoneE164: line.recipient.phone.e164,
                  postcode: line.recipient.address["postcode"] ?? null,
                  firstLine:
                    recipientAddressLines(line.recipient.address)[0] ?? "",
                },
              ],
        ),
      });
    }
    await step.authorise({ executor, purchaseId, orderIds });
    if (draft.mode === "demo") {
      for (const orderId of orderIds) {
        await orderService.demoRoute(orderId, { executor });
      }
      logger.info(
        { purchase_id: purchaseId, order_count: orderIds.length },
        "orders.demo_routed",
      );
    }
    const marked = await markDraftPlaced(
      executor,
      draft.id,
      purchaseId,
      draft.lines.map((line, index) => ({
        position: line.position,
        orderId: orderIds[index] ?? "",
      })),
      now,
    );
    if (!marked) throw new PlacementRefused("draft_already_placed");
    // Spec 034 §5.2 "Placement" (AC-22, AC-23): a pending reminder stops; a live purchase from a
    // reminded or restored basket is recorded as recovered. Reminder rows only, never an order.
    await cancelPendingForDraft(executor, draft.id);
    await attributeRecovery(executor, {
      draftId: draft.id,
      purchaseId,
      mode: draft.mode,
      now,
    });
    await executor.execute(sql.raw(`RELEASE SAVEPOINT ${SAVEPOINT}`));
    const saves = recipientSaves(draft, context.access, orderIds);
    return {
      kind: "placed",
      purchaseId,
      orderIds,
      replay: false,
      ...(filled === undefined ? {} : { filled }),
      ...(saves.length === 0 ? {} : { saves }),
    };
  } catch (error) {
    await executor.execute(sql.raw(`ROLLBACK TO SAVEPOINT ${SAVEPOINT}`));
    await executor.execute(sql.raw(`RELEASE SAVEPOINT ${SAVEPOINT}`));
    // Spec 050 (AC-20, AC-21, AC-36): another placement took the friend's offer or the credit
    // first. Nothing was written; step 4 shows the total as it now is.
    if (
      error instanceof ReferralChangedError ||
      error instanceof CreditChangedError
    ) {
      logger.info(
        { draft_id: draft.id, code: error.code },
        "checkout.reductions_changed_at_placement",
      );
      return { kind: "redirect", location: stepPath(locale, "review") };
    }
    // Spec 024 §5.2 (AC-20): another buyer took the date's last slot. Nothing was written and no
    // payment exists; the line's step 1 shows the date as fully booked and the next one.
    const full = fullDateLine(draft, error);
    if (full !== undefined) {
      logger.info(
        { iso2: full.countryIso, date: full.deliveryDate, step: "placement" },
        "checkout.date_full_refused",
      );
      return {
        kind: "redirect",
        location: stepPath(locale, "recipient", full.position),
      };
    }
    const code =
      error instanceof PlacementRefused
        ? error.code
        : isOrderEngineError(error)
          ? error.code
          : "place_failed";
    logger.error(
      { draft_id: draft.id, mode: draft.mode, code },
      "checkout.place_refused",
    );
    return { kind: "refused", reason: "unable" };
  }
}

/** The line whose date a `DATE_FULLY_BOOKED` refusal names, when `error` is one. */
function fullDateLine(draft: Draft, error: unknown): BasketLine | undefined {
  if (!isOrderEngineError(error, "DATE_FULLY_BOOKED")) return undefined;
  const date = error.detail.deliveryDate;
  return (
    draft.lines.find((line) => line.deliveryDate === date) ?? draft.lines[0]
  );
}

/**
 * Spec 024 §5.4 (AC-24): a placement that took a date's last slot purges its destination's
 * `delivery:{iso2}` once, after commit, so cached pages stop offering the date. A placement that
 * leaves a slot purges nothing. A failed purge never fails the order: the 300 s window holds.
 */
async function purgeFilled(
  filled: readonly FilledDate[],
  invalidate: ((tags: readonly string[]) => Promise<unknown>) | undefined,
): Promise<void> {
  const tags = [...new Set(filled.map((day) => `delivery:${day.countryIso}`))];
  if (tags.length === 0) return;
  try {
    const run = invalidate ?? (await import("@/lib/cache")).invalidate;
    await run(tags);
  } catch (error) {
    logger.warn(
      { error_class: error instanceof Error ? error.name : "unknown" },
      "checkout.delivery_purge_failed",
    );
  }
}

/**
 * The lines whose ticked box becomes a saved recipient (item 7): a place kind that may be saved,
 * and, to be saved, a session that still counts with `account.recipients` on. Lines and orders
 * pair by index.
 */
function recipientSaves(
  draft: Draft,
  access: CheckoutAccess | undefined,
  orderIds: readonly string[],
): RecipientSave[] {
  const refused =
    recipientsFor(access, draft.mode) !== null
      ? undefined
      : signedInFor(access, draft.mode) === null
        ? ("session" as const)
        : ("flag_off" as const);
  return draft.lines.flatMap((line, index) => {
    const orderId = orderIds[index];
    const recipient = line.recipient;
    return orderId !== undefined &&
      recipient?.saveForNextTime === true &&
      recipient.fromSaved !== true &&
      !isUnsaveablePlaceKind(recipient.placeKind)
      ? [
          {
            position: line.position,
            orderId,
            ...(refused === undefined ? {} : { refused }),
          },
        ]
      : [];
  });
}

/**
 * After the purchase commits (item 7, AC-84): one `saveRecipient` per ticked line. A refusal or a
 * failure writes nothing, logs `checkout.recipient_save_skipped` with its reason, and never
 * changes the purchase, its orders or the way to the confirmation.
 */
async function saveTickedRecipients(
  purchaseId: string,
  saves: readonly RecipientSave[],
  access: CheckoutAccess | undefined,
): Promise<void> {
  for (const save of saves) {
    let reason: string;
    try {
      const outcome =
        save.refused ??
        (access?.saveRecipient === undefined
          ? "session"
          : await access.saveRecipient(save.orderId));
      if (outcome === "saved") continue;
      reason = outcome;
    } catch {
      reason = "error";
    }
    logger.info(
      { purchase_id: purchaseId, position: save.position, reason },
      "checkout.recipient_save_skipped",
    );
  }
}

/** Places the basket the cookie names (the file header). Never throws for a buyer's input. */
export async function placeBasket(
  context: PlaceContext,
  seen: { readonly amountMinor: number; readonly currency: string } | null,
): Promise<PlaceOutcome> {
  if (!isLocaleCode(context.locale)) return { kind: "expired" };
  const locale = context.locale;
  const now = (context.now ?? (() => new Date()))();
  const started = Date.now();
  const outcome = await withDraftConnection(context.connection, (executor) =>
    placeWith(executor, context, locale, seen, now),
  );
  if (outcome.kind === "placed" && outcome.filled !== undefined) {
    await purgeFilled(outcome.filled, context.invalidate);
  }
  if (outcome.kind === "placed" && outcome.saves !== undefined) {
    await saveTickedRecipients(
      outcome.purchaseId,
      outcome.saves,
      context.access,
    );
  }
  if (
    outcome.kind === "placed" &&
    !outcome.replay &&
    context.analytics !== undefined
  ) {
    const analytics = context.analytics;
    try {
      await withDraftConnection(context.connection, (executor) =>
        recordOrderContext(outcome.orderIds, analytics, { executor }),
      );
    } catch (error) {
      logger.warn(
        { error_class: error instanceof Error ? error.name : "unknown" },
        "analytics.context_failed",
      );
    }
  }
  if (outcome.kind === "placed" && !outcome.replay) {
    const durationMs = Date.now() - started;
    logger.info(
      {
        purchase_id: outcome.purchaseId,
        order_count: outcome.orderIds.length,
        duration_ms: durationMs,
      },
      "checkout.placed",
    );
    if (durationMs > PLACE_WARN_MS) {
      logger.warn(
        { purchase_id: outcome.purchaseId, duration_ms: durationMs },
        "checkout.place_slow",
      );
    }
  }
  return outcome;
}

/** `placeOrderAction`'s contract without Next (`actions.ts` wraps it). */
export async function runPlaceOrder(
  context: PlaceContext,
  form: FormData,
): Promise<StepOutcome> {
  if (!isLocaleCode(context.locale)) {
    return { kind: "render", state: { status: "expired" } };
  }
  const locale = context.locale;
  const values = formValues(form);
  const parsed = PlaceOrderFormSchema.safeParse({
    seenTotalMinor: values["seenTotalMinor"],
    seenCurrency: values["seenCurrency"],
  });
  const outcome = await placeBasket(
    context,
    parsed.success
      ? {
          amountMinor: parsed.data.seenTotalMinor,
          currency: parsed.data.seenCurrency,
        }
      : null,
  );
  switch (outcome.kind) {
    case "placed":
      return {
        kind: "redirect",
        location: `/${locale}/checkout/done`,
        basketCount: 0,
      };
    case "redirect":
      return { kind: "redirect", location: outcome.location };
    case "expired":
      return { kind: "render", state: { status: "expired" } };
    case "closed":
      return { kind: "render", state: { status: "closed" } };
    case "refused":
      return {
        kind: "render",
        state: { status: "refused", reason: outcome.reason },
      };
    case "discount_changed":
      return {
        kind: "render",
        state: {
          status: "discount_changed",
          code: outcome.code,
          old: outcome.old,
          new: outcome.new,
        },
      };
    case "reductions_changed":
      return {
        kind: "render",
        state: {
          status: "reductions_changed",
          old: outcome.old,
          new: outcome.new,
        },
      };
    case "price_changed":
    case "buyer_invalid":
      // Express answers only (`context.express`); step 4's form never sets it.
      return { kind: "redirect", location: stepPath(locale, "review") };
  }
}
