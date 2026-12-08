/**
 * Spec 013 AC-32, the server half (T-32; TASK-265): every log line spec 013's paths write, under a
 * capturing sink.
 *
 * `gatePaymentLogs()` is called once at the top of each spec 013 integration suite (webhooks,
 * lifecycle, refunds and disputes, acceptance, cancel and production start, monitor, outbox
 * dispatcher, purchase, pay step, confirmation), so the gate drives every path those suites drive.
 * It copies every chunk written to `process.stdout` and `process.stderr` (where `src/lib/logger.ts`
 * writes; lines still reach the real sink) and, after the suite, fails it on any problem
 * `logProblems` finds:
 *
 *  - a key, on a line of spec 013's own (`payments.*`, `outbox.*`, `webhook.*`), outside
 *    `SPEC_013_LOG_FIELDS` (§11's allow-list, the logger's envelope and the amendments' fields);
 *  - anywhere in the captured text: a client secret, a `Stripe-Signature` value, a webhook signing
 *    secret, an email address, a raw webhook body or Stripe billing details.
 *
 * `logProblems` is pure, so `tests/unit/payments-log-gate.test.ts` proves each rule goes red.
 */
import { afterAll, beforeAll, expect, vi } from "vitest";

import { EMAIL_PATTERN } from "../../../src/lib/logger.ts";

/** Spec 013 §11 "Logs", verbatim: the fields its lines may carry. */
export const SECTION_11_FIELDS = [
  "request_id",
  "order_id",
  "payment_id",
  "refund_id",
  "dispute_id",
  "inbox_id",
  "outbox_id",
  "event_id",
  "event_type",
  "target",
  "provider",
  "livemode",
  "mode",
  "intent_status",
  "from_status",
  "to_status",
  "order_event",
  "seq",
  "amount_minor",
  "currency",
  "decline_code",
  "reason",
  "attempt",
  "job",
  "duration_ms",
  "outcome",
] as const;

/** Every line's envelope (`src/lib/logger.ts`). */
export const LOG_ENVELOPE = ["level", "time", "msg"] as const;

/**
 * Fields spec 013's code writes beyond §11's list, each an id, a count, a flag, an enum or an
 * instant, none personal (recorded in `docs/tasks/TASK-265.md`, Escalations):
 *  - `purchase_id`: §14 A-founder-2026-10-22 made the purchase the unit of payment (T-11's alert
 *    carries it);
 *  - §11 "Counters in logs" and `payments.sweep`'s daily line: `order_count`, `closed`, `paid`,
 *    `kept`, `failed_pending`, `refunds_retried`, `seen`, `inserted`, `enqueued`, `attempts`;
 *  - outcomes as flags or codes: `fresh`, `submitted`, `dead`, `started`, `skipped`,
 *    `production_started`, `status` (an order status), `failure` and `error_class` (codes);
 *  - `at` (the instant a job acted for) and `admin_user_id` (the admin actor's uuid, which spec
 *    012's audit trail already holds).
 */
export const AMENDMENT_FIELDS = [
  "purchase_id",
  "order_count",
  "closed",
  "paid",
  "kept",
  "failed_pending",
  "refunds_retried",
  "seen",
  "inserted",
  "enqueued",
  "attempts",
  "fresh",
  "submitted",
  "dead",
  "started",
  "skipped",
  "production_started",
  "status",
  "failure",
  "error_class",
  "at",
  "admin_user_id",
] as const;

export const SPEC_013_LOG_FIELDS: ReadonlySet<string> = new Set([
  ...SECTION_11_FIELDS,
  ...LOG_ENVELOPE,
  ...AMENDMENT_FIELDS,
]);

/** The message prefixes of spec 013's own lines. */
const SPEC_013_MESSAGE = /^(?:payments|outbox|webhook)\./u;

/** What must never appear in any captured text, by name. */
export const LEAKS: readonly (readonly [string, RegExp])[] = [
  ["client secret", /\b(?:pi|seti)_[A-Za-z0-9]+_secret_[A-Za-z0-9]+/u],
  ["Stripe-Signature value", /\bt=\d{9,},v1=[0-9a-f]{16,}/u],
  ["webhook signing secret", /whsec_[A-Za-z0-9_]+/u],
  ["raw webhook body", /\\?"object\\?"\s*:\s*\\?"event\\?"/u],
  ["billing details", /billing_details/u],
];

function parsed(line: string): Record<string, unknown> | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const value: unknown = JSON.parse(trimmed);
    return value !== null && typeof value === "object"
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Every problem in `lines`; empty when the lines keep AC-32. */
export function logProblems(lines: readonly string[]): string[] {
  const problems: string[] = [];
  for (const line of lines) {
    const record = parsed(line);
    const msg = typeof record?.["msg"] === "string" ? record["msg"] : "";
    if (record !== null && SPEC_013_MESSAGE.test(msg)) {
      for (const key of Object.keys(record)) {
        if (!SPEC_013_LOG_FIELDS.has(key)) problems.push(`${msg}: key ${key}`);
      }
    }
    for (const [name, pattern] of LEAKS) {
      if (pattern.test(line)) problems.push(`${msg || "text"}: ${name}`);
    }
    if (new RegExp(EMAIL_PATTERN.source, "iu").test(line)) {
      problems.push(`${msg || "text"}: email address`);
    }
  }
  return [...new Set(problems)].sort();
}

/** Capture the suite's output and fail it, after its last case, on any `logProblems` hit. */
export function gatePaymentLogs(): void {
  const lines: string[] = [];
  const restore: (() => void)[] = [];

  beforeAll(() => {
    for (const stream of [process.stdout, process.stderr]) {
      const original = stream.write.bind(stream);
      const spy = vi
        .spyOn(stream, "write")
        .mockImplementation((chunk: unknown, ...rest: unknown[]) => {
          const text =
            typeof chunk === "string"
              ? chunk
              : Buffer.from(chunk as Uint8Array).toString("utf8");
          lines.push(...text.split("\n"));
          return (original as (...args: unknown[]) => boolean)(chunk, ...rest);
        });
      restore.push(() => spy.mockRestore());
    }
  });

  afterAll(() => {
    for (const undo of restore) undo();
    expect(logProblems(lines), "spec 013 AC-32: log lines").toEqual([]);
  });
}
