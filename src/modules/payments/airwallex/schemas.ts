/**
 * Zod schemas over the Airwallex responses and webhook events the adapter reads (spec 014 §5.2;
 * TASK-500), for the pinned version (`version.ts`). Only the fields read are declared; unknown
 * fields pass through unread. A response that does not parse is a bug at the pinned version: the
 * adapter throws `AirwallexResponseInvalid`.
 */
import { z } from "zod";

/** `2026-10-20T09:30:00+0000` (Airwallex's offset has no colon) or any ISO-8601 instant. */
export const AirwallexInstantSchema = z
  .string()
  .transform((text, context) => {
    const date = new Date(text.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
    if (Number.isNaN(date.getTime())) {
      context.addIssue({ code: "custom", message: "not an instant" });
      return z.NEVER;
    }
    return date;
  });

export const AirwallexLoginSchema = z.object({
  token: z.string().min(1),
  expires_at: AirwallexInstantSchema,
});

export const AirwallexErrorSchema = z.object({
  code: z.string(),
});

const AirwallexCardSchema = z.object({
  brand: z.string().nullish(),
  last4: z.string().nullish(),
  fingerprint: z.string().nullish(),
  issuer_country_code: z.string().nullish(),
});

export const AirwallexAttemptSchema = z.object({
  id: z.string().min(1),
  status: z.string(),
  failure_code: z.string().nullish(),
  payment_method: z
    .object({
      type: z.string().nullish(),
      card: AirwallexCardSchema.nullish(),
    })
    .nullish(),
  authentication_data: z
    .object({
      fraud_data: z
        .object({
          risk_level: z.string().nullish(),
          score: z.union([z.string(), z.number()]).nullish(),
        })
        .nullish(),
    })
    .nullish(),
});
export type AirwallexAttempt = z.infer<typeof AirwallexAttemptSchema>;

export const AirwallexIntentSchema = z.object({
  id: z.string().min(1),
  request_id: z.string().nullish(),
  amount: z.number(),
  currency: z.string().length(3),
  merchant_order_id: z.string().nullish(),
  status: z.string(),
  client_secret: z.string().nullish(),
  latest_payment_attempt: AirwallexAttemptSchema.nullish(),
  created_at: AirwallexInstantSchema,
  updated_at: AirwallexInstantSchema,
});
export type AirwallexIntent = z.infer<typeof AirwallexIntentSchema>;

export const AirwallexRefundSchema = z.object({
  id: z.string().min(1),
  request_id: z.string().nullish(),
  payment_intent_id: z.string().min(1),
  payment_attempt_id: z.string().nullish(),
  amount: z.number(),
  currency: z.string().length(3),
  status: z.string(),
  metadata: z.record(z.string(), z.unknown()).nullish(),
  failure_details: z.object({ code: z.string().nullish() }).nullish(),
  created_at: AirwallexInstantSchema,
  updated_at: AirwallexInstantSchema,
});
export type AirwallexRefund = z.infer<typeof AirwallexRefundSchema>;

export const AirwallexDisputeSchema = z.object({
  id: z.string().min(1),
  payment_intent_id: z.string().min(1),
  amount: z.number(),
  currency: z.string().length(3),
  status: z.string(),
  reason: z.object({ type: z.string() }),
  due_at: AirwallexInstantSchema.nullish(),
  created_at: AirwallexInstantSchema,
});
export type AirwallexDispute = z.infer<typeof AirwallexDisputeSchema>;

export const AirwallexFinancialTransactionSchema = z.object({
  id: z.string().min(1),
  amount: z.number(),
  fee: z.number(),
  net: z.number(),
  currency: z.string().length(3),
  source_id: z.string().min(1),
  transaction_type: z.string(),
  client_rate: z.number().nullish(),
  settled_at: AirwallexInstantSchema.nullish(),
  estimated_settled_at: AirwallexInstantSchema.nullish(),
  created_at: AirwallexInstantSchema,
});
export type AirwallexFinancialTransaction = z.infer<
  typeof AirwallexFinancialTransactionSchema
>;

/** Airwallex's paged list: `items` and `has_more`. */
export function airwallexListSchema<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), has_more: z.boolean() });
}

/**
 * A webhook event, reduced to what normalising reads. A payment attempt's event names its intent
 * through `payment_intent_id`.
 */
export const AirwallexEventSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  created_at: AirwallexInstantSchema,
  data: z.object({
    object: z.object({
      id: z.string().min(1),
      payment_intent_id: z.string().nullish(),
    }),
  }),
});
export type AirwallexEvent = z.infer<typeof AirwallexEventSchema>;
