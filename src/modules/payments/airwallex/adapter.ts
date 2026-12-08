/**
 * The Airwallex adapter (spec 014 §2, §5.2 "The Airwallex adapter", AC-5 to AC-8; TASK-500).
 *
 * The only code that talks to Airwallex. It speaks the REST API with `fetch` directly, so no SDK
 * enters the bundle and MSW serves recorded shapes to it in the contract suite. Every request
 * carries a bearer token from `auth.ts` and `x-api-version` (`version.ts`); every write carries
 * the `request_id` the lifecycle chose (`pi:create:{paymentId}`, `void:{paymentId}`,
 * `capture:{paymentId}`, the refund row id). Airwallex answers a reused `request_id` with
 * `duplicate_request`; the adapter then reads the object that id made and returns it, so a write
 * repeated with its key has one effect and one answer, as spec 013's contract requires.
 *
 * The create body (`airwallexCreateIntentBody`) charges at once (`auto_capture: true`), forces 3DS
 * on every card (`three_ds_action: FORCE_3DS`, the pinned version's form of spec 013 Q1), carries
 * exactly spec 013's non-personal metadata keys and the amount as exact decimal text. It never
 * carries a customer, an order or shipping object, a name, an email, a phone, an address or a card
 * message (spec 013 Q4).
 *
 * Airwallex publishes no early fraud warning API and no event list: `retrieveEarlyFraudWarning`
 * is always `not_found`, `listEarlyFraudWarnings` always empty, and `listEventsSince` returns one
 * synthetic `sync:{objectId}:{status}` event per intent and refund updated since the instant
 * (spec 014 §5.2). Network failures, rate limits and 5xx are `unavailable`; Airwallex's `message`
 * is never read. Credentials are injected (`provider-env.ts`), never read from `process.env` here.
 */
import type { z } from "zod";

import { currencyConfig, isCurrencyCode } from "@/config/currencies";
import { JsonTextSchema } from "@/lib/boundary";

import { intentMetadataFor } from "../stripe/params.ts";
import {
  isProviderFailure,
  providerFailure,
  UnsupportedCurrency,
  type BalanceSource,
  type CreateIntentInput,
  type PaymentProvider,
  type ProviderBalanceFact,
  type ProviderDispute,
  type ProviderEvent,
  type ProviderFailure,
  type ProviderIntent,
  type ProviderRefund,
  type RefundMetadataInput,
} from "../provider.ts";
import {
  AirwallexDecimal,
  airwallexChargeCurrency,
  airwallexJson,
  fromAirwallexAmount,
  signedMinorUnitsOf,
  toAirwallexAmount,
} from "./amount.ts";
import { createAirwallexTokenSource } from "./auth.ts";
import {
  AirwallexDisputeSchema,
  AirwallexErrorSchema,
  AirwallexFinancialTransactionSchema,
  AirwallexIntentSchema,
  AirwallexRefundSchema,
  airwallexListSchema,
  type AirwallexDispute,
  type AirwallexFinancialTransaction,
  type AirwallexIntent,
  type AirwallexRefund,
} from "./schemas.ts";
import { disputeStatusOf, intentStatusOf, refundStatusOf } from "./status.ts";
import {
  AIRWALLEX_API_BASES,
  AIRWALLEX_API_VERSION,
  type AirwallexEnvironment,
} from "./version.ts";
import { verifyAirwallexWebhook } from "./webhook.ts";

export interface AirwallexAdapterConfig {
  /** `demo` (the sandbox) everywhere but production; `prod` there (spec 014 §5.2, AC-10). */
  readonly environment: AirwallexEnvironment;
  readonly clientId: string;
  readonly apiKey: string;
  /** The environment's webhook endpoint secret. */
  readonly webhookSecret: string;
}

export interface AirwallexAdapterDeps {
  readonly fetch?: typeof fetch;
  readonly now?: () => Date;
}

/** An Airwallex response that does not match the pinned version's shape. A bug: it throws. */
export class AirwallexResponseInvalid extends Error {
  constructor(path: string) {
    super(
      `Airwallex response for ${path} does not match API version ${AIRWALLEX_API_VERSION}`,
    );
    this.name = "AirwallexResponseInvalid";
  }
}

export const AIRWALLEX_PATHS = {
  createIntent: "/api/v1/pa/payment_intents/create",
  intents: "/api/v1/pa/payment_intents",
  createRefund: "/api/v1/pa/refunds/create",
  refunds: "/api/v1/pa/refunds",
  disputes: "/api/v1/pa/payment_disputes",
  financialTransactions: "/api/v1/financial_transactions",
} as const;

