/**
 * `neon.usage_probe` (spec 002 §2 "Jobs", §11, AC-24; TASK-029): once a UTC day, read the Neon
 * project's compute and storage for this billing period, write one `db_usage_sample` row, and
 * warn at 70 % and 90 % of the free plan's cap (ADR-0015: the cap is a monitored guardrail).
 *
 *  - **No key, no failure.** Without `NEON_API_KEY` or `NEON_PROJECT_ID` the probe logs one `info`
 *    line and returns `skipped`; the job succeeds, so a fresh environment stays quiet.
 *  - **Idempotent per day.** `db_usage_sample_day_idx` holds one row per UTC day, so the write is
 *    an upsert on it: a second run on the same day replaces the day's numbers, never adds a row.
 *  - **Seconds, not hours** (TASK-021's carry-forward): the table stores Neon's own unit; the
 *    thresholds compare seconds with seconds, which is the same ratio as hours with hours.
 *  - **The higher of the two ratios** decides the level: compute past the cap suspends the
 *    database, storage past it blocks writes, and either ends the shop for the month.
 *
 * The 70 % and 90 % lines are spec 025's (`MONITOR.neonP3Percent`, `neonP2Percent`), so this
 * warning and the ops monitor's `db.usage_high` alert, which reads the row written here, agree.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { MONITOR } from "../config/alerts";
import type { DbTransaction } from "../lib/db";
import type { Logger } from "../lib/logger";

/**
 * Neon's Free plan per project (neon.com/pricing, read 2026-12-08): 100 CU-hours a month and
 * 1 GB of storage. One CU is one vCPU, so a CU-hour is 3 600 of the API's CPU seconds; storage
 * uses the decimal gigabyte, the smaller reading, so the warning comes early rather than late.
 */
export const NEON_FREE_PLAN = {
  computeSecondsCap: 100 * 3_600,
  storageBytesCap: 1_000_000_000,
} as const;

/** The two fields of `GET /api/v2/projects/{id}` the probe reads (zod at the boundary). */
export const NeonProjectResponse = z.object({
  project: z.object({
    compute_time_seconds: z.number().int().nonnegative(),
    synthetic_storage_size: z.number().int().nonnegative().default(0),
    consumption_period_start: z.iso.datetime({ offset: true }),
  }),
});

export interface UsageSample {
  readonly capturedAt: Date;
  /** `YYYY-MM-DD`, the UTC date the billing period started. */
  readonly periodStart: string;
  readonly computeSecondsUsed: number;
  readonly computeSecondsCap: number;
  readonly storageBytes: number;
}

export type UsageLevel = "ok" | "warn_70" | "warn_90";

export type UsageProbeResult =
  | { readonly status: "skipped"; readonly reason: "no_api_key" }
  | {
      readonly status: "sampled";
      readonly sample: UsageSample;
      readonly percent: number;
      readonly level: UsageLevel;
    };

export interface UsageProbeDeps {
  readonly apiKey: string | undefined;
  readonly projectId: string | undefined;
  readonly now: Date;
  readonly fetch: typeof fetch;
  readonly writeSample: (sample: UsageSample) => Promise<void>;
  readonly log: Pick<Logger, "info" | "warn">;
  readonly captureWarning: (
    signal: string,
    fields: Readonly<Record<string, unknown>>,
  ) => void;
}

const NEON_API = "https://console.neon.tech/api/v2";

/** The higher of the compute and storage ratios, in percent, rounded to one decimal. Pure. */
export function usagePercent(sample: UsageSample): number {
  const ratio = Math.max(
    sample.computeSecondsUsed / sample.computeSecondsCap,
    sample.storageBytes / NEON_FREE_PLAN.storageBytesCap,
  );
  return Math.round(ratio * 1000) / 10;
}

/** `warn_90` from 90 %, `warn_70` from 70 %, otherwise `ok`. Pure. */
export function usageLevel(percent: number): UsageLevel {
  if (percent >= MONITOR.neonP2Percent) return "warn_90";
  if (percent >= MONITOR.neonP3Percent) return "warn_70";
  return "ok";
}

/** The sample a parsed Neon response makes at `now`. Pure. */
export function sampleFrom(
  response: z.infer<typeof NeonProjectResponse>,
  now: Date,
): UsageSample {
  return {
    capturedAt: now,
    periodStart: new Date(response.project.consumption_period_start)
      .toISOString()
      .slice(0, 10),
    computeSecondsUsed: response.project.compute_time_seconds,
    computeSecondsCap: NEON_FREE_PLAN.computeSecondsCap,
    storageBytes: response.project.synthetic_storage_size,
  };
}

/** One probe run. Throws on an API error or an unexpected body, so pg-boss retries the job. */
export async function runNeonUsageProbe(
  deps: UsageProbeDeps,
): Promise<UsageProbeResult> {
  if (!deps.apiKey || !deps.projectId) {
    deps.log.info(
      { job: "neon.usage_probe", status: "skipped" },
      "neon.usage_probe skipped: NEON_API_KEY or NEON_PROJECT_ID is unset",
    );
    return { status: "skipped", reason: "no_api_key" };
  }
  const response = await deps.fetch(
    `${NEON_API}/projects/${encodeURIComponent(deps.projectId)}`,
    {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${deps.apiKey}`,
      },
    },
  );
  if (!response.ok) {
    throw new Error(`neon.usage_probe: Neon API answered ${response.status}`);
  }
  const sample = sampleFrom(
    NeonProjectResponse.parse(await response.json()),
    deps.now,
  );
  await deps.writeSample(sample);
  const percent = usagePercent(sample);
  const level = usageLevel(percent);
  const fields = {
    job: "neon.usage_probe",
    percent,
    computeSecondsUsed: sample.computeSecondsUsed,
    computeSecondsCap: sample.computeSecondsCap,
    storageBytes: sample.storageBytes,
    periodStart: sample.periodStart,
  };
  if (level === "ok") {
    deps.log.info(fields, "neon.usage_probe sampled");
  } else {
    deps.log.warn({ ...fields, level }, "neon.usage_probe: usage is high");
    deps.captureWarning(`neon.usage_${level === "warn_90" ? 90 : 70}`, fields);
  }
  return { status: "sampled", sample, percent, level };
}

/** The day's row, inserted or replaced on `db_usage_sample_day_idx` (AC-24 "idempotent"). */
export async function writeUsageSample(
  db: DbTransaction,
  sample: UsageSample,
): Promise<void> {
  await db.execute(sql`
    INSERT INTO db_usage_sample
      (captured_at, period_start, compute_seconds_used, compute_seconds_cap, storage_bytes, source)
    VALUES (${sample.capturedAt.toISOString()}::timestamptz, ${sample.periodStart}::date,
            ${sample.computeSecondsUsed}::bigint, ${sample.computeSecondsCap}::bigint,
            ${sample.storageBytes}::bigint, 'neon_api')
    ON CONFLICT (((captured_at AT TIME ZONE 'UTC')::date)) DO UPDATE SET
      captured_at = excluded.captured_at,
      period_start = excluded.period_start,
      compute_seconds_used = excluded.compute_seconds_used,
      compute_seconds_cap = excluded.compute_seconds_cap,
      storage_bytes = excluded.storage_bytes,
      source = excluded.source`);
}
