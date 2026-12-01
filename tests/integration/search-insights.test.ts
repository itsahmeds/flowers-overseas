/**
 * Spec 045's search insights against a migrated PG16 (TASK-407, TASK-408):
 *
 *  - T-32 (AC-32, the `search_insights` half): `0064_search_insights` up, down, up restores the
 *    schema and retention facts exactly; the CHECKs refuse a `query_norm` of `ul lipowa 5` and of
 *    `a`, a lower-case destination, and a `no_result_searches` or `withheld_searches` above
 *    `searches`; RLS: the system writes, an admin reads, a customer and a partner see nothing.
 *  - T-24 (AC-24, the database half): 5 searches of `roses` and 2 of `anna kowalska` on
 *    `/en/search?to=pl`, one flush: one query row (`roses`, `results`, 5), no row with `kowalska`,
 *    totals 7 and 2 withheld, and exactly one statement per table; a second flush adds to the same
 *    rows; a locked table fails the flush within the lock timeout and the search never waits;
 *    `retention.sweep` deletes query rows of day 91 and keeps day 90, totals of day 401 and keeps
 *    day 400.
 *  - T-25 (AC-25, the database half): with query rows over 40 days, the 7, 30 and 90-day windows
 *    list exactly the queries summed to at least 3, ordered by searches then query; the no-result
 *    table only `none` rows; the withheld count is the sum of `withheld_searches`; one view writes
 *    one `search_insights.viewed` audit row.
 *
 * Local disposable server only (`support/scratch-db.ts`). No real person: reserved fiction only.
 */
import { randomUUID } from "node:crypto";

import type { SQL } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runRetentionSweep } from "../../src/jobs/retention.ts";
import { writeSearchInsights } from "../../src/lib/search-insights.ts";
import { logAdminRead } from "../../src/modules/admin/audit.ts";
import {
  parseSearchInsightsQuery,
  searchInsights,
  searchInsightsViewId,
} from "../../src/modules/admin/search-insights.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";
import {
  type InsightsBatch,
  insightsRecorder,
  searchPage,
} from "../../src/modules/search/index.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import {
  asApp,
  pgFailure,
  probeLocalServer,
  rolledBack,
  runner,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
} from "./support/scratch-db.ts";
import { runnerOf, sqlText } from "./support/sql-runner.ts";

const server = await probeLocalServer();
const BEFORE = "0063";
const DAY_MS = 86_400_000;

/** The schema and retention facts a round trip must restore exactly. */
async function schemaFacts(sql: Sql): Promise<string[]> {
  const rows = await sql<{ fact: string }[]>`
    SELECT 'column ' || table_name || '.' || column_name || ' ' || data_type || ' '
           || is_nullable || ' ' || coalesce(column_default, '') AS fact
      FROM information_schema.columns WHERE table_schema = 'public'
    UNION ALL
    SELECT 'policy ' || tablename || '.' || policyname || ' ' || cmd || ' ' || coalesce(qual, '')
      FROM pg_policies WHERE schemaname = 'public'
    UNION ALL
    SELECT 'index ' || indexname || ' ' || indexdef FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL
    SELECT 'constraint ' || conname || ' ' || pg_get_constraintdef(c.oid)
      FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
     WHERE n.nspname = 'public'
    UNION ALL
    SELECT 'trigger ' || event_object_table || '.' || trigger_name
      FROM information_schema.triggers WHERE trigger_schema = 'public'
    UNION ALL
    SELECT 'retention ' || key || ' ' || coalesce(retention_days::text, '') || ' ' || action
      FROM retention_policy
    ORDER BY 1`;
  return rows.map((row) => row.fact);
}

