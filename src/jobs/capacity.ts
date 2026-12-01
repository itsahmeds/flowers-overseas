/**
 * Spec 024's three jobs as the worker runs them (§5.2 "Jobs", §11; AC-21, AC-25, AC-26, AC-33;
 * TASK-499): the production wiring of `geo/db/capacity-jobs.ts`.
 *
 *  - `capacity.watch {}`: once a minute from the tick. A date that changed state purges its
 *    destination's `delivery:{iso2}` once; a `live` date first reaching 80 % or 100 % sends A2
 *    to the founder (the notification pipeline's key `job:capacity.watch:{iso2}:{date}:{threshold}`
 *    makes it once) and raises `capacity.threshold_80` or `capacity.threshold_100` through
 *    `raiseAlert` (TASK-527): one `/admin/alerts` row per country and date, and its Sentry event.
 *  - `peak.readiness {}`: once per UTC day from 07:00. A3 for every `live` destination's peak
 *    row exactly 14 or 3 days ahead (`job:peak.readiness:{iso2}:{date}:{lead}`, once each). A
 *    digest that could not leave (email held) fails the run, so pg-boss runs it again.
 *  - `delivery.cutoff_purge`: `{}` plans, every 15 minutes, one keyed delayed job per instant
 *    in the next 48 hours at which a `live` destination's dates change (its midnights, cutoffs and
 *    peak order-bys); `{ countryIso, at }` is that job, and purges `delivery:{iso2}`.
 *
 * Log lines, the alert row and its Sentry event carry the country, the date and counts, never a
 * person.
 */
import {
  CUTOFF_PURGE_HORIZON_HOURS,
  type CapacityAlertThreshold,
} from "../config/peak-capacity";
import { invalidate } from "../lib/cache";
import { type DbTransaction, withSystemContext } from "../lib/db";
import { type Logger, logger as defaultLogger } from "../lib/logger";
import { capacityFlagOn } from "../modules/geo";
import {
  type CapacityJobTransaction,
  type CapacityThresholdCrossed,
  type CapacityWatchResult,
  cutoffPurgeSchedules,
  peakReadinessDue,
  runCapacityWatch,
} from "../modules/geo/db/capacity-jobs";
import { cutoffPurgeInstants } from "../modules/geo/delivery/watch";
import { sendOpsJobNotification } from "../modules/notifications";
import { type AlertInput, type AlertName, raiseAlert } from "../modules/ops";
import type { OrderExecutor } from "../modules/orders";

/** A Drizzle transaction as the notification pipeline's executor. */
function executorOf(db: DbTransaction): OrderExecutor {
  return {
    async execute(query) {
      const rows: unknown = await db.execute(query);
      return rows as never;
    },
  };
}

function systemTransaction(job: string): CapacityJobTransaction {
  return (fn) => withSystemContext(job, (db) => fn(executorOf(db)));
}

/** Each threshold's registered alert (spec 025 registry; TASK-527). */
export const CAPACITY_ALERT_NAMES = {
  80: "capacity.threshold_80",
  100: "capacity.threshold_100",
} as const satisfies Record<CapacityAlertThreshold, AlertName>;

/** The A2 key of a crossing: once per country, date and threshold. */
export function capacityAlertKey(crossed: CapacityThresholdCrossed): string {
  return `${crossed.iso2}:${crossed.date}:${String(crossed.threshold)}`;
}

/**
 * What `raiseAlert` gets for a crossing: the country and date as the sub-key (so each date is its
 * own row) and counts only, nothing about a person.
 */
export function capacityAlertInput(
  crossed: CapacityThresholdCrossed,
): AlertInput {
  return {
    subKey: `${crossed.iso2.toLowerCase()}:${crossed.date}`,
    context: {
      country: crossed.iso2,
      delivery_date: crossed.date,
      percent: crossed.threshold,
      held: crossed.held,
      effective: crossed.effective,
    },
  };
}

export interface CapacityAlertDeps {
  /** A2 for one key through the notification pipeline: how many messages this call sent. */
  readonly sendA2: (jobId: string) => Promise<number>;
  readonly raise: (name: AlertName, input: AlertInput) => Promise<unknown>;
}

/**
 * The watch's `alert`: A2 once per key, then the threshold's alert, so a repeat the pipeline
 * refused raises nothing and the one email, the one row and the one Sentry event go together. A
 * throw from A2 raises nothing and leaves the threshold unrecorded for the next run.
 */