/** The page size every list asks for. */
export const AIRWALLEX_LIST_PAGE_SIZE = 100;

/**
 * How far before `since` `listEventsSince` lists by creation: Airwallex filters lists by
 * `created_at` only, so an intent created up to a week earlier and updated since is still found.
 */
export const AIRWALLEX_EVENTS_LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;

/** Airwallex's wallet method types → spec 013's method ids. */
const WALLET_METHODS: Readonly<Record<string, string>> = {
  applepay: "apple_pay",
  googlepay: "google_pay",
};

/** What the intent pays for: the purchase, or a plan (spec 049 §5.2). Max 36 of 64 characters. */
function merchantOrderIdOf(metadata: CreateIntentInput["metadata"]): string {
  return metadata.subject === "subscription"
    ? (metadata.subscriptionId ?? metadata.purchaseId)
    : metadata.purchaseId;
}

/** Exactly what `createIntent` sends, field by field (AC-7). Throws `UnsupportedCurrency`. */
export function airwallexCreateIntentBody(input: CreateIntentInput) {
  return {
    request_id: input.idempotencyKey,
    amount: new AirwallexDecimal(toAirwallexAmount(input.amount)),
    currency: input.amount.currency,
    merchant_order_id: merchantOrderIdOf(input.metadata),
    metadata: intentMetadataFor(input.metadata),
    payment_method_options: {
      card: { three_ds_action: "FORCE_3DS", auto_capture: true },
    },
  } as const;
}

function toProviderIntent(
  intent: AirwallexIntent,
  livemode: boolean,
): ProviderIntent {
  const currency = airwallexChargeCurrency(intent.currency);
  const attempt = intent.latest_payment_attempt ?? undefined;
  const method = attempt?.payment_method ?? undefined;
  const type = method?.type ?? undefined;
  const wallet = type === undefined ? undefined : WALLET_METHODS[type];
  const card = method?.card ?? undefined;
  return {
    ref: intent.id,
    status: intentStatusOf(intent.status),
    amount: {
      amountMinor: fromAirwallexAmount(intent.amount, currency),
      currency,
    },
    // Every intent is created with `auto_capture: true`; Airwallex reports no capture method.
    captureMethod: "automatic",
    methodType: wallet ?? type ?? null,
    ...(card?.brand ? { cardBrand: card.brand.toLowerCase() } : {}),
    ...(card?.last4 ? { cardLast4: card.last4 } : {}),
    ...(card?.issuer_country_code
      ? { cardCountry: card.issuer_country_code.toUpperCase() }
      : {}),
    ...(card?.fingerprint ? { cardFingerprint: card.fingerprint } : {}),
    ...(wallet ? { wallet } : {}),
    livemode,
    ...(attempt?.status === "FAILED"
      ? {
          lastDecline: {
            code: attempt.failure_code ?? "declined",
            ref: attempt.id,
          },
        }
      : {}),
    clientSecret: intent.client_secret ?? "",
  };
}

function toProviderRefund(refund: AirwallexRefund): ProviderRefund {
  const currency = airwallexChargeCurrency(refund.currency);
  const refundId = refund.metadata?.["refund_id"];
  const failureCode = refund.failure_details?.code ?? undefined;
  return {
    ref: refund.id,
    intentRef: refund.payment_intent_id,
    status: refundStatusOf(refund.status),
    amount: {
      amountMinor: fromAirwallexAmount(refund.amount, currency),
      currency,
    },
    ...(failureCode ? { failureCode } : {}),
    ...(typeof refundId === "string" ? { refundId } : {}),
  };
}

function toProviderDispute(dispute: AirwallexDispute): ProviderDispute {
  const currency = airwallexChargeCurrency(dispute.currency);
  return {
    ref: dispute.id,
    intentRef: dispute.payment_intent_id,
    status: disputeStatusOf(dispute.status),
    amount: {
      amountMinor: fromAirwallexAmount(dispute.amount, currency),
      currency,
    },
    reason: dispute.reason.type.toLowerCase(),
    ...(dispute.due_at ? { evidenceDueBy: dispute.due_at } : {}),
    openedAt: dispute.created_at,
  };
}

