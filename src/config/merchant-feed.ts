/**
 * @purpose The Google feed parity check's schedule, sample size and empty-feed warning
 * @spec 046
 *
 * The numbers of `merchant.feed.verify` (spec 046 §5.2 "`src/jobs`", §11; AC-21; TASK-454), in one
 * place: it runs once a day from 04:00 Europe/Amsterdam (before the runbook's recommended 06:00
 * Merchant Center fetch), checks at most 50 items of a feed (a rotating sample beyond that), and
 * warns when a flagged feed has served zero items on two consecutive daily runs.
 *
 * No database or flag is read here (`pnpm check:no-db`).
 */

/** The zone whose local date keys a run and whose clock starts it. */
export const FEED_VERIFY_TIME_ZONE = "Europe/Amsterdam";

/** The local hour from which the day's run is enqueued. */
export const FEED_VERIFY_HOUR = 4;

/** At most this many items are fetched per feed per run. */
export const FEED_VERIFY_SAMPLE_SIZE = 50;

/** A flagged feed with zero items on this many consecutive runs raises `merchant.feed_empty`. */
export const FEED_EMPTY_RUNS_TO_WARN = 2;

/** Each page or image GET gives up after this long (the site probes' own timeout). */
export const FEED_VERIFY_TIMEOUT_MS = 10_000;

/** The User-Agent of the check's GETs, so the edge's logs tell them apart from a crawler. */
export const FEED_VERIFY_USER_AGENT = "fo-feed-check/1";
