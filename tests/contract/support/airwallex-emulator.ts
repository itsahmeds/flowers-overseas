/**
 * An Airwallex API emulator for MSW, built on the documented shapes of the pinned version
 * (spec 014 AC-5, T-05; TASK-500). Each response is the fixture object
 * (`tests/contract/fixtures/airwallex/<version>/`) with the request's values and the emulated
 * state laid over it, so the adapter is exercised against Airwallex's shapes and never against
 * the network (`onUnhandledRequest: "error"`).
 *
 * It keeps the state a contract case needs (tokens, intents, attempts, refunds, disputes,
 * financial transactions, events), answers a reused `request_id` with `duplicate_request` as
 * Airwallex does, refuses a call without a live token with 401, and records every request with its
 * raw body so a test can read the exact wire text (AC-6, AC-7). Amounts are kept as integer minor
 * units and written as decimal text by its own digit code, never by the adapter's.
 */
import { createHmac } from "node:crypto";

import { http, HttpResponse, type RequestHandler } from "msw";

import attemptFixture from "../fixtures/airwallex/2026-08-21/payment_attempt.json" with { type: "json" };
import disputeFixture from "../fixtures/airwallex/2026-08-21/payment_dispute.json" with { type: "json" };
import eventFixture from "../fixtures/airwallex/2026-08-21/event.json" with { type: "json" };
import transactionFixture from "../fixtures/airwallex/2026-08-21/financial_transaction.json" with { type: "json" };
import intentFixture from "../fixtures/airwallex/2026-08-21/payment_intent.json" with { type: "json" };
import refundFixture from "../fixtures/airwallex/2026-08-21/refund.json" with { type: "json" };
import type { ProviderEvent } from "../../../src/modules/payments/provider.ts";

type Json = Record<string, unknown>;

export interface AirwallexRecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly headers: Readonly<Record<string, string>>;
  readonly rawBody: string;
}

export interface AirwallexEmulatorOptions {
  readonly baseUrl: string;
  readonly clientId: string;
  readonly apiKey: string;
  readonly webhookSecret: string;
  readonly now: () => Date;
  /** Token lifetime, Airwallex's 30 minutes unless a test shortens it. */
  readonly tokenLifetimeMs?: number;
  /** Page size the lists use, so paging is exercised with few objects. */
  readonly pageSize?: number;
}

/** `2026-10-20T09:30:00+0000`, Airwallex's instant format. */
export function airwallexInstant(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "+0000");
}

/** Minor units as the JSON number Airwallex sends, through decimal text (emulator's own code). */
function major(minor: number): number {
  const negative = minor < 0;
  const digits = String(Math.abs(minor)).padStart(3, "0");
  return Number(
    `${negative ? "-" : ""}${digits.slice(0, -2)}.${digits.slice(-2)}`,
  );
}

/** The `amount` text exactly as it appears in a raw JSON body, as minor units, or null. */
export function minorOfRawAmount(rawBody: string): number | null {
  const match = /"amount":(\d+)\.(\d{2})(?=[,}])/.exec(rawBody);
  if (match === null) return null;
  return Number(`${match[1] ?? ""}${match[2] ?? ""}`);
}

interface IntentState {
  readonly id: string;
  readonly requestId: string;
  readonly amountMinor: number;
  readonly currency: string;
  readonly merchantOrderId: string;
  readonly metadata: Json;
  readonly createdAt: Date;
  status: string;
  updatedAt: Date;
  attempts: Json[];
}

interface RefundState {
  readonly view: Json;
  readonly amountMinor: number;
}

export class AirwallexEmulator {
  readonly requests: AirwallexRecordedRequest[] = [];
  logins = 0;
  private readonly tokens = new Map<string, number>();
  private readonly intents = new Map<string, IntentState>();
  private readonly refunds = new Map<string, RefundState>();
  private readonly disputes = new Map<string, Json>();
  private readonly transactions: Json[] = [];
  private readonly events = new Map<string, string>();
  private readonly requestIds = new Set<string>();
  private counter = 0;
  /** Status codes the next API calls answer with before any work (a 5xx, a 401). */
  readonly failNext: { status: number; code: string }[] = [];
  /** Raw bodies the next API calls answer with, unparsed (a malformed response). */
  readonly rawNext: string[] = [];
  private readonly options: AirwallexEmulatorOptions;

