/**
 * The `search.rank_signals` job's name and numbers (spec 045 §5.2, §11; TASK-405), in a file with
 * no imports, so the enqueue helper an admin action loads never pulls in the job's database code.
 */
export const RANK_SIGNALS_JOB = "search.rank_signals";
/** §11: the alert after this many consecutive failures of one country. */
export const RANK_SIGNALS_ALERT_AFTER = 3;
/** §5.2: an enqueued run waits this long, so a burst of edits is one run. */
export const RANK_SIGNALS_DELAY_SECONDS = 60;
