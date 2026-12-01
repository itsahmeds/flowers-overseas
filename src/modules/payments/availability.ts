/**
 * `payment.provider_unavailable` (spec 014 §11, AC-20; TASK-501): three provider errors (5xx,
 * timeout or network failure, the adapters' `unavailable`) from one processor within five
 * minutes raise one alert, tagged with the processor, so the founder knows when to flip the
 * fallback. The fourth error in the same window raises nothing new (one issue per window).
 *
 * In memory, per process: one web replica (ADR-0018). The counter only counts and alerts: it
 * reads and writes no flag, and nothing switches processor because of it (§3).
 */
import { raiseLegacyAlert, type LegacyAlertRaiser } from "@/modules/ops";
import { logger } from "@/lib/logger";

import type { ProviderName } from "./processor.ts";
import { isProviderFailure } from "./provider.ts";

export const PROVIDER_UNAVAILABLE_ALERT = "payment.provider_unavailable";
/** The window errors are counted in. */
export const PROVIDER_ERROR_WINDOW_MS = 5 * 60_000;
/** Errors within the window that raise the alert. */
export const PROVIDER_ERROR_THRESHOLD = 3;

export interface ProviderErrorCounter {
  /** Counts one error from `provider` at `now`; true when this error raised the alert. */
  record(provider: ProviderName, now: Date): boolean;
}

/** A counter over `alert` (tests: a recording raiser). */
export function createProviderErrorCounter(
  alert: LegacyAlertRaiser = raiseLegacyAlert,
): ProviderErrorCounter {
  const errors = new Map<ProviderName, number[]>();
  const raisedAt = new Map<ProviderName, number>();
  return {
    record(provider, now) {
      const at = now.getTime();
      const recent = (errors.get(provider) ?? []).filter(
        (time) => at - time < PROVIDER_ERROR_WINDOW_MS,
      );
      recent.push(at);
      errors.set(provider, recent);
      const last = raisedAt.get(provider);
      if (
        recent.length < PROVIDER_ERROR_THRESHOLD ||
        (last !== undefined && at - last < PROVIDER_ERROR_WINDOW_MS)
      ) {
        return false;
      }
      raisedAt.set(provider, at);
      const fields = { provider, errors: recent.length };
      logger.error(fields, PROVIDER_UNAVAILABLE_ALERT);
      alert(PROVIDER_UNAVAILABLE_ALERT, fields, {
        fingerprint: [PROVIDER_UNAVAILABLE_ALERT, provider],
      });
      return true;
    },
  };
}

const processCounter = createProviderErrorCounter();

/** Counts `answer` against `provider` when it is an `unavailable` failure; returns it unchanged. */
export function countProviderError<T>(
  provider: ProviderName,
  answer: T,
  now: Date,
  counter: ProviderErrorCounter = processCounter,
): T {
  if (isProviderFailure(answer) && answer.failure === "unavailable") {
    counter.record(provider, now);
  }
  return answer;
}