  constructor(options: AirwallexEmulatorOptions) {
    this.options = options;
  }

  private id(prefix: string): string {
    this.counter += 1;
    return `${prefix}_emu${String(this.counter).padStart(6, "0")}`;
  }

  private now(): Date {
    return this.options.now();
  }

  /** Every issued token stops working: what Airwallex does when a token expires mid-flight. */
  expireTokens(): void {
    this.tokens.clear();
  }

  private intentView(intent: IntentState): Json {
    const latest = intent.attempts.at(-1) ?? null;
    return {
      ...structuredClone(intentFixture),
      id: intent.id,
      request_id: intent.requestId,
      amount: major(intent.amountMinor),
      currency: intent.currency,
      merchant_order_id: intent.merchantOrderId,
      metadata: structuredClone(intent.metadata),
      status: intent.status,
      captured_amount:
        intent.status === "SUCCEEDED" ? major(intent.amountMinor) : 0,
      client_secret: `placeholder-airwallex-client-secret-${intent.id}`,
      latest_payment_attempt: latest === null ? null : structuredClone(latest),
      created_at: airwallexInstant(intent.createdAt),
      updated_at: airwallexInstant(intent.updatedAt),
    };
  }

  private error(status: number, code: string) {
    return HttpResponse.json(
      {
        code,
        message: "Emulated Airwallex message; never read or shown.",
        source: "",
      },
      { status },
    );
  }

  private intentOr404(id: string): IntentState | undefined {
    return this.intents.get(id);
  }

  private attempt(
    intent: IntentState,
    status: string,
    failureCode: string | null,
  ): Json {
    const attempt = {
      ...structuredClone(attemptFixture),
      id: this.id("att"),
      amount: major(intent.amountMinor),
      currency: intent.currency,
      payment_intent_id: intent.id,
      status,
      captured_amount:
        status === "CAPTURE_REQUESTED" ? major(intent.amountMinor) : 0,
      failure_code: failureCode,
      created_at: airwallexInstant(this.now()),
      updated_at: airwallexInstant(this.now()),
    };
    intent.attempts.push(attempt);
    intent.updatedAt = this.now();
    return attempt;
  }

  private transaction(
    sourceId: string,
    type: string,
    amountMinor: number,
    feeMinor: number,
    currency: string,
  ): void {
    this.transactions.push({
      ...structuredClone(transactionFixture),
      id: this.id("ftx"),
      amount: major(amountMinor),
      fee: major(feeMinor),
      net: major(amountMinor - feeMinor),
      currency,
      source_id: sourceId,
      source_type: type === "PAYMENT" ? "PAYMENT_ATTEMPT" : type,
      transaction_type: type,
      created_at: airwallexInstant(this.now()),
    });
  }

  // ---- the buyer, the bank and the dashboard ------------------------------------------------

  simulateSuccess(ref: string): Promise<void> {
    const intent = this.mustIntent(ref);
    const attempt = this.attempt(intent, "CAPTURE_REQUESTED", null);
    intent.status = "SUCCEEDED";
    this.transaction(
      String(attempt["id"]),
      "PAYMENT",
      intent.amountMinor,
      125,
      intent.currency,
    );
    return Promise.resolve();
  }

  simulateHold(ref: string): Promise<void> {
    const intent = this.mustIntent(ref);
    this.attempt(intent, "AUTHORIZED", null);
    intent.status = "REQUIRES_CAPTURE";
    return Promise.resolve();
  }

  simulateDecline(ref: string, code: string): Promise<void> {
    const intent = this.mustIntent(ref);
    this.attempt(intent, "FAILED", code);
    intent.status = "REQUIRES_PAYMENT_METHOD";
    return Promise.resolve();
  }

  /** Any status of the pinned table, or one outside it (AC-8). */
  setIntentStatus(ref: string, status: string): void {
    const intent = this.mustIntent(ref);
    intent.status = status;
    intent.updatedAt = this.now();
  }

