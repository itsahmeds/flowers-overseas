/**
 * The search insights writer and its boot hook (spec 045 §2.10, §5.2 "`src/instrumentation.ts`",
 * §11; AC-24; TASK-407).
 *
 *  - `writeSearchInsights(batch, db)`: one `INSERT … ON CONFLICT DO UPDATE` per table, the rows
 *    passed as one JSON parameter (`jsonb_to_recordset`), so a batch of any size is exactly two
 *    statements and never a parameter list. A locale the `locale` table does not hold is skipped
 *    rather than failing the whole batch on its foreign key. Each transaction waits at most
 *    `LOCK_TIMEOUT` for a lock and `STATEMENT_TIMEOUT` for a statement, so a locked table fails the
 *    flush quickly instead of holding a connection.
 *  - `startSearchInsights()`: in the web process, with a database, installs the process's
 *    recorder, flushes it every `insights.flushSeconds` (an unref'd timer) and once more on
 *    `SIGTERM`. With no `DATABASE_URL` it installs nothing and insights are off. Next's own
 *    `SIGTERM` handler drains and exits; the last flush races it, so a shutdown loses at most the
 *    counts of the moment, as §2.10's "a crash loses at most a minute" allows.
 *
 * Logs carry counts and an error class only, never a query (§8). It imports the recorder's own file,
 * not the search barrel, so the boot hook loads none of the results page's components.
 */
import { sql } from "drizzle-orm";

import {
  INSIGHTS_FLUSH_MS,
  type InsightsBatch,
  type InsightsRecorder,
  insightsRecorder,
  installSearchInsights,
  searchInsightsRecorder,
} from "@/modules/search/insights";

import { withSystemContext } from "./db";
import { logger } from "./logger";

/** The system context's job name for the flush (`system:search.insights_flush`). */
export const INSIGHTS_FLUSH_JOB = "search.insights_flush";

/** 128 + SIGTERM's number: the exit code a process killed by the signal reports. */
const SIGTERM_EXIT = 143;

const LOCK_TIMEOUT = "5s";
const STATEMENT_TIMEOUT = "15s";

/** What the writer runs its statements through: a `withSystemContext` transaction. */
export interface InsightsDb {
  execute(query: ReturnType<typeof sql>): Promise<unknown>;
}

/** Writes one batch: one statement per table (AC-24). */
export async function writeSearchInsights(
  batch: InsightsBatch,
  db: InsightsDb,
): Promise<void> {
  await db.execute(
    sql`SELECT set_config('lock_timeout', ${LOCK_TIMEOUT}, true), set_config('statement_timeout', ${STATEMENT_TIMEOUT}, true)`,
  );
  if (batch.queries.length > 0) {
    const rows = JSON.stringify(
      batch.queries.map((row) => ({
        day: row.day,
        locale_code: row.locale,
        destination_iso2: row.destination,
        query_norm: row.query,
        outcome: row.outcome,
        searches: row.searches,
      })),
    );
    await db.execute(sql`
      INSERT INTO public.search_query_daily AS t
        (day, locale_code, destination_iso2, query_norm, outcome, searches)
      SELECT r.day, r.locale_code, r.destination_iso2, r.query_norm, r.outcome, r.searches
        FROM jsonb_to_recordset(${rows}::text::jsonb) AS r(
          day date, locale_code text, destination_iso2 text, query_norm text, outcome text,
          searches integer)
       WHERE EXISTS (SELECT 1 FROM public.locale l WHERE l.code = r.locale_code)
      ON CONFLICT (day, locale_code, destination_iso2, query_norm, outcome)
      DO UPDATE SET searches = t.searches + EXCLUDED.searches`);
  }
  if (batch.totals.length > 0) {
    const rows = JSON.stringify(
      batch.totals.map((row) => ({
        day: row.day,
        locale_code: row.locale,
        destination_iso2: row.destination,
        searches: row.searches,
        no_result_searches: row.noResults,
        withheld_searches: row.withheld,
      })),
    );
    await db.execute(sql`
      INSERT INTO public.search_day_total AS t
        (day, locale_code, destination_iso2, searches, no_result_searches, withheld_searches)
      SELECT r.day, r.locale_code, r.destination_iso2, r.searches, r.no_result_searches,
             r.withheld_searches
        FROM jsonb_to_recordset(${rows}::text::jsonb) AS r(
          day date, locale_code text, destination_iso2 text, searches integer,
          no_result_searches integer, withheld_searches integer)
       WHERE EXISTS (SELECT 1 FROM public.locale l WHERE l.code = r.locale_code)
      ON CONFLICT (day, locale_code, destination_iso2)
      DO UPDATE SET searches = t.searches + EXCLUDED.searches,
                    no_result_searches = t.no_result_searches + EXCLUDED.no_result_searches,
                    withheld_searches = t.withheld_searches + EXCLUDED.withheld_searches`);
  }
}

/** The process's recorder over the database, in the system context. */
export function databaseInsightsRecorder(): InsightsRecorder {
  return insightsRecorder({
    write: (batch) =>
      withSystemContext(INSIGHTS_FLUSH_JOB, (db) =>
        writeSearchInsights(batch, db),
      ),
    // The alert goes through the hook the results page installs (`installInsightsAlert`): this
    // file is loaded by `instrumentation.ts`, whose bundle must not carry the ops module.
    log: logger,
  });
}

/**
 * Boot hook (`instrumentation.ts`): installs the recorder and its flush timer once per process,
 * only with a database. Returns whether insights are on.
 */
export function startSearchInsights(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  if ((environment["DATABASE_URL"] ?? "") === "") return false;
  if (searchInsightsRecorder() !== undefined) return true;
  const recorder = databaseInsightsRecorder();
  installSearchInsights(recorder);
  const timer = setInterval(() => {
    void recorder.flush();
  }, INSIGHTS_FLUSH_MS);
  timer.unref();
  process.once("SIGTERM", () => {
    // Next's server exits on its own SIGTERM handler once it has drained; with no other handler
    // (a bare `node` process) this one keeps the default and exits after the last flush.
    void recorder.flush().then(() => {
      if (process.listenerCount("SIGTERM") === 0) process.exit(SIGTERM_EXIT);
    });
  });
  return true;
}
