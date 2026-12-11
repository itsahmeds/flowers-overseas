/**
 * T-05: migration `0073_more_destinations` on a fresh database, the seed after it, parity, and the
 * guarded rollback (spec 051 §2.1 bullet 5, §5.1, AC-5; TASK-657).
 *
 * The real runner migrates a scratch database (`support/scratch-db.ts`): before any seed it holds
 * exactly the 21 `country` rows with §2.1's values, currency and zone equal to
 * `src/config/destination-facts.data.ts`. The real seed then runs over them without changing one,
 * and `pnpm catalogue:parity` exits 0 over the 28. The down file refuses, naming
 * `waitlist_signup`, while a signup references one of the 21 (and leaves everything as it was);
 * without it, it deletes exactly the 21 and restores `NOT NULL`; with a null VAT rate left on
 * another row it refuses. Local, disposable server only; CI's integration job runs it.
 */
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readSeedTree } from "../../seed/check.ts";
import { runSeed } from "../../seed/index.ts";
import { buildSeedPlan } from "../../seed/plan.ts";
import { destinationFactsFor } from "../../src/config/destination-facts.data.ts";
import {
  probeLocalServer,
  runner,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();
const REPO_ROOT = resolve(import.meta.dirname, "../..");
const run = promisify(execFile);

const SPEC_051 = [
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "GR",
  "HU",
  "IE",
  "LV",
  "LT",
  "LU",
  "MT",
  "PT",
  "SK",
  "SI",
  "SE",
  "GB",
] as const;

interface CountryRow {
  iso2: string;
  status: string;
  currency_code: string;
  vat_rate_bp: number | null;
  iana_zone: string;
  same_day_cutoff_local: string | null;
  delivery_days: string[];
  sunday_delivery: string;
  guide_published: boolean;
  supply_model: string | null;
  sort_weight: number;
  source: string;
}

/** The value §2.1 gives every one of the 21. */
function expected(iso2: string): CountryRow {
  const facts = destinationFactsFor(iso2);
  return {
    iso2,
    status: "demo",
    currency_code: facts.currency,
    vat_rate_bp: null,
    iana_zone: facts.ianaZone,
    same_day_cutoff_local: null,
    delivery_days: [],
    sunday_delivery: "none",
    guide_published: false,
    supply_model: null,
    sort_weight: 0,
    source: "seed",
  };
}

/** The rollback's refusal text, from the runner's failed run. */
async function refusal(url: string): Promise<string> {
  return runner(url, ["--down", "--to", "0072"]).then(
    () => "",
    (error: { stderr?: string; stdout?: string; message?: string }) =>
      `${error.stderr ?? ""}${error.stdout ?? ""}${error.message ?? ""}`,
  );
}

describe.skipIf(server.url === undefined)(
  `T-05: migration 0073, the seed, parity and the guarded rollback${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    // Plain arrays of plain rows: the driver's result array is its own class.
    const countries = async (): Promise<CountryRow[]> =>
      Array.from(
        await scratch.sql<CountryRow[]>`
        SELECT iso2, status, currency_code, vat_rate_bp, iana_zone,
               to_char(same_day_cutoff_local, 'HH24:MI') AS same_day_cutoff_local,
               delivery_days, sunday_delivery, guide_published, supply_model,
               sort_weight, source
          FROM country ORDER BY iso2`,
        (row) => ({ ...row }),
      );
    const switches = async (): Promise<number> => {
      const [row] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM feature_flag
         WHERE key = ANY (${SPEC_051.map((iso2) => `link.corridor-${iso2.toLowerCase()}`)})
           AND enabled_default`;
      return row?.n ?? -1;
    };
    const nullable = async (): Promise<string | undefined> => {
      const [row] = await scratch.sql<{ is_nullable: string }[]>`
        SELECT is_nullable FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'country'
           AND column_name = 'vat_rate_bp'`;
      return row?.is_nullable;
    };

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "moredest");
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("AC-5: on a fresh database, before any seed, the 21 rows hold exactly §2.1's values", async () => {
      expect(await countries()).toStrictEqual(
        [...SPEC_051].sort().map(expected),
      );
      expect(await nullable()).toBe("YES");
      expect(await switches()).toBe(21);
      const currencies = await scratch.sql<{ code: string }[]>`
        SELECT code FROM currency ORDER BY code`;
      // 0056 inserted GBP, EUR and PLN; 0073 adds the four the 21 still need.
      expect(currencies.map((row) => row.code)).toStrictEqual([
        "CZK",
        "DKK",
        "EUR",
        "GBP",
        "HUF",
        "PLN",
        "SEK",
      ]);
    });

    it("AC-5: db:seed then succeeds, leaves the 21 as they were, and catalogue:parity exits 0", async () => {
      await runSeed(scratch.sql, buildSeedPlan(await readSeedTree(REPO_ROOT)));
      const rows = await countries();
      expect(rows).toHaveLength(28);
      expect(
        rows.filter((row) =>
          (SPEC_051 as readonly string[]).includes(row.iso2),
        ),
      ).toStrictEqual([...SPEC_051].sort().map(expected));

      const { stdout } = await run(
        process.execPath,
        [
          resolve(REPO_ROOT, "scripts/catalogue-parity.ts"),
          `--target=${scratch.url}`,
        ],
        { cwd: REPO_ROOT, timeout: 120_000 },
      );
      expect(stdout).toContain("28 countries agree on every registry field");
    }, 600_000);

    it("AC-5: the rollback refuses, naming waitlist_signup, while a signup references one of the 21, and changes nothing", async () => {
      await scratch.sql`
        INSERT INTO waitlist_signup (email, country_iso2, locale, consent_text_hash)
        VALUES ('t05@example.test', 'SE', 'en', ${"a".repeat(64)})`;
      try {
        const message = await refusal(scratch.url);
        expect(message).toContain(
          "0073 rollback refused: waitlist_signup still references one of the 21 destinations of spec 051",
        );
        expect(await countries()).toHaveLength(28);
        expect(await nullable()).toBe("YES");
      } finally {
        await scratch.sql`DELETE FROM waitlist_signup WHERE email = 't05@example.test'`;
      }
    }, 240_000);

    it("AC-5: without a reference it deletes exactly the 21 and restores NOT NULL; up again restores them", async () => {
      const before = (await countries()).map((row) => row.iso2);
      await runner(scratch.url, ["--down", "--to", "0072"]);
      const after = (await countries()).map((row) => row.iso2);
      expect(before.filter((iso2) => !after.includes(iso2))).toStrictEqual(
        [...SPEC_051].sort(),
      );
      expect(after).toStrictEqual(["DE", "ES", "FR", "IT", "NL", "PL", "RO"]);
      expect(await nullable()).toBe("NO");
      expect(await switches()).toBe(0);

      await runner(scratch.url);
      expect(await countries()).toHaveLength(28);
      expect(await nullable()).toBe("YES");
    }, 240_000);

    it("AC-5: the rollback refuses while any vat_rate_bp is null", async () => {
      const [de] = await scratch.sql<{ vat_rate_bp: number }[]>`
        SELECT vat_rate_bp FROM country WHERE iso2 = 'DE'`;
      await scratch.sql`UPDATE country SET vat_rate_bp = NULL WHERE iso2 = 'DE'`;
      try {
        const message = await refusal(scratch.url);
        expect(message).toContain(
          "0073 rollback refused: country.vat_rate_bp is null on a row",
        );
        // One transaction: the 21 are still there and the column still nullable.
        expect(await countries()).toHaveLength(28);
        expect(await nullable()).toBe("YES");
      } finally {
        await scratch.sql`UPDATE country SET vat_rate_bp = ${de?.vat_rate_bp ?? 0} WHERE iso2 = 'DE'`;
      }
    }, 240_000);
  },
);
