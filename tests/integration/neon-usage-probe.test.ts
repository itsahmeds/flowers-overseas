/**
 * T-24 (integration half) — `neon.usage_probe`'s write is one row per UTC day: a second run on the
 * same day replaces the day's numbers, the next day adds a row (spec 002 AC-24; TASK-029).
 *
 * The real writer (`writeUsageSample`) runs against a scratch database migrated by the real
 * runner. Local, disposable server only (`support/scratch-db.ts`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  NEON_FREE_PLAN,
  runNeonUsageProbe,
  writeUsageSample,
} from "../../src/jobs/neon-usage-probe.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import {
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

function neonFetch(computeSeconds: number): typeof fetch {
  return () =>
    Promise.resolve(
      new Response(
        JSON.stringify({
          project: {
            compute_time_seconds: computeSeconds,
            synthetic_storage_size: 40_000_000,
            consumption_period_start: "2026-12-01T00:00:00Z",
          },
        }),
      ),
    );
}

const silent = { info: () => undefined, warn: () => undefined };

describe.skipIf(server.url === undefined)(
  `T-24 — neon.usage_probe writes one row per day${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "usage_probe");
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    async function probeAt(at: string, computeSeconds: number) {
      return runNeonUsageProbe({
        apiKey: "neon-key",
        projectId: "fo-project",
        now: new Date(at),
        fetch: neonFetch(computeSeconds),
        writeSample: (sample) =>
          scratch.sql.begin((tx) =>
            writeUsageSample(drizzleOver(tx, scratch.sql), sample),
          ),
        log: silent,
        captureWarning: () => undefined,
      });
    }

    it("AC-24: two runs on one UTC day leave one row holding the second run's numbers", async () => {
      await probeAt("2026-12-08T00:10:00Z", 100_000);
      await probeAt("2026-12-08T23:50:00Z", 120_000);
      const rows = await scratch.sql<
        { day: string; used: string; cap: string; source: string }[]
      >`SELECT to_char((captured_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD') AS day,
               compute_seconds_used::text AS used, compute_seconds_cap::text AS cap, source
          FROM db_usage_sample ORDER BY captured_at`;
      expect(rows).toEqual([
        {
          day: "2026-12-08",
          used: "120000",
          cap: String(NEON_FREE_PLAN.computeSecondsCap),
          source: "neon_api",
        },
      ]);
    });

    it("AC-24: the next UTC day adds its own row", async () => {
      await probeAt("2026-12-09T00:00:00Z", 130_000);
      const [count] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM db_usage_sample`;
      expect(count?.n).toBe(2);
    });

    it("AC-24: without NEON_API_KEY nothing is written and the run succeeds", async () => {
      const result = await runNeonUsageProbe({
        apiKey: undefined,
        projectId: "fo-project",
        now: new Date("2026-12-10T00:00:00Z"),
        fetch: neonFetch(0),
        writeSample: (sample) =>
          scratch.sql.begin((tx) =>
            writeUsageSample(drizzleOver(tx, scratch.sql), sample),
          ),
        log: silent,
        captureWarning: () => undefined,
      });
      expect(result.status).toBe("skipped");
      const [count] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM db_usage_sample`;
      expect(count?.n).toBe(2);
    });
  },
);