export function capacityAlerter(
  deps: CapacityAlertDeps,
): (crossed: CapacityThresholdCrossed) => Promise<boolean> {
  return async (crossed) => {
    if ((await deps.sendA2(capacityAlertKey(crossed))) === 0) return false;
    await deps.raise(
      CAPACITY_ALERT_NAMES[crossed.threshold],
      capacityAlertInput(crossed),
    );
    return true;
  };
}

/** The production alerter: the real pipeline and `raiseAlert`. */
export const sendCapacityAlert = capacityAlerter({
  sendA2: async (jobId) => {
    const outcome = await withSystemContext("capacity.watch", (db) =>
      sendOpsJobNotification(executorOf(db), { job: "capacity.watch", jobId }),
    );
    return outcome.sent;
  },
  raise: (name, input) => raiseAlert(name, input),
});

/** One `capacity.watch` run with the production dependencies. */
export function runCapacityWatchJob(
  log: Logger = defaultLogger,
): Promise<CapacityWatchResult> {
  return runCapacityWatch({
    transaction: systemTransaction("capacity.watch"),
    capacityGate: capacityFlagOn,
    invalidate,
    alert: sendCapacityAlert,
    now: () => new Date(),
    log,
  });
}

export interface PeakReadinessDeps {
  readonly transaction: CapacityJobTransaction;
  /** A3 for one key, idempotent on it: how many messages this call sent. */
  readonly send: (jobId: string) => Promise<number>;
  readonly now: () => Date;
  readonly log: Logger;
}

/** One `peak.readiness` run: A3 per due peak date; throws when any could not be sent. */
export async function runPeakReadiness(
  deps: PeakReadinessDeps,
): Promise<{ readonly sent: number }> {
  const now = deps.now();
  const due = await deps.transaction((db) => peakReadinessDue(db, now));
  let sent = 0;
  let failed = 0;
  for (const digest of due) {
    const fields = {
      iso2: digest.iso2,
      date: digest.date,
      lead: digest.lead,
    };
    try {
      const count = await deps.send(
        `${digest.iso2}:${digest.date}:${String(digest.lead)}`,
      );
      if (count > 0) deps.log.info(fields, "peak.readiness_sent");
      sent += count;
    } catch (error) {
      failed += 1;
      deps.log.warn(
        {
          ...fields,
          error_class: error instanceof Error ? error.name : "unknown",
        },
        "peak.readiness_not_sent",
      );
    }
  }
  if (failed > 0) {
    throw new Error(`PEAK_READINESS_NOT_SENT: ${String(failed)} digest(s)`);
  }
  return { sent };
}

/** One `peak.readiness` run with the production dependencies. */
export function runPeakReadinessJob(
  log: Logger = defaultLogger,
): Promise<{ readonly sent: number }> {
  return runPeakReadiness({
    transaction: systemTransaction("peak.readiness"),
    send: async (jobId) =>
      (
        await withSystemContext("peak.readiness", (db) =>
          sendOpsJobNotification(executorOf(db), {
            job: "peak.readiness",
            jobId,
          }),
        )
      ).sent,
    now: () => new Date(),
    log,
  });
}

/** One purge to schedule: a `live` destination and the instant its dates change. */
export interface CutoffPurge {
  readonly countryIso: string;
  readonly at: Date;
}

/** The purges of the next `CUTOFF_PURGE_HORIZON_HOURS`, every `live` destination's. */
export async function planCutoffPurges(
  transaction: CapacityJobTransaction,
  now: Date,
): Promise<CutoffPurge[]> {
  // A day back, so an order-by of today is read in every zone ahead of UTC.
  const from = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
  const schedules = await transaction((db) => cutoffPurgeSchedules(db, from));
  return schedules.flatMap((schedule) =>
    cutoffPurgeInstants(schedule, now, CUTOFF_PURGE_HORIZON_HOURS).map(
      (at) => ({ countryIso: schedule.iso2, at }),
    ),
  );
}

/** `delivery.cutoff_purge`: plan (`{}`) or purge one destination at its instant. */
export async function runCutoffPurgeJob(
  payload: { readonly countryIso?: string | undefined },
  enqueue: (purge: CutoffPurge) => Promise<unknown>,
  log: Logger = defaultLogger,
): Promise<void> {
  if (payload.countryIso !== undefined) {
    await invalidate([`delivery:${payload.countryIso}`]);
    log.info({ iso2: payload.countryIso }, "delivery.cutoff_purged");
    return;
  }
  const purges = await planCutoffPurges(
    systemTransaction("delivery.cutoff_purge"),
    new Date(),
  );
  for (const purge of purges) await enqueue(purge);
}
