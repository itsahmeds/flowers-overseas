/**
 * `payments.ledger_check` (spec 014 §5.2 "Jobs", §11; AC-18; TASK-501): once a day, for every
 * registered processor that has `payment` rows in the window (the previous UTC day), what the
 * processor says it took is compared with what our database says, per currency:
 *
 *  - each succeeded intent the processor reports has a `captured` payment row with its reference,
 *    the same `amount_minor` and the same currency (else `missing_local` or `amount_differs`);
 *  - each `captured` row of the window is succeeded at the processor (else `missing_provider`);
 *  - the same for refunds against `succeeded` refund rows.
 *
 * Every difference raises `payment.ledger_mismatch` with the processor, the currency, the kind,
 * the count and the summed minor amounts on each side, never a name, an email or a reference. A
 * clean run logs one `info` line with counts. Read only: it writes no row, flips no flag and
 * calls only the processors' read endpoints. A processor that cannot be read is logged and
 * skipped; the next run looks again.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { logger } from "@/lib/logger";
import { raiseLegacyAlert, type LegacyAlertRaiser } from "@/modules/ops";
import { withExecutor } from "@/modules/orders";

import type { PaymentTransaction } from "./context.ts";
import type { ProviderName } from "./processor.ts";
import {
  isProviderFailure,
  minorUnitsForProvider,
  type PaymentProvider,
} from "./provider.ts";

export const LEDGER_CHECK_JOB = "payments.ledger_check";
export const LEDGER_MISMATCH_ALERT = "payment.ledger_mismatch";
/** The hour (UTC) the minute tick enqueues the day's check. */
export const LEDGER_CHECK_HOUR_UTC = 3;

const DAY_MS = 86_400_000;

export type LedgerMismatchKind =
  "missing_local" | "missing_provider" | "amount_differs";

export interface LedgerProvider {
  readonly name: ProviderName;
  /** Built on first use, so a processor without keys fails only its own check. */
  readonly provider: () => PaymentProvider;
}

export interface LedgerCheckDeps {
  readonly providers: readonly LedgerProvider[];
  readonly transaction?: PaymentTransaction;
  readonly now?: () => Date;
  readonly alert?: LegacyAlertRaiser;
}

export type LedgerMismatch = {
  readonly provider: ProviderName;
  readonly currency: string;
  readonly kind: LedgerMismatchKind;
  readonly count: number;
  readonly local_minor: number;
  readonly provider_minor: number;
};

export interface LedgerCheckResult {
  /** The processors compared (they had payments in the window). */
  readonly checked: readonly ProviderName[];
  /** The processors that could not be read this run. */
  readonly unavailable: readonly ProviderName[];
  readonly mismatches: readonly LedgerMismatch[];
}

/** The previous UTC day of `now`: `[start, end)`. */
export function ledgerWindow(now: Date): {
  readonly start: Date;
  readonly end: Date;
} {
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  return { start: new Date(end.getTime() - DAY_MS), end };
}

interface Money {
  readonly amountMinor: number;
  readonly currency: string;
}

/** One side's money by reference, for payments or refunds. */
type Ledger = Map<string, Money>;

const Minor = z.coerce.number().int().nonnegative();
const LocalRow = z.object({
  provider_ref: z.string().min(1),
  amount_minor: Minor,
  currency_code: z.string().regex(/^[A-Z]{3}$/),
});

/** Differences between `local` and `remote` for one object kind (payments or refunds). */
function compare(local: Ledger, remote: Ledger): Map<string, number[]> {
  // key `${currency}|${kind}` -> [count, local_minor, provider_minor]
  const groups = new Map<string, number[]>();
  const add = (
    currency: string,
    kind: LedgerMismatchKind,
    localMinor: number,
    providerMinor: number,
  ): void => {
    const key = `${currency}|${kind}`;
    const [count = 0, l = 0, p = 0] = groups.get(key) ?? [];
    groups.set(key, [count + 1, l + localMinor, p + providerMinor]);
  };
  for (const [ref, theirs] of remote) {
    const ours = local.get(ref);
    if (ours === undefined) {
      add(theirs.currency, "missing_local", 0, theirs.amountMinor);
    } else if (
      ours.amountMinor !== theirs.amountMinor ||
      ours.currency !== theirs.currency
    ) {
      add(
        ours.currency,
        "amount_differs",
        ours.amountMinor,
        theirs.amountMinor,
      );
    }
  }
  for (const [ref, ours] of local) {
    if (!remote.has(ref)) {
      add(ours.currency, "missing_provider", ours.amountMinor, 0);
    }
  }
  return groups;
}

/**
 * What the processor reports succeeded among the objects it changed since `start`. Not cut at the
 * window's end: an object captured in the window and touched again today (a refund) is still
 * the processor's success, and a success from today is found among our rows by reference.
 */
async function remoteLedgers(
  provider: PaymentProvider,
  start: Date,
): Promise<{ payments: Ledger; refunds: Ledger } | null> {
  const events = await provider.listEventsSince(start);
  if (isProviderFailure(events)) return null;
  const intents = new Set<string>();
  const refunds = new Set<string>();
  for (const event of events) {
    if (event.objectType === "payment_intent") intents.add(event.objectRef);
    if (event.objectType === "refund") refunds.add(event.objectRef);
  }
  const payments: Ledger = new Map();
  for (const ref of intents) {
    const intent = await provider.retrieveIntent(ref);
    if (isProviderFailure(intent)) return null;
    if (intent.status !== "succeeded") continue;
    payments.set(ref, {
      amountMinor: minorUnitsForProvider(intent.amount.amountMinor),
      currency: intent.amount.currency,
    });
  }
  const refunded: Ledger = new Map();
  for (const ref of refunds) {
    const refund = await provider.retrieveRefund(ref);
    if (isProviderFailure(refund)) return null;
    if (refund.status !== "succeeded") continue;
    refunded.set(ref, {
      amountMinor: minorUnitsForProvider(refund.amount.amountMinor),
      currency: refund.amount.currency,
    });
  }
  return { payments, refunds: refunded };
}