function dayOf(now: Date, daysAgo: number): string {
  return new Date(now.getTime() - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

describe.skipIf(server.url === undefined)(
  `spec 045 — 0064 up, down, up, the CHECKs and RLS${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "searchins_rt");
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-32: the down restores the previous schema and retention rows exactly", async () => {
      await runner(scratch.url, ["--down", "--to", BEFORE]);
      const before = await schemaFacts(scratch.sql);
      expect(before.some((fact) => fact.includes("search_query_daily"))).toBe(
        false,
      );
      expect(before.some((fact) => fact.includes("search_day_total"))).toBe(
        false,
      );

      await runner(scratch.url);
      const up = await schemaFacts(scratch.sql);
      expect(up).toContain("retention search_query_daily 90 delete");
      expect(up).toContain("retention search_day_total 400 delete");
      expect(up.filter((fact) => fact.startsWith("policy search_"))).toEqual([
        "policy search_day_total.search_day_total_admin SELECT (app_current_role() = 'admin'::text)",
        "policy search_day_total.search_day_total_system ALL (app_current_role() = 'system'::text)",
        "policy search_query_daily.search_query_daily_admin SELECT (app_current_role() = 'admin'::text)",
        "policy search_query_daily.search_query_daily_system ALL (app_current_role() = 'system'::text)",
      ]);
      // No audit trigger, no identifier column, no time of day (§5.1, §8).
      expect(up.filter((fact) => fact.startsWith("trigger search_"))).toEqual(
        [],
      );
      expect(
        up
          .filter((fact) =>
            /^column search_(query_daily|day_total)\./u.test(fact),
          )
          .map((fact) => fact.split(" ")[1]),
      ).toEqual([
        "search_day_total.day",
        "search_day_total.destination_iso2",
        "search_day_total.locale_code",
        "search_day_total.no_result_searches",
        "search_day_total.searches",
        "search_day_total.withheld_searches",
        "search_query_daily.day",
        "search_query_daily.destination_iso2",
        "search_query_daily.locale_code",
        "search_query_daily.outcome",
        "search_query_daily.query_norm",
        "search_query_daily.searches",
      ]);

      await runner(scratch.url, ["--down", "--to", BEFORE]);
      expect(await schemaFacts(scratch.sql)).toEqual(before);

      await runner(scratch.url);
      expect(await schemaFacts(scratch.sql)).toEqual(up);
    }, 300_000);

    it("T-32: the CHECKs refuse a stored name or address shape and impossible totals", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        await tx`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English')`;
        const query = (norm: string, destination = "PL") =>
          pgFailure(
            tx,
            (sp) =>
              sp`INSERT INTO search_query_daily
                   (day, locale_code, destination_iso2, query_norm, outcome, searches)
                 VALUES ('2027-03-10', 'en', ${destination}, ${norm}, 'results', 1)`,
          );
        expect((await query("ul lipowa 5")).constraint).toBe(
          "search_query_daily_query_norm_check",
        );
        expect((await query("a")).constraint).toBe(
          "search_query_daily_query_norm_check",
        );
        expect((await query("anna maria kowalska ul lipowa")).constraint).toBe(
          "search_query_daily_query_norm_check",
        );
        expect((await query("x".repeat(41))).constraint).toBe(
          "search_query_daily_query_norm_check",
        );
        expect((await query("roses", "pl")).constraint).toBe(
          "search_query_daily_destination_iso2_check",
        );
        const total = (searches: number, none: number, withheld: number) =>
          pgFailure(
            tx,
            (sp) =>
              sp`INSERT INTO search_day_total
                   (day, locale_code, destination_iso2, searches, no_result_searches,
                    withheld_searches)
                 VALUES ('2027-03-10', 'en', 'PL', ${searches}, ${none}, ${withheld})`,
          );
        expect((await total(2, 3, 0)).constraint).toBe(
          "search_day_total_no_result_searches_check",
        );
        expect((await total(2, 0, 3)).constraint).toBe(
          "search_day_total_withheld_searches_check",
        );
        // The shapes isStorableQuery keeps are accepted.
        await tx`INSERT INTO search_query_daily
                   (day, locale_code, destination_iso2, query_norm, outcome, searches)
                 VALUES ('2027-03-10', 'en', 'PL', 'roses', 'results', 1),
                        ('2027-03-10', 'en', 'PL', 'roses anna', 'none', 1)`;
      });
    });

    it("RLS: the system writes, an admin reads, a customer and a partner see nothing", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        await tx`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English')`;
        await tx`INSERT INTO search_day_total
                   (day, locale_code, destination_iso2, searches, no_result_searches,
                    withheld_searches)
                 VALUES ('2027-03-10', 'en', 'PL', 3, 1, 1)`;
        for (const role of ["customer", "partner", "public"]) {
          await tx.savepoint(async (sp) => {
            await asApp(sp, { role, userId: randomUUID() });
            const seen = await sp`SELECT 1 FROM search_day_total`;
            expect(seen.length, role).toBe(0);
            const refused = await pgFailure(
              sp,
              (inner) =>
                inner`INSERT INTO search_day_total
                        (day, locale_code, destination_iso2, searches, no_result_searches,
                         withheld_searches)
                      VALUES ('2027-03-11', 'en', 'PL', 1, 0, 0)`,
            );
            expect(refused.code, role).toBe("42501");
            await sp.unsafe("RESET ROLE");
          });
        }
        await tx.savepoint(async (sp) => {
          await asApp(sp, { role: "admin", userId: randomUUID() });
          expect((await sp`SELECT searches FROM search_day_total`).length).toBe(
            1,
          );
          // No write policy for an admin: a DELETE reaches no row.
          expect(
            (await sp`DELETE FROM search_day_total RETURNING 1`).length,
          ).toBe(0);
          await sp.unsafe("RESET ROLE");
          expect((await sp`SELECT 1 FROM search_day_total`).length).toBe(1);
        });
      });
    });
  },
);