  setRefundStatus(ref: string, status: string): void {
    const refund = this.refunds.get(ref);
    if (refund === undefined) throw new Error(`no refund ${ref}`);
    refund.view["status"] = status;
    refund.view["updated_at"] = airwallexInstant(this.now());
  }

  chargeRefOf(ref: string): Promise<string> {
    const latest = this.mustIntent(ref).attempts.at(-1);
    if (latest === undefined) throw new Error(`intent ${ref} has no attempt`);
    return Promise.resolve(String(latest["id"]));
  }

  simulateDispute(intentRef: string, reason: string): Promise<string> {
    const intent = this.mustIntent(intentRef);
    const id = this.id("dsp");
    this.disputes.set(id, {
      ...structuredClone(disputeFixture),
      id,
      payment_intent_id: intent.id,
      payment_attempt_id: intent.attempts.at(-1)?.["id"] ?? null,
      merchant_order_id: intent.merchantOrderId,
      amount: major(intent.amountMinor),
      currency: intent.currency,
      status: "REQUIRES_RESPONSE",
      reason: { ...disputeFixture.reason, type: reason.toUpperCase() },
      created_at: airwallexInstant(this.now()),
      updated_at: airwallexInstant(this.now()),
    });
    return Promise.resolve(id);
  }

  simulateDisputeOutcome(ref: string, outcome: "won" | "lost"): Promise<void> {
    const dispute = this.disputes.get(ref);
    if (dispute === undefined) throw new Error(`no dispute ${ref}`);
    dispute["status"] = outcome === "won" ? "WON" : "LOST";
    return Promise.resolve();
  }

  /** Airwallex publishes no early fraud warning: the case is outside its contract (escalated). */
  simulateEarlyFraudWarning(): Promise<string> {
    return Promise.reject(
      new Error("Airwallex has no early fraud warning API"),
    );
  }

  simulateEvent(
    type: string,
    objectRef: string,
    createdAt: Date,
  ): ProviderEvent {
    const id = this.id("evt");
    const intent = this.intents.get(objectRef);
    const object =
      intent === undefined ? { id: objectRef } : this.intentView(intent);
    const body = JSON.stringify({
      ...structuredClone(eventFixture),
      id,
      name: type,
      data: { object },
      created_at: airwallexInstant(createdAt),
    });
    this.events.set(id, body);
    return {
      id,
      type,
      livemode: false,
      createdAt: new Date(airwallexInstant(createdAt).replace("+0000", "Z")),
      objectRef,
      objectType: type.slice(0, type.indexOf(".")),
    };
  }

  eventBodyOf(id: string): string {
    const body = this.events.get(id);
    if (body === undefined) throw new Error(`no event ${id}`);
    return body;
  }

  /** The two headers Airwallex sends with a delivery signed at `at`. */
  signatureHeaders(rawBody: string, at: Date): Record<string, string> {
    const timestamp = String(at.getTime());
    return {
      "x-timestamp": timestamp,
      "x-signature": createHmac("sha256", this.options.webhookSecret)
        .update(`${timestamp}${rawBody}`, "utf8")
        .digest("hex"),
    };
  }

  private mustIntent(ref: string): IntentState {
    const intent = this.intents.get(ref);
    if (intent === undefined) throw new Error(`no intent ${ref}`);
    return intent;
  }

  // ---- the wire --------------------------------------------------------------------------