/** One `payments.ledger_check` run (the file header). */
export async function runLedgerCheck(
  deps: LedgerCheckDeps,
): Promise<LedgerCheckResult> {
  const transaction: PaymentTransaction =
    deps.transaction ??
    ((fn) => withExecutor(undefined, "payments.ledger_check", fn));
  const alert = deps.alert ?? raiseLegacyAlert;
  const { start, end } = ledgerWindow((deps.now ?? (() => new Date()))());
  const from = start.toISOString();
  const to = end.toISOString();
  const checked: ProviderName[] = [];
  const unavailable: ProviderName[] = [];
  const mismatches: LedgerMismatch[] = [];

  for (const { name, provider } of deps.providers) {
    const local = await transaction(async (executor) => {
      const [active] = await executor.execute(sql`
        SELECT EXISTS (
          SELECT 1 FROM payment WHERE provider = ${name}
             AND created_at >= ${from}::timestamptz AND created_at < ${to}::timestamptz
        ) AS active`);
      if (active?.["active"] !== true) return null;
      const payments = await executor.execute(sql`
        SELECT provider_ref, amount_minor, currency_code FROM payment
         WHERE provider = ${name} AND status = 'captured' AND provider_ref IS NOT NULL
           AND captured_at >= ${from}::timestamptz AND captured_at < ${to}::timestamptz`);
      const refunds = await executor.execute(sql`
        SELECT r.provider_ref, r.amount_minor, r.currency_code FROM refund r
          JOIN payment p ON p.id = r.payment_id
         WHERE p.provider = ${name} AND r.status = 'succeeded' AND r.provider_ref IS NOT NULL
           AND r.succeeded_at >= ${from}::timestamptz AND r.succeeded_at < ${to}::timestamptz`);
      const ledgerOf = (rows: readonly Record<string, unknown>[]): Ledger =>
        new Map(
          rows.map((raw) => {
            const row = LocalRow.parse(raw);
            return [
              row.provider_ref,
              { amountMinor: row.amount_minor, currency: row.currency_code },
            ];
          }),
        );
      return { payments: ledgerOf(payments), refunds: ledgerOf(refunds) };
    });
    if (local === null) continue;

    let remote: Awaited<ReturnType<typeof remoteLedgers>>;
    try {
      remote = await remoteLedgers(provider(), start);
    } catch (error) {
      logger.warn(
        {
          provider: name,
          error_name: error instanceof Error ? error.name : "unknown",
        },
        "payments.ledger_check_unavailable",
      );
      remote = null;
    }
    if (remote === null) {
      unavailable.push(name);
      logger.warn({ provider: name }, "payments.ledger_check_unavailable");
      continue;
    }
    checked.push(name);

    // Our side is the window's rows, widened by every row the processor names: a success the
    // processor reports is looked up among all our rows, never only the window's.
    const groups = new Map<string, number[]>();
    for (const [ours, theirs] of [
      [local.payments, remote.payments],
      [local.refunds, remote.refunds],
    ] as const) {
      const known = await transaction(async (executor) => {
        const found: Ledger = new Map(ours);
        for (const ref of theirs.keys()) {
          if (found.has(ref)) continue;
          const [row] = await executor.execute(sql`
            SELECT provider_ref, amount_minor, currency_code FROM payment
             WHERE provider = ${name} AND provider_ref = ${ref} AND status = 'captured'
            UNION ALL
            SELECT r.provider_ref, r.amount_minor, r.currency_code FROM refund r
              JOIN payment p ON p.id = r.payment_id
             WHERE p.provider = ${name} AND r.provider_ref = ${ref}
               AND r.status = 'succeeded'`);
          if (row !== undefined) {
            const parsed = LocalRow.parse(row);
            found.set(ref, {
              amountMinor: parsed.amount_minor,
              currency: parsed.currency_code,
            });
          }
        }
        return found;
      });
      for (const [key, [count = 0, l = 0, p = 0] = []] of compare(
        known,
        theirs,
      )) {
        const [c = 0, a = 0, b = 0] = groups.get(key) ?? [];
        groups.set(key, [c + count, a + l, b + p]);
      }
    }
    for (const [
      key,
      [count = 0, localMinor = 0, providerMinor = 0] = [],
    ] of groups) {
      const [currency = "", kind] = key.split("|") as [
        string,
        LedgerMismatchKind,
      ];
      const mismatch: LedgerMismatch = {
        provider: name,
        currency,
        kind,
        count,
        local_minor: localMinor,
        provider_minor: providerMinor,
      };
      mismatches.push(mismatch);
      logger.error(
        { ...mismatch, job: LEDGER_CHECK_JOB },
        LEDGER_MISMATCH_ALERT,
      );
      alert(LEDGER_MISMATCH_ALERT, mismatch, {
        fingerprint: [LEDGER_MISMATCH_ALERT, name, currency, kind],
      });
    }
    if (groups.size === 0) {
      logger.info(
        {
          provider: name,
          payments: local.payments.size,
          refunds: local.refunds.size,
          job: LEDGER_CHECK_JOB,
        },
        "payments.ledger_check_clean",
      );
    }
  }
  return { checked, unavailable, mismatches };
}
