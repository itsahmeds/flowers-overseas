/**
 * Monthly flowers' boundary schemas (spec 049 §5.2 `schemas.ts`; TASK-481): what placement hands
 * `subscriptionService.create`, the plan's events and their versioned payloads.
 *
 * No payload has a key for a name, an email, a phone, an address, a card message or a token
 * (spec 049 §8 "Logs and PII"): those live only in the plan's snapshots.
 */
import { z } from "zod";

import { PLAN_LENGTHS } from "@/config/plans";
import {
  BuyerSnapshotSchema,
  RecipientSnapshotSchema,
  VatSplitSchema,
} from "@/modules/orders";

/** The plan's transition events (the four `subscription_transition` rows). */
export const SUBSCRIPTION_TRANSITION_EVENTS = [
  "subscription.paid",
  "subscription.expired",
  "subscription.completed",
  "subscription.cancelled",
] as const;
export type SubscriptionTransitionEvent =
  (typeof SUBSCRIPTION_TRANSITION_EVENTS)[number];

/** The status-preserving facts about a plan's deliveries. */
export const DELIVERY_EVENTS = [
  "delivery.materialised",
  "delivery.rescheduled",
  "delivery.cancelled",
  "delivery.refunded",
] as const;
export type DeliveryEvent = (typeof DELIVERY_EVENTS)[number];

export type SubscriptionEventType = SubscriptionTransitionEvent | DeliveryEvent;

const Id = z.uuid();
const IsoDate = z.iso.date();
const Minor = z.number().int().nonnegative();

/** Each event's v1 payload, `.strict()` and free of personal data. */
export const SubscriptionEventSchemas = {
  "subscription.paid": z.object({ payment_id: Id }).strict(),
  "subscription.expired": z.object({}).strict(),
  "subscription.completed": z.object({}).strict(),
  "subscription.cancelled": z
    .object({
      deliveries_cancelled: z.number().int().min(0).max(12),
      refunded_minor: Minor,
      currency_code: z.string().regex(/^[A-Z]{3}$/),
    })
    .strict(),
  "delivery.materialised": z
    .object({
      delivery_id: Id,
      order_id: Id,
      seq: z.number().int().min(1).max(12),
    })
    .strict(),
  "delivery.rescheduled": z
    .object({ delivery_id: Id, from_date: IsoDate, to_date: IsoDate })
    .strict(),
  "delivery.cancelled": z.object({ delivery_id: Id }).strict(),
  "delivery.refunded": z
    .object({
      delivery_ids: z.array(Id).min(1).max(12),
      refund_id: Id,
      amount_minor: Minor,
    })
    .strict(),
} as const satisfies Record<SubscriptionEventType, z.ZodType>;

/** The card printed on every delivery (spec 049 §13 Q6). Never logged. */
export const PlanCardSchema = z
  .object({
    cardMessage: z.string().max(800).optional(),
    signAs: z.string().max(160).optional(),
  })
  .strict();

/** The plan's recipient: the order's recipient snapshot without the card. Never logged. */
export const PlanRecipientSchema = RecipientSnapshotSchema.omit({
  cardMessage: true,
  signAs: true,
});

/** The FX facts each delivery's order needs (spec 005's base price and rate). */
export const FxSnapshotSchema = z
  .object({
    baseCurrency: z.string().regex(/^[A-Z]{3}$/),
    basePerDeliveryMinor: z.number().int().positive(),
    ratePpm: z.number().int().positive().optional(),
    fxAsOf: IsoDate.optional(),
  })
  .strict();

/**
 * What placement hands `subscriptionService.create` (spec 049 §2 "Placement"): the draft it
 * comes from (one draft, at most one plan), every party and the price, already checked by the
 * checkout. The dates are computed here from `firstDate`, never taken from a request.
 */
export const PlanCreateInputSchema = z
  .object({
    draftId: Id,
    mode: z.enum(["test", "live"]),
    localeCode: z.string().regex(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/),
    countryIso: z.string().regex(/^[A-Z]{2}$/),
    productId: Id,
    tierKey: z.string().min(1),
    deliveries: z.union(PLAN_LENGTHS.map((length) => z.literal(length))),
    firstDate: IsoDate,
    perDeliveryMinor: z.number().int().positive(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    discountBp: z.number().int().min(0).max(5_000),
    vatPerDelivery: z.array(VatSplitSchema).min(1),
    fx: FxSnapshotSchema,
    customerId: Id,
    recipientId: Id,
    buyerSnapshot: BuyerSnapshotSchema,
    recipientSnapshot: PlanRecipientSchema,
    card: PlanCardSchema,
    termsVersion: z.string().min(1).max(40).optional(),
  })
  .strict()
  .refine(
    (input) => (input.mode === "live") === (input.termsVersion !== undefined),
    {
      error:
        "terms_version is written for a live plan only, and always for one",
      path: ["termsVersion"],
    },
  )
  .refine(
    (input) =>
      input.vatPerDelivery.reduce((sum, split) => sum + split.grossMinor, 0) ===
      input.perDeliveryMinor,
    {
      error: "each delivery's VAT breakdown adds up to its price (AC-28)",
      path: ["vatPerDelivery"],
    },
  );
export type PlanCreateInput = z.input<typeof PlanCreateInputSchema>;

/** The plan cancel step (spec 049 §5.2 `cancelPlan(id, actor, step)`). */
export const PlanCancelStepSchema = z.enum(["review", "confirm"]);
