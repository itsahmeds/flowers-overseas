/**
 * The PaymentIntent create parameters (spec 013 §5.2 "`CreateIntentInput` sent to Stripe", AC-7
 * intent-parameter half, AC-1's metadata, T-07; TASK-255).
 *
 *  - `amount` and `currency` from the order, through `toStripeAmount` (AC-9);
 *  - `capture_method: 'automatic'`, and **no** `capture_method` under `payment_method_options`
 *    for any method: nothing is held (the founder's ruling of 2026-10-14, §14);
 *  - `payment_method_types` exactly as `paymentMethodTypesFor()` gave them, never
 *    `automatic_payment_methods`, so the list is ours;
 *  - `payment_method_options.card.request_three_d_secure: 'any'` (§13 Q1);
 *  - `metadata`: exactly the seven non-personal keys of §14 A-founder-2026-10-22 item 3, for
 *    Radar rules (`order_count` a decimal string, `destination_countries` joined by ",");
 *  - `description`: the orders' references in basket order. No `receipt_email` (spec 016 sends our confirmation) and
 *    no `shipping` (recipient data never reaches Stripe, §8, §13 Q4).
 */
import type { CreateIntentInput } from "../provider.ts";
import { toStripeAmount } from "./amount.ts";

/** The seven metadata keys, in Stripe's snake case. Nothing else may be added (AC-1). */
export const INTENT_METADATA_KEYS = [
  "purchase_id",
  "payment_id",
  "order_count",
  "destination_countries",
  "buyer_country_declared",
  "is_first_order",
  "order_mode",
] as const;

export type IntentMetadata = Readonly<
  Record<(typeof INTENT_METADATA_KEYS)[number], string>
>;

/** The metadata sent: an order intent's seven keys, or a plan's (spec 049 §5.2). */
export type SubjectMetadata = Omit<IntentMetadata, "purchase_id"> & {
  readonly purchase_id?: string;
  readonly subject?: "subscription";
  readonly subscription_id?: string;
};

/**
 * The intent metadata sent, shared by every adapter (spec 014 §5.2 sends spec 013's keys to
 * Airwallex unchanged): an order intent's seven keys, or a plan's (spec 049 §5.2).
 */
export function intentMetadataFor(
  input: CreateIntentInput["metadata"],
): SubjectMetadata {
  const metadata: IntentMetadata = {
    purchase_id: input.purchaseId,
    payment_id: input.paymentId,
    order_count: String(input.orderCount),
    destination_countries: input.destinationCountries.join(","),
    buyer_country_declared: input.buyerCountryDeclared,
    is_first_order: input.isFirstOrder ? "true" : "false",
    order_mode: input.orderMode,
  };
  // Spec 049 §5.2 (TASK-481): a plan's intent names its subject and its plan, never a purchase.
  const { purchase_id: purchaseId, ...common } = metadata;
  return input.subject === "subscription"
    ? {
        ...common,
        subject: "subscription" as const,
        subscription_id: input.subscriptionId ?? "",
      }
    : { purchase_id: purchaseId, ...common };
}

export function stripeCreateIntentParams(input: CreateIntentInput) {
  const keyed = intentMetadataFor(input.metadata);
  return {
    amount: toStripeAmount(input.amount),
    currency: input.amount.currency.toLowerCase(),
    capture_method: "automatic",
    payment_method_types: [...input.methodTypes],
    payment_method_options: { card: { request_three_d_secure: "any" } },
    metadata: keyed,
    description: input.description,
  } as const;
}

/** Exactly what is sent, field by field (AC-7). */
export type StripeCreateIntentParams = ReturnType<
  typeof stripeCreateIntentParams
>;

type FormValue =
  | string
  | number
  | boolean
  | readonly FormValue[]
  | { readonly [key: string]: FormValue };

/** Stripe's form encoding: `a[b][0]=c`. Keys keep their insertion order. */
export function toStripeForm(params: {
  readonly [key: string]: FormValue;
}): URLSearchParams {
  const form = new URLSearchParams();
  const visit = (prefix: string, value: FormValue): void => {
    if (Array.isArray(value)) {
      (value as readonly FormValue[]).forEach((item, index) => {
        visit(`${prefix}[${String(index)}]`, item);
      });
    } else if (typeof value === "object") {
      for (const [key, item] of Object.entries(value)) {
        visit(prefix === "" ? key : `${prefix}[${key}]`, item);
      }
    } else {
      form.append(prefix, String(value));
    }
  };
  visit("", params);
  return form;
}
