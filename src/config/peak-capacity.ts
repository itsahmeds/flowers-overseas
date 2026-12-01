/**
 * @purpose Peak capacity jobs' numbers: alert thresholds, digest lead days, watch and purge windows
 * @spec 024
 *
 * Spec 024 §5.2 "Jobs" and §13 Q8's defaults as data (TASK-499). The capacity jobs compare against
 * these and nothing else, so a changed threshold or lead time is one edit here.
 */

/** §13 Q8: ops alerts when held first reaches these percentages of a date's effective capacity. */
export const CAPACITY_ALERT_THRESHOLDS = [80, 100] as const;
export type CapacityAlertThreshold = (typeof CAPACITY_ALERT_THRESHOLDS)[number];

/** §13 Q8: the peak readiness digest goes out exactly this many days before each peak row. */
export const PEAK_READINESS_LEAD_DAYS = [14, 3] as const;
export type PeakReadinessLead = (typeof PEAK_READINESS_LEAD_DAYS)[number];

/** §5.2: the hour, UTC, from which the day's `peak.readiness` runs. */
export const PEAK_READINESS_HOUR_UTC = 7;

/**
 * How many destination days `capacity.watch` looks at, today first: the florist screen's 60 days
 * (§2 "Florist area"), so every date a florist or admin can edit is watched.
 */
export const CAPACITY_WATCH_DAYS = 60;

/** §5.2 `delivery.cutoff_purge`: the purges it schedules lie within this many hours of the run. */
export const CUTOFF_PURGE_HORIZON_HOURS = 48;

/** How often, in minutes, the minute tick asks `delivery.cutoff_purge` to plan the next purges. */
export const CUTOFF_PURGE_PLAN_EVERY_MINUTES = 15;