  private async record(request: Request): Promise<AirwallexRecordedRequest> {
    const url = new URL(request.url);
    const headers: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      headers[key] = value;
    });
    const recorded = {
      method: request.method,
      path: url.pathname,
      query: url.searchParams,
      headers,
      rawBody: request.method === "POST" ? await request.text() : "",
    };
    this.requests.push(recorded);
    return recorded;
  }

  private authorised(recorded: AirwallexRecordedRequest): boolean {
    const token = /^Bearer (.+)$/.exec(
      recorded.headers["authorization"] ?? "",
    )?.[1];
    const until = token === undefined ? undefined : this.tokens.get(token);
    return until !== undefined && until > this.now().getTime();
  }

  /** A write's `request_id`, refused when seen before on the same path. */
  private firstUse(recorded: AirwallexRecordedRequest, body: Json): boolean {
    const slot = `${recorded.path} ${String(body["request_id"])}`;
    if (this.requestIds.has(slot)) return false;
    this.requestIds.add(slot);
    return true;
  }

  private page(items: Json[], query: URLSearchParams) {
    const size = this.options.pageSize ?? 100;
    const page = Number(query.get("page_num") ?? "0");
    const slice = items.slice(page * size, (page + 1) * size);
    return HttpResponse.json({
      items: slice,
      has_more: (page + 1) * size < items.length,
    });
  }

  handlers(): RequestHandler[] {
    const base = this.options.baseUrl;
    const api = (
      method: "get" | "post",
      path: string,
      run: (
        recorded: AirwallexRecordedRequest,
        params: Record<string, string>,
      ) => Response,
    ) =>
      http[method](`${base}${path}`, async ({ request, params }) => {
        const recorded = await this.record(request);
        const forced = this.failNext.shift();
        if (forced !== undefined) return this.error(forced.status, forced.code);
        if (!this.authorised(recorded)) return this.error(401, "unauthorized");
        const raw = this.rawNext.shift();
        if (raw !== undefined) return new HttpResponse(raw, { status: 200 });
        return run(recorded, params as Record<string, string>);
      });

    return [
      http.post(`${base}/api/v1/authentication/login`, async ({ request }) => {
        const recorded = await this.record(request);
        if (
          recorded.headers["x-client-id"] !== this.options.clientId ||
          recorded.headers["x-api-key"] !== this.options.apiKey
        ) {
          return this.error(401, "credentials_invalid");
        }
        this.logins += 1;
        const token = `placeholder-airwallex-token-${String(this.logins)}`;
        const expires =
          this.now().getTime() + (this.options.tokenLifetimeMs ?? 30 * 60_000);
        this.tokens.set(token, expires);
        return HttpResponse.json(
          { token, expires_at: airwallexInstant(new Date(expires)) },
          { status: 201 },
        );
      }),

      api("post", "/api/v1/pa/payment_intents/create", (recorded) => {
        const body = JSON.parse(recorded.rawBody) as Json;
        if (!this.firstUse(recorded, body))
          return this.error(400, "duplicate_request");
        const amountMinor = minorOfRawAmount(recorded.rawBody);
        if (amountMinor === null) return this.error(400, "validation_error");
        const intent: IntentState = {
          id: this.id("int"),
          requestId: String(body["request_id"]),
          amountMinor,
          currency: String(body["currency"]),
          merchantOrderId: String(body["merchant_order_id"]),
          metadata: (body["metadata"] ?? {}) as Json,
          createdAt: this.now(),
          updatedAt: this.now(),
          status: "REQUIRES_PAYMENT_METHOD",
          attempts: [],
        };
        this.intents.set(intent.id, intent);
        return HttpResponse.json(this.intentView(intent), { status: 201 });
      }),

      api("get", "/api/v1/pa/payment_intents", (recorded) => {
        const merchant = recorded.query.get("merchant_order_id");
        const from = recorded.query.get("from_created_at");
        const items = [...this.intents.values()]
          .filter(
            (intent) =>
              merchant === null || intent.merchantOrderId === merchant,
          )
          .filter(
            (intent) => from === null || intent.createdAt >= new Date(from),
          )
          .map((intent) => this.intentView(intent));
        return this.page(items, recorded.query);
      }),

      api("get", "/api/v1/pa/payment_intents/:id", (_recorded, params) => {
        const intent = this.intentOr404(params["id"] ?? "");
        return intent === undefined
          ? this.error(404, "resource_not_found")
          : HttpResponse.json(this.intentView(intent));
      }),

      api(
        "post",
        "/api/v1/pa/payment_intents/:id/cancel",
        (recorded, params) => {
          const intent = this.intentOr404(params["id"] ?? "");
          if (intent === undefined)
            return this.error(404, "resource_not_found");
          const body = JSON.parse(recorded.rawBody) as Json;
          if (!this.firstUse(recorded, body))
            return this.error(400, "duplicate_request");
          if (
            ![
              "REQUIRES_PAYMENT_METHOD",
              "REQUIRES_CUSTOMER_ACTION",
              "REQUIRES_CAPTURE",
            ].includes(intent.status)
          ) {
            return this.error(400, "invalid_status_for_operation");
          }
          intent.status = "CANCELLED";
          intent.updatedAt = this.now();
          return HttpResponse.json(this.intentView(intent));
        },
      ),

      api(
        "post",
        "/api/v1/pa/payment_intents/:id/capture",
        (recorded, params) => {
          const intent = this.intentOr404(params["id"] ?? "");
          if (intent === undefined)
            return this.error(404, "resource_not_found");
          const body = JSON.parse(recorded.rawBody) as Json;
          if (!this.firstUse(recorded, body))
            return this.error(400, "duplicate_request");
          if (intent.status !== "REQUIRES_CAPTURE") {
            return this.error(400, "invalid_status_for_operation");
          }
          intent.status = "SUCCEEDED";
          const attempt = intent.attempts.at(-1);
          if (attempt !== undefined) attempt["status"] = "CAPTURE_REQUESTED";
          intent.updatedAt = this.now();
          return HttpResponse.json(this.intentView(intent));
        },
      ),

      api("post", "/api/v1/pa/refunds/create", (recorded) => {
        const body = JSON.parse(recorded.rawBody) as Json;
        if (!this.firstUse(recorded, body))
          return this.error(400, "duplicate_request");
        const intent = this.intentOr404(String(body["payment_intent_id"]));
        if (intent === undefined) return this.error(404, "resource_not_found");
        if (intent.status !== "SUCCEEDED")
          return this.error(400, "invalid_status_for_operation");
        const amountMinor = minorOfRawAmount(recorded.rawBody);
        if (amountMinor === null) return this.error(400, "validation_error");
        const refunded = [...this.refunds.values()]
          .filter((refund) => refund.view["payment_intent_id"] === intent.id)
          .reduce((sum, refund) => sum + refund.amountMinor, 0);
        if (refunded + amountMinor > intent.amountMinor) {
          return this.error(400, "validation_error");
        }
        const id = this.id("rfd");
        const view: Json = {
          ...structuredClone(refundFixture),
          id,
          request_id: body["request_id"],
          payment_intent_id: intent.id,
          payment_attempt_id: intent.attempts.at(-1)?.["id"] ?? null,
          amount: major(amountMinor),
          currency: intent.currency,
          reason: body["reason"],
          status: "RECEIVED",
          metadata: body["metadata"],
          created_at: airwallexInstant(this.now()),
          updated_at: airwallexInstant(this.now()),
        };
        this.refunds.set(id, { view, amountMinor });
        this.transaction(id, "REFUND", -amountMinor, 0, intent.currency);
        return HttpResponse.json(view, { status: 201 });
      }),

      api("get", "/api/v1/pa/refunds", (recorded) => {
        const byIntent = recorded.query.get("payment_intent_id");
        const byAttempt = recorded.query.get("payment_attempt_id");
        const from = recorded.query.get("from_created_at");
        const items = [...this.refunds.values()]
          .map((refund) => structuredClone(refund.view))
          .filter(
            (view) =>
              byIntent === null || view["payment_intent_id"] === byIntent,
          )
          .filter(
            (view) =>
              byAttempt === null || view["payment_attempt_id"] === byAttempt,
          )
          .filter(
            (view) =>
              from === null ||
              new Date(String(view["created_at"]).replace("+0000", "Z")) >=
                new Date(from),
          );
        return this.page(items, recorded.query);
      }),

      api("get", "/api/v1/pa/refunds/:id", (_recorded, params) => {
        const refund = this.refunds.get(params["id"] ?? "");
        return refund === undefined
          ? this.error(404, "resource_not_found")
          : HttpResponse.json(structuredClone(refund.view));
      }),

      api("get", "/api/v1/pa/payment_disputes/:id", (_recorded, params) => {
        const dispute = this.disputes.get(params["id"] ?? "");
        return dispute === undefined
          ? this.error(404, "resource_not_found")
          : HttpResponse.json(structuredClone(dispute));
      }),

      api("get", "/api/v1/financial_transactions", (recorded) => {
        const source = recorded.query.get("source_id");
        const items = this.transactions
          .filter((txn) => source === null || txn["source_id"] === source)
          .map((txn) => structuredClone(txn));
        return this.page(items, recorded.query);
      }),
    ];
  }
}
