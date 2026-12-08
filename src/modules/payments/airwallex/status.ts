/**
 * Airwallex statuses to ours (spec 014 §5.2 "Status mapping", AC-8; TASK-500).
 *
 * One exhaustive table per object, for the pinned version's words only. An unlisted value throws
 * `UnknownProviderStatus`, never a silent default: the webhook job then ends `failed` (AC-8's
 * integration half, TASK-501).
 */
import type {
  ProviderDisputeStatus,
  ProviderIntentStatus,
  ProviderRefundStatus,
} from "../provider.ts";

/** A provider status no table row covers. A bug or an unannounced API change: it throws. */
export class UnknownProviderStatus extends Error {
  readonly status: string;
  constructor(kind: string, status: string) {
    super(`Airwallex ${kind} status ${status} has no row in status.ts`);
    this.name = "UnknownProviderStatus";
    this.status = status;
  }
}

export const AIRWALLEX_INTENT_STATUSES = {
  REQUIRES_PAYMENT_METHOD: "requires_payment_method",
  REQUIRES_CUSTOMER_ACTION: "requires_action",
  PENDING: "processing",
  REQUIRES_CAPTURE: "requires_capture",
  SUCCEEDED: "succeeded",
  CANCELLED: "canceled",
} as const satisfies Readonly<Record<string, ProviderIntentStatus>>;

export const AIRWALLEX_REFUND_STATUSES = {
  RECEIVED: "pending",
  ACCEPTED: "pending",
  SETTLED: "succeeded",
  FAILED: "failed",
} as const satisfies Readonly<Record<string, ProviderRefundStatus>>;

/**
 * Dispute statuses of the pinned version onto spec 013's four: every state still waiting on a
 * decision is `open`; `WON` and `REVERSED` (the issuer withdrew) are `won`; `LOST` and `ACCEPTED`
 * (we accepted the chargeback) are `lost`; `EXPIRED` (an inquiry left to lapse) is `closed`.
 */
export const AIRWALLEX_DISPUTE_STATUSES = {
  REQUIRES_RESPONSE: "open",
  CHALLENGED: "open",
  PENDING_DECISION: "open",
  PENDING_CLOSURE: "open",
  WON: "won",
  REVERSED: "won",
  LOST: "lost",
  ACCEPTED: "lost",
  EXPIRED: "closed",
} as const satisfies Readonly<Record<string, ProviderDisputeStatus>>;

function mapped<T extends string>(
  table: Readonly<Record<string, T>>,
  kind: string,
  status: string,
): T {
  if (!Object.hasOwn(table, status)) {
    throw new UnknownProviderStatus(kind, status);
  }
  return table[status] as T;
}

export function intentStatusOf(status: string): ProviderIntentStatus {
  return mapped(AIRWALLEX_INTENT_STATUSES, "intent", status);
}

export function refundStatusOf(status: string): ProviderRefundStatus {
  return mapped(AIRWALLEX_REFUND_STATUSES, "refund", status);
}

export function disputeStatusOf(status: string): ProviderDisputeStatus {
  return mapped(AIRWALLEX_DISPUTE_STATUSES, "dispute", status);
}
