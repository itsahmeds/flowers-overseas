/**
 * Asking for a `search.rank_signals` run after a change that can move a margin band (spec 045
 * §5.2 "`src/jobs`"; AC-18; TASK-405): a price superseded (one country), or a florist's mapping,
 * status or coverage saved (every country, since a florist can cover several).
 *
 * The run starts 60 s later under a `singletonKey` (the country, or `all`) on the job's `short`
 * queue, so a burst of edits waits as one job. Asking never fails the edit that asked: the hourly
 * run is the backstop, so an enqueue error is logged (its class only) and swallowed.
 */
import { logger } from "../lib/logger";

import {
  RANK_SIGNALS_DELAY_SECONDS,
  RANK_SIGNALS_JOB,
} from "./rank-signals-config";

/** The payload and the queue options of one request. */
export function rankSignalsRequest(
  countryIso: string | undefined,
  now: Date,
): {
  readonly payload: Record<string, never> | { countryIso: string };
  readonly options: {
    readonly requestId: string;
    readonly singletonKey: string;
    readonly startAfter: Date;
  };
} {
  return {
    payload: countryIso === undefined ? {} : { countryIso },
    options: {
      requestId: `system:${RANK_SIGNALS_JOB}`,
      singletonKey: countryIso ?? "all",
      startAfter: new Date(now.getTime() + RANK_SIGNALS_DELAY_SECONDS * 1_000),
    },
  };
}

/** Enqueue one run for `countryIso`, or for every country when it is absent. Never throws. */
export async function requestRankSignals(countryIso?: string): Promise<void> {
  try {
    const { enqueue, ensureQueue, withBoss } = await import("./runtime");
    const request = rankSignalsRequest(countryIso, new Date());
    await withBoss(async (boss) => {
      await ensureQueue(boss, RANK_SIGNALS_JOB);
      await enqueue(boss, RANK_SIGNALS_JOB, request.payload, request.options);
    });
  } catch (error) {
    logger.warn(
      {
        event: `${RANK_SIGNALS_JOB}.enqueue_failed`,
        error_class: error instanceof Error ? error.name : "Error",
      },
      "search rank signals enqueue failed",
    );
  }
}
