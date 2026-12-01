/**
 * Airwallex webhook verification and normalisation (spec 014 §5.2 `verifyAndParseWebhook`,
 * AC-12 verify half; TASK-500). The route and the inbox are TASK-501's.
 *
 * `x-timestamp` is Unix **milliseconds**; `x-signature` is the hex HMAC-SHA256 of the timestamp
 * text followed directly by the raw body, under the environment's webhook secret. The raw body is
 * verified before any parse, in constant time with the lengths checked first; then the timestamp
 * must sit within 300 seconds of now, either way. Only then is the body parsed with
 * `AirwallexEventSchema` and normalised to spec 013's `ProviderEvent`.
 *
 * A replayed delivery inside the window verifies again by design: the inbox's
 * `(provider, event_id)` key makes it a duplicate (spec 013 §5.2, AC-13). Outside the window it is
 * refused here.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

import type {
  ProviderEvent,
  SignatureInvalid,
  SignatureInvalidReason,
  WebhookHeaders,
} from "../provider.ts";
import { headerValue } from "../stripe/webhook.ts";
import { AirwallexEventSchema, type AirwallexEvent } from "./schemas.ts";

export const AIRWALLEX_TIMESTAMP_HEADER = "x-timestamp";
export const AIRWALLEX_SIGNATURE_HEADER = "x-signature";

/** The window, in seconds, either side of now (spec 014 §5.2). */
export const AIRWALLEX_SIGNATURE_TOLERANCE_SECONDS = 300;

/**
 * The events the endpoint subscribes to, and no others (spec 014 §5.2 "Subscribed events"); the
 * founder subscribes exactly these in the dashboard (§12 action 6, runbook).
 */
export const SUBSCRIBED_AIRWALLEX_EVENT_NAMES = [
  "payment_intent.succeeded",
  "payment_intent.cancelled",
  "payment_intent.requires_customer_action",
  "payment_intent.requires_capture",
  "payment_attempt.failed",
  "refund.received",
  "refund.accepted",
  "refund.settled",
  "refund.failed",
  "payment_dispute.requires_response",
  "payment_dispute.challenged",
  "payment_dispute.pending_decision",
  "payment_dispute.won",
  "payment_dispute.lost",
  "payment_dispute.accepted",
  "payment_dispute.reversed",
  "payment_dispute.expired",
] as const;

function invalid(reason: SignatureInvalidReason): SignatureInvalid {
  return { kind: "signature_invalid", reason };
}

/** The hex signature Airwallex computes for `rawBody` sent at `timestamp` (milliseconds text). */
export function airwallexSignature(
  rawBody: string,
  timestamp: string,
  secret: string,
): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}${rawBody}`, "utf8")
    .digest("hex");
}

function equalHex(expected: string, candidate: string): boolean {
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(candidate, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Normalise a verified event. A payment attempt's event is about its intent: reconcile always
 * retrieves the intent (spec 013 §5.2), so the attempt's intent is the object it names.
 */
export function toProviderEvent(
  event: AirwallexEvent,
  livemode: boolean,
): ProviderEvent {
  const resource = event.name.slice(0, event.name.indexOf("."));
  const intentRef = event.data.object.payment_intent_id ?? undefined;
  const aboutIntent = resource === "payment_attempt" && intentRef !== undefined;
  return {
    id: event.id,
    type: event.name,
    livemode,
    createdAt: event.created_at,
    objectRef: aboutIntent ? intentRef : event.data.object.id,
    objectType: aboutIntent ? "payment_intent" : resource,
  };
}

export function verifyAirwallexWebhook(
  rawBody: string,
  headers: WebhookHeaders,
  secret: string,
  now: Date,
  livemode: boolean,
): ProviderEvent | SignatureInvalid {
  const timestamp = headerValue(headers, AIRWALLEX_TIMESTAMP_HEADER)?.trim();
  const signature = headerValue(headers, AIRWALLEX_SIGNATURE_HEADER)?.trim();
  if (!timestamp || !signature) return invalid("missing_header");
  if (!/^\d{1,15}$/.test(timestamp) || !/^[0-9a-f]{64}$/i.test(signature)) {
    return invalid("malformed_header");
  }
  const expected = airwallexSignature(rawBody, timestamp, secret);
  if (!equalHex(expected, signature)) return invalid("bad_signature");
  const skewMs = Math.abs(now.getTime() - Number(timestamp));
  if (skewMs > AIRWALLEX_SIGNATURE_TOLERANCE_SECONDS * 1000) {
    return invalid("stale_timestamp");
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return invalid("unparseable_body");
  }
  const event = AirwallexEventSchema.safeParse(body);
  if (!event.success) return invalid("unparseable_body");
  return toProviderEvent(event.data, livemode);
}