describe.skipIf(server.url === undefined)(
  `spec 045 — the flush, retention and the admin windows${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "searchins");
      await scratch.sql`INSERT INTO locale (code, bcp47, name) VALUES
        ('en', 'en', 'English'), ('de', 'de-DE', 'Deutsch')`;
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    /** Writes a batch as the process does: one system transaction, every statement recorded. */
    async function flushTo(batch: InsightsBatch): Promise<string[]> {
      const statements: string[] = [];
      await scratch.sql.begin(async (tx) => {
        await asApp(tx, { role: "system" });
        const inner = runnerOf(tx);
        await writeSearchInsights(batch, {
          execute: (query: SQL) => {
            statements.push(sqlText(query));
            return inner.execute(query);
          },
        });
      });
      return statements;
    }

    it("T-24: 5 × roses and 2 × anna kowalska, one flush: one query row, totals 7 and 2 withheld, one statement per table", async () => {
      const now = Date.parse("2027-03-10T10:00:00.000Z");
      let statements: string[] = [];
      const recorder = insightsRecorder({
        now: () => now,
        write: async (batch) => {
          statements = await flushTo(batch);
        },
      });
      const deps = {
        insights: recorder,
        log: { info: () => undefined },
        slow: { record: () => undefined },
      };
      for (let i = 0; i < 5; i += 1) {
        await searchPage("en", { q: "roses", to: "pl" }, deps);
      }
      for (let i = 0; i < 2; i += 1) {
        await searchPage("en", { q: "anna kowalska", to: "pl" }, deps);
      }
      await recorder.flush();

      const perTable = (table: string) =>
        statements.filter((text) =>
          text.includes(`INSERT INTO public.${table}`),
        ).length;
      expect(perTable("search_query_daily")).toBe(1);
      expect(perTable("search_day_total")).toBe(1);
      expect(statements).toHaveLength(3); // the two inserts and the timeouts

      const queries = await scratch.sql`
        SELECT day::text, locale_code, destination_iso2, query_norm, outcome, searches
          FROM search_query_daily ORDER BY query_norm`;
      expect(queries).toEqual([
        {
          day: "2027-03-10",
          locale_code: "en",
          destination_iso2: "PL",
          query_norm: "roses",
          outcome: "results",
          searches: 5,
        },
      ]);
      const kowalska = await scratch.sql`
        SELECT 1 FROM search_query_daily WHERE query_norm LIKE '%kowalska%'`;
      expect(kowalska.length).toBe(0);
      const totals = await scratch.sql`
        SELECT searches, no_result_searches, withheld_searches FROM search_day_total`;
      expect(totals).toEqual([
        { searches: 7, no_result_searches: 2, withheld_searches: 2 },
      ]);

      // A second flush adds to the same rows.
      await searchPage("en", { q: "roses", to: "pl" }, deps);
      await recorder.flush();
      const again = await scratch.sql`
        SELECT (SELECT searches FROM search_query_daily) AS query,
               (SELECT searches FROM search_day_total) AS total`;
      expect(again).toEqual([{ query: 6, total: 8 }]);
      await scratch.sql`TRUNCATE search_query_daily, search_day_total`;
    }, 120_000);

    it("skips a locale the locale table does not hold instead of failing the batch", async () => {
      await flushTo({
        queries: [
          {
            day: "2027-03-10",
            locale: "xx-zz",
            destination: "PL",
            query: "roses",
            outcome: "results",
            searches: 1,
          },
        ],
        totals: [
          {
            day: "2027-03-10",
            locale: "xx-zz",
            destination: "PL",
            searches: 1,
            noResults: 0,
            withheld: 0,
          },
          {
            day: "2027-03-10",
            locale: "de",
            destination: "PL",
            searches: 1,
            noResults: 1,
            withheld: 1,
          },
        ],
      });
      const totals =
        await scratch.sql`SELECT locale_code FROM search_day_total`;
      expect(totals).toEqual([{ locale_code: "de" }]);
      await scratch.sql`TRUNCATE search_query_daily, search_day_total`;
    });

    it("a locked table fails the flush within the lock timeout; the search never waits", async () => {
      const errors: Record<string, unknown>[] = [];
      const recorder = insightsRecorder({
        write: (batch) => flushTo(batch).then(() => undefined),
        log: {
          info: () => undefined,
          error: (fields) => {
            errors.push(fields);
          },
        },
      });
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let locked: () => void = () => undefined;
      const isLocked = new Promise<void>((resolve) => {
        locked = resolve;
      });
      const holder = scratch.sql.begin(async (tx) => {
        await tx`LOCK TABLE search_day_total IN ACCESS EXCLUSIVE MODE`;
        locked();
        await held;
      });
      await isLocked;
      const started = Date.now();
      const outcome = await searchPage(
        "en",
        { q: "roses", to: "pl" },
        {
          insights: recorder,
          log: { info: () => undefined },
          slow: { record: () => undefined },
        },
      );
      expect(outcome.kind).toBe("page");
      const searched = Date.now() - started;
      await recorder.flush();
      const flushed = Date.now() - started;
      release();
      await holder;
      expect(searched).toBeLessThan(5000);
      expect(flushed).toBeLessThan(12_000);
      expect(errors).toEqual([
        {
          event: "search.insights_flush_failed",
          error_class: "PostgresError",
          sqlstate: "55P03",
          failures: 1,
        },
      ]);
      expect((await scratch.sql`SELECT 1 FROM search_query_daily`).length).toBe(
        0,
      );
    }, 60_000);

    it("a missing table fails the flush, never the search", async () => {
      const errors: Record<string, unknown>[] = [];
      const recorder = insightsRecorder({
        write: async (batch) => {
          await scratch.sql.begin(async (tx) => {
            await tx`ALTER TABLE search_day_total RENAME TO search_day_total_gone`;
            await asApp(tx, { role: "system" });
            await writeSearchInsights(batch, runnerOf(tx));
          });
        },
        log: {
          info: () => undefined,
          error: (fields) => {
            errors.push(fields);
          },
        },
      });
      const outcome = await searchPage(
        "en",
        { q: "roses", to: "pl" },
        {
          insights: recorder,
          log: { info: () => undefined },
          slow: { record: () => undefined },
        },
      );
      expect(outcome.kind).toBe("page");
      await recorder.flush();
      expect(errors).toEqual([
        expect.objectContaining({
          event: "search.insights_flush_failed",
          sqlstate: "42P01",
        }),
      ]);
      expect(
        (
          await scratch.sql`SELECT to_regclass('public.search_day_total') AS t`
        )[0],
      ).toEqual({ t: "search_day_total" });
    }, 60_000);

    it("T-24: the sweep deletes query rows of day 91 and keeps day 90, totals of day 401 and keeps day 400", async () => {
      const now = new Date("2027-04-16T00:30:00.000Z");
      await rolledBack(scratch.sql, async (tx) => {
        for (const ago of [90, 91]) {
          await tx`INSERT INTO search_query_daily
                     (day, locale_code, destination_iso2, query_norm, outcome, searches)
                   VALUES (${dayOf(now, ago)}, 'en', 'PL', 'roses', 'results', 1)`;
        }
        for (const ago of [90, 91, 400, 401]) {
          await tx`INSERT INTO search_day_total
                     (day, locale_code, destination_iso2, searches, no_result_searches,
                      withheld_searches)
                   VALUES (${dayOf(now, ago)}, 'en', 'PL', 1, 0, 0)`;
        }
        await asApp(tx, { role: "system" });
        const result = await runRetentionSweep(runnerOf(tx), {
          now,
          dryRun: false,
        });
        await tx.unsafe("RESET ROLE");
        expect(
          result.policies.filter((policy) => policy.key.startsWith("search_")),
        ).toEqual([
          {
            key: "search_day_total",
            status: "applied",
            counts: { search_day_total: 1 },
            skipped: {},
          },
          {
            key: "search_query_daily",
            status: "applied",
            counts: { search_query_daily: 1 },
            skipped: {},
          },
        ]);
        const queries = await tx<{ day: string }[]>`
          SELECT day::text FROM search_query_daily ORDER BY day`;
        expect(queries.map((row) => row.day)).toEqual([dayOf(now, 90)]);
        const totals = await tx<{ day: string }[]>`
          SELECT day::text FROM search_day_total ORDER BY day`;
        expect(totals.map((row) => row.day)).toEqual([
          dayOf(now, 400),
          dayOf(now, 91),
          dayOf(now, 90),
        ]);
      });
    });

    it("T-25: the 7, 30 and 90-day windows list the queries summed to at least 3, by searches then query", async () => {
      const now = new Date("2027-05-20T15:00:00.000Z");
      // [days ago, query, outcome, searches]
      const fixture: readonly (readonly [
        number,
        string,
        "results" | "none",
        number,
      ])[] = [
        [0, "roses", "results", 2],
        [3, "roses", "results", 2], // roses: 4 in 7 days
        [1, "tulips", "none", 1],
        [6, "tulips", "none", 1], // tulips: 2 in 7 days (under k)
        [7, "tulips", "none", 2], // day 7 is outside the 7-day window; 4 in 30 days
        [2, "lilies", "results", 3], // lilies: 3 in 7 days (exactly k)
        [10, "peonies", "none", 5],
        [29, "peonies", "none", 1], // peonies: 6 in 30 days
        [30, "peonies", "none", 9], // day 30 is outside the 30-day window
        [39, "orchids", "results", 3], // orchids only in 90 days
        [5, "anna", "results", 1],
        [12, "anna", "results", 1], // anna: twice in 30 days, never shown
      ];
      await scratch.sql`TRUNCATE search_query_daily, search_day_total`;
      for (const [ago, query, outcome, searches] of fixture) {
        await scratch.sql`INSERT INTO search_query_daily
                   (day, locale_code, destination_iso2, query_norm, outcome, searches)
                 VALUES (${dayOf(now, ago)}, 'en', 'PL', ${query}, ${outcome}, ${searches})`;
      }
      for (const [ago, withheld] of [
        [0, 4],
        [8, 1],
        [45, 7],
      ] as const) {
        await scratch.sql`INSERT INTO search_day_total
                   (day, locale_code, destination_iso2, searches, no_result_searches,
                    withheld_searches)
                 VALUES (${dayOf(now, ago)}, 'en', 'PL', 20, 5, ${withheld})`;
      }
      await scratch.sql`INSERT INTO search_day_total
                 (day, locale_code, destination_iso2, searches, no_result_searches,
                  withheld_searches)
               VALUES (${dayOf(now, 1)}, 'de', 'DE', 10, 1, 3)`;

      const founder = randomUUID();
      await scratch.sql`INSERT INTO users (id, email) VALUES (${founder}, 'founder@example.test')`;
      const actions: string[] = [];
      const run: AdminRunner = (context, fn) =>
        scratch.sql.begin(async (tx) => {
          actions.push(context.action);
          await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
          await asApp(tx, { role: "admin", userId: founder });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never;
      const read = (params: Record<string, string>) =>
        searchInsights(
          { userId: founder, requestId: randomUUID() },
          parseSearchInsightsQuery(params),
          { run, now: () => now },
        );

      const seven = await read({ days: "7", locale: "en", to: "pl" });
      expect(seven.top).toEqual([
        { query: "roses", searches: 4 },
        { query: "lilies", searches: 3 },
      ]);
      expect(seven.topNoResults).toEqual([]);
      expect(seven.totals).toEqual({ searches: 20, noResults: 5, withheld: 4 });

      const thirty = await read({});
      expect(thirty.query.days).toBe(30);
      expect(thirty.top).toEqual([
        { query: "peonies", searches: 6 },
        { query: "roses", searches: 4 },
        { query: "tulips", searches: 4 },
        { query: "lilies", searches: 3 },
      ]);
      expect(thirty.topNoResults).toEqual([
        { query: "peonies", searches: 6 },
        { query: "tulips", searches: 4 },
      ]);
      expect(thirty.totals).toEqual({
        searches: 50,
        noResults: 11,
        withheld: 8,
      });

      const ninety = await read({ days: "90", locale: "en" });
      expect(ninety.top).toEqual([
        { query: "peonies", searches: 15 },
        { query: "roses", searches: 4 },
        { query: "tulips", searches: 4 },
        { query: "lilies", searches: 3 },
        { query: "orchids", searches: 3 },
      ]);
      expect(ninety.totals.withheld).toBe(12);

      const german = await read({ days: "7", to: "de" });
      expect(german.top).toEqual([]);
      expect(german.totals).toEqual({
        searches: 10,
        noResults: 1,
        withheld: 3,
      });

      expect(new Set(actions)).toEqual(new Set(["search.insights.view"]));

      // One view, one audit row naming the window and the filters.
      const view = parseSearchInsightsQuery({ days: "7", to: "pl" });
      await logAdminRead(
        { userId: founder, requestId: randomUUID() },
        "search_insights",
        searchInsightsViewId(view),
        run,
      );
      const audit = await scratch.sql`
        SELECT action, entity_table, entity_id, before, after FROM audit_log
         WHERE entity_table = 'search_insights'`;
      expect(audit).toEqual([
        {
          action: "search_insights.viewed",
          entity_table: "search_insights",
          entity_id: "7d.all.PL",
          before: null,
          after: null,
        },
      ]);
    }, 60_000);
  },
);