/** Airwallex's transaction types → spec 030b's reporting categories (Stripe's words). */
const REPORTING_CATEGORIES: Readonly<Record<string, string>> = {
  PAYMENT: "charge",
  REFUND: "refund",
  REFUND_REVERSAL: "refund_failure",
  REFUND_FAILURE: "refund_failure",
  DISPUTE: "dispute",
  DISPUTE_LOST: "dispute",
  DISPUTE_REVERSAL: "dispute_reversal",
};

function toBalanceFact(
  txn: AirwallexFinancialTransaction,
  livemode: boolean,
): ProviderBalanceFact {
  const currency = txn.currency.toUpperCase();
  if (!isCurrencyCode(currency)) throw new UnsupportedCurrency(currency);
  const exponent = currencyConfig(currency).minorUnitExponent;
  const settles = txn.settled_at ?? txn.estimated_settled_at ?? null;
  return {
    providerTxnRef: txn.id,
    sourceRef: txn.source_id,
    providerType: txn.transaction_type.toLowerCase(),
    reportingCategory:
      REPORTING_CATEGORIES[txn.transaction_type] ??
      txn.transaction_type.toLowerCase(),
    presentment: null,
    amountMinor: signedMinorUnitsOf(txn.amount, currency, exponent),
    feeMinor: signedMinorUnitsOf(txn.fee, currency, exponent),
    netMinor: signedMinorUnitsOf(txn.net, currency, exponent),
    settlementCurrency: currency,
    exchangeRate:
      typeof txn.client_rate === "number" &&
      /^\d+(\.\d+)?$/.test(String(txn.client_rate))
        ? String(txn.client_rate)
        : null,
    createdAt: txn.created_at,
    availableOn: settles === null ? null : settles.toISOString().slice(0, 10),
    livemode,
  };
}

/** Airwallex's HTTP status and error code → our failure kind. */
function failureFor(status: number, code: string | undefined): ProviderFailure {
  if (status === 404 || code === "resource_not_found") {
    return providerFailure("not_found", code);
  }
  if (status === 401 || status === 403 || status === 429 || status >= 500) {
    return providerFailure("unavailable", code);
  }
  if (code === "invalid_status_for_operation") {
    return providerFailure("state_conflict", code);
  }
  return providerFailure("rejected", code);
}

function errorCodeOf(json: unknown): string | undefined {
  const error = AirwallexErrorSchema.safeParse(json);
  return error.success ? error.data.code : undefined;
}

function isDuplicate(result: unknown): boolean {
  return isProviderFailure(result) && result.code === "duplicate_request";
}

function byCreation<
  T extends { readonly created_at: Date; readonly id: string },
>(a: T, b: T): number {
  return (
    a.created_at.getTime() - b.created_at.getTime() || a.id.localeCompare(b.id)
  );
}

export function createAirwallexProvider(
  config: AirwallexAdapterConfig,
  deps: AirwallexAdapterDeps = {},
): PaymentProvider {
  const fetchImpl = deps.fetch ?? fetch;
  const now = deps.now ?? (() => new Date());
  const baseUrl = AIRWALLEX_API_BASES[config.environment];
  const livemode = config.environment === "prod";
  const tokens = createAirwallexTokenSource({
    baseUrl,
    credentials: { clientId: config.clientId, apiKey: config.apiKey },
    fetch: fetchImpl,
    now,
  });

  /**
   * One call. A 401 drops the cached token and the call is made once more with a fresh one; a
   * second 401 is `unavailable`. The body is parsed here, so no unparsed byte leaves.
   */
  async function call<T>(
    path: string,
    schema: z.ZodType<T>,
    options: { readonly body?: unknown; readonly query?: URLSearchParams } = {},
  ): Promise<T | ProviderFailure> {
    const query = options.query?.toString() ?? "";
    const url = `${baseUrl}${path}${query === "" ? "" : `?${query}`}`;
    for (let attempt = 0; ; attempt += 1) {
      const token = await tokens.token();
      if (isProviderFailure(token)) return token;
      const headers: Record<string, string> = {
        authorization: `Bearer ${token}`,
        "x-api-version": AIRWALLEX_API_VERSION,
      };
      const init: RequestInit = { method: "GET", headers };
      if (options.body !== undefined) {
        init.method = "POST";
        headers["content-type"] = "application/json";
        init.body = airwallexJson(options.body);
      }
      let response: Response;
      let body: ReturnType<typeof JsonTextSchema.safeParse>;
      try {
        response = await fetchImpl(url, init);
        body = JsonTextSchema.safeParse(await response.text());
      } catch {
        return providerFailure("unavailable");
      }
      if (response.status === 401 && attempt === 0) {
        tokens.invalidate(token);
        continue;
      }
      if (!response.ok) {
        return failureFor(
          response.status,
          body.success ? errorCodeOf(body.data) : undefined,
        );
      }
      if (!body.success) throw new AirwallexResponseInvalid(path);
      const parsed = schema.safeParse(body.data);
      if (!parsed.success) throw new AirwallexResponseInvalid(path);
      return parsed.data;
    }
  }

  /** Every item of a paged list, page by page. */
  async function listAll<T>(
    path: string,
    item: z.ZodType<T>,
    filters: Readonly<Record<string, string>>,
  ): Promise<T[] | ProviderFailure> {
    const items: T[] = [];
    const schema = airwallexListSchema(item);
    for (let page = 0; ; page += 1) {
      const query = new URLSearchParams({
        ...filters,
        page_num: String(page),
        page_size: String(AIRWALLEX_LIST_PAGE_SIZE),
      });
      const result = await call(path, schema, { query });
      if (isProviderFailure(result)) return result;
      items.push(...(result.items as T[]));
      if (!result.has_more) return items;
    }
  }

  const intentPath = (ref: string) =>
    `${AIRWALLEX_PATHS.intents}/${encodeURIComponent(ref)}`;

  function intentFrom(
    result: AirwallexIntent | ProviderFailure,
  ): ProviderIntent | ProviderFailure {
    return isProviderFailure(result)
      ? result
      : toProviderIntent(result, livemode);
  }

  async function retrieveIntent(
    ref: string,
  ): Promise<ProviderIntent | ProviderFailure> {
    return intentFrom(await call(intentPath(ref), AirwallexIntentSchema));
  }

  /**
   * A cancel or capture Airwallex refused because the key was used or the intent already moved:
   * if the intent is now where the call meant to put it, that is the answer; otherwise the
   * refusal stands.
   */
  async function settledWrite(
    ref: string,
    action: "cancel" | "capture",
    requestId: string,
    wanted: ProviderIntent["status"],
  ): Promise<ProviderIntent | ProviderFailure> {
    const result = intentFrom(
      await call(`${intentPath(ref)}/${action}`, AirwallexIntentSchema, {
        body: { request_id: requestId },
      }),
    );
    if (
      !isProviderFailure(result) ||
      !(isDuplicate(result) || result.failure === "state_conflict")
    ) {
      return result;
    }
    const current = await retrieveIntent(ref);
    if (!isProviderFailure(current) && current.status === wanted)
      return current;
    return isDuplicate(result)
      ? providerFailure("state_conflict", result.code)
      : result;
  }

  async function refundByRequest(
    intentRef: string,
    requestId: string,
  ): Promise<ProviderRefund | ProviderFailure> {
    const listed = await listAll(
      AIRWALLEX_PATHS.refunds,
      AirwallexRefundSchema,
      {
        payment_intent_id: intentRef,
      },
    );
    if (isProviderFailure(listed)) return listed;
    const found = listed.find((refund) => refund.request_id === requestId);
    return found === undefined
      ? providerFailure("rejected", "duplicate_request")
      : toProviderRefund(found);
  }

  return {
    name: "airwallex",

    async createIntent(input) {
      const body = airwallexCreateIntentBody(input);
      const created = await call(
        AIRWALLEX_PATHS.createIntent,
        AirwallexIntentSchema,
        {
          body,
        },
      );
      if (!isDuplicate(created)) return intentFrom(created);
      const listed = await listAll(
        AIRWALLEX_PATHS.intents,
        AirwallexIntentSchema,
        {
          merchant_order_id: body.merchant_order_id,
        },
      );
      if (isProviderFailure(listed)) return listed;
      const found = listed.find(
        (intent) => intent.request_id === body.request_id,
      );
      return found === undefined
        ? providerFailure("rejected", "duplicate_request")
        : toProviderIntent(found, livemode);
    },

    retrieveIntent,

    capture(ref, idempotencyKey) {
      return settledWrite(ref, "capture", idempotencyKey, "succeeded");
    },

    cancel(ref, idempotencyKey) {
      return settledWrite(ref, "cancel", idempotencyKey, "canceled");
    },

    async refund(ref, amount, idempotencyKey, metadata: RefundMetadataInput) {
      const result = await call(
        AIRWALLEX_PATHS.createRefund,
        AirwallexRefundSchema,
        {
          body: {
            request_id: idempotencyKey,
            payment_intent_id: ref,
            amount: new AirwallexDecimal(toAirwallexAmount(amount)),
            reason: metadata.reason,
            metadata: {
              order_id: metadata.orderId,
              refund_id: metadata.refundId,
            },
          },
        },
      );
      if (isDuplicate(result)) return refundByRequest(ref, idempotencyKey);
      if (isProviderFailure(result)) {
        // A refund the intent's state refuses (unpaid, already fully refunded) is a refusal.
        return result.failure === "state_conflict"
          ? providerFailure("rejected", result.code)
          : result;
      }
      return toProviderRefund(result);
    },

    async retrieveRefund(ref) {
      const result = await call(
        `${AIRWALLEX_PATHS.refunds}/${encodeURIComponent(ref)}`,
        AirwallexRefundSchema,
      );
      return isProviderFailure(result) ? result : toProviderRefund(result);
    },

    async listChargeRefunds(chargeRef) {
      const listed = await listAll(
        AIRWALLEX_PATHS.refunds,
        AirwallexRefundSchema,
        {
          payment_attempt_id: chargeRef,
        },
      );
      return isProviderFailure(listed)
        ? listed
        : listed.sort(byCreation).map(toProviderRefund);
    },

    async retrieveDispute(ref) {
      const result = await call(
        `${AIRWALLEX_PATHS.disputes}/${encodeURIComponent(ref)}`,
        AirwallexDisputeSchema,
      );
      return isProviderFailure(result) ? result : toProviderDispute(result);
    },

    retrieveEarlyFraudWarning() {
      return Promise.resolve(providerFailure("not_found", "not_supported"));
    },

    listEarlyFraudWarnings() {
      return Promise.resolve([]);
    },

    verifyAndParseWebhook(rawBody, headers) {
      return verifyAirwallexWebhook(
        rawBody,
        headers,
        config.webhookSecret,
        now(),
        livemode,
      );
    },

    async listEventsSince(since) {
      const filters = {
        from_created_at: new Date(
          since.getTime() - AIRWALLEX_EVENTS_LOOKBACK_MS,
        ).toISOString(),
      };
      const intents = await listAll(
        AIRWALLEX_PATHS.intents,
        AirwallexIntentSchema,
        filters,
      );
      if (isProviderFailure(intents)) return intents;
      const refunds = await listAll(
        AIRWALLEX_PATHS.refunds,
        AirwallexRefundSchema,
        filters,
      );
      if (isProviderFailure(refunds)) return refunds;
      const events: ProviderEvent[] = [];
      for (const intent of intents) {
        intentStatusOf(intent.status);
        events.push(syncEvent("payment_intent", intent, livemode));
      }
      for (const refund of refunds) {
        refundStatusOf(refund.status);
        events.push(syncEvent("refund", refund, livemode));
      }
      return events
        .filter((event) => event.createdAt.getTime() >= since.getTime())
        .sort(
          (a, b) =>
            a.createdAt.getTime() - b.createdAt.getTime() ||
            a.id.localeCompare(b.id),
        );
    },

    async balanceFacts(source: BalanceSource) {
      let sourceRef = source.ref;
      if (source.kind === "intent") {
        const intent = await call(
          intentPath(source.ref),
          AirwallexIntentSchema,
        );
        if (isProviderFailure(intent)) return intent;
        const attempt = intent.latest_payment_attempt ?? undefined;
        if (attempt === undefined) return [];
        sourceRef = attempt.id;
      }
      const listed = await listAll(
        AIRWALLEX_PATHS.financialTransactions,
        AirwallexFinancialTransactionSchema,
        { source_id: sourceRef },
      );
      return isProviderFailure(listed)
        ? listed
        : listed.sort(byCreation).map((txn) => toBalanceFact(txn, livemode));
    },
  };
}

/** One synthetic event per object and current status (spec 014 §5.2 `listEventsSince`). */
function syncEvent(
  objectType: "payment_intent" | "refund",
  object: {
    readonly id: string;
    readonly status: string;
    readonly updated_at: Date;
  },
  livemode: boolean,
): ProviderEvent {
  return {
    id: `sync:${object.id}:${object.status}`,
    type: `${objectType}.${object.status.toLowerCase()}`,
    livemode,
    createdAt: object.updated_at,
    objectRef: object.id,
    objectType,
  };
}
