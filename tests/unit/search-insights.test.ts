/**
 * Spec 045's search insights without a database (§2.10, §11; AC-24, T-24's unit half; TASK-407):
 *
 *  - `isStorableQuery`: AC-24's table, and the awkward inputs (an email address, a phone number,
 *    2,000 characters, right-to-left script, markup, digits inside a word);
 *  - the recorder through the results page's own function on the static catalogue: 5 searches of
 *    `roses` and 2 of `anna kowalska` on `/en/search?to=pl` and one flush write one query row
 *    (`roses`, `results`, 5) and one total (7 searches, 2 withheld), and nothing with `kowalska`;
 *    page 2 is not counted, nor a country-less search, nor a search with no words;
 *  - with no recorder (no database) the page still answers, and the boot hook installs nothing;
 *  - a failed flush logs its error class only, never the words, and the third consecutive failure
 *    raises `alert=search.insights_flush_failed` once; a throwing count never reaches the search;
 *    the pending query map is bounded and its overflow is counted as withheld.
 *
 * The database half (the statement count, the CHECKs, retention, the admin windows) is
 * `tests/integration/search-insights.test.ts`.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { startSearchInsights } from "../../src/lib/search-insights.ts";
import {
  INSIGHTS_FLUSH_FAILED_ALERT,
  type InsightsBatch,
  type InsightsRecorder,
  type SearchVocabulary,
  insightsRecorder,
  installInsightsAlert,
  installSearchInsights,
  isStorableQuery,
  normaliseForSearch,
  recordSearch,
  searchInsightsRecorder,
  searchPage,
} from "../../src/modules/search/index.ts";

const VOCABULARY: SearchVocabulary = new Set([
  "roses",
  "rose",
  "red",
  "urodziny",
]);

/** `isStorableQuery` on the words as the recorder sees them: normalised. */
function storable(raw: string): boolean {
  return isStorableQuery(normaliseForSearch(raw), VOCABULARY);
}

describe("isStorableQuery (AC-24)", () => {
  it.each(["roses", "red roses", "roses anna", "anna", "urodziny mama"])(
    "keeps %s",
    (query) => {
      expect(storable(query)).toBe(true);
    },
  );

  it.each([
    ["anna kowalska", "two tokens, none in the vocabulary"],
    ["ul lipowa 5", "a digit"],
    ["a", "too short"],
    ["roses abcdefghij abcdefghij abcdefghijklm", "41 characters"],
    ["roses red roses red roses", "five tokens"],
    ["x@y", "no vocabulary token"],
  ])("withholds %s (%s)", (query) => {
    expect(storable(query)).toBe(false);
  });

  it("measures the 40-character limit exactly", () => {
    const forty = "roses abcdefghij abcdefghij abcdefghijkl";
    expect(forty).toHaveLength(40);
    expect(storable(forty)).toBe(true);
    expect(storable(`${forty}m`)).toBe(false);
  });

  it("withholds a token over 20 letters and keeps one of 20", () => {
    expect(storable("a".repeat(20))).toBe(true);
    expect(storable("a".repeat(21))).toBe(false);
  });

  it.each([
    ["anna.kowalska@example.pl", "an email address"],
    ["+48 601 234 567", "a phone number"],
    ["anna kowalska ul lipowa 5", "a name and an address"],
    ["x".repeat(2000), "2,000 characters"],
    ["ورود زهور", "right-to-left script"],
    ["<script>alert(1)</script>", "markup"],
    ["r0ses", "a digit inside a word"],
    ["", "nothing"],
    ["   ", "spaces"],
  ])("withholds %s (%s)", (query) => {
    expect(storable(query)).toBe(false);
  });

  it("never keeps a shape the database's CHECK refuses", () => {
    const check = /^[a-z]+( [a-z]+){0,3}$/u;
    for (const query of [
      "roses",
      "red roses",
      "Róże dla mamy",
      "Maiglöckchen",
      "roses  red",
      " roses",
      "roses-red",
    ]) {
      const norm = normaliseForSearch(query);
      if (isStorableQuery(norm, VOCABULARY)) {
        expect(norm.length, query).toBeGreaterThanOrEqual(2);
        expect(norm.length, query).toBeLessThanOrEqual(40);
        expect(norm, query).toMatch(check);
      }
    }
  });
});

/** A recorder whose writer keeps each batch, on a fixed clock. */
function capturing(now = Date.parse("2027-03-10T23:59:59.000Z")): {
  recorder: InsightsRecorder;
  batches: InsightsBatch[];
} {
  const batches: InsightsBatch[] = [];
  const recorder = insightsRecorder({
    write: (batch) => {
      batches.push(batch);
      return Promise.resolve();
    },
    now: () => now,
  });
  return { recorder, batches };
}

const quiet = {
  log: { info: () => undefined },
  slow: { record: () => undefined },
};

async function search(
  raw: Record<string, string>,
  insights: InsightsRecorder | undefined,
): Promise<Awaited<ReturnType<typeof searchPage>>> {
  return searchPage("en", raw, { ...quiet, insights });
}

describe("the recorder through the results page (AC-24)", () => {
  it("5 × roses and 2 × anna kowalska on /en/search?to=pl: one query row, totals 7 and 2 withheld", async () => {
    const { recorder, batches } = capturing();
    for (let i = 0; i < 5; i += 1)
      await search({ q: "roses", to: "pl" }, recorder);
    for (let i = 0; i < 2; i += 1) {
      await search({ q: "anna kowalska", to: "pl" }, recorder);
    }
    await recorder.flush();

    expect(batches).toHaveLength(1);
    const [batch] = batches;
    expect(batch?.queries).toEqual([
      {
        day: "2027-03-10",
        locale: "en",
        destination: "PL",
        query: "roses",
        outcome: "results",
        searches: 5,
      },
    ]);
    expect(batch?.totals).toEqual([
      {
        day: "2027-03-10",
        locale: "en",
        destination: "PL",
        searches: 7,
        noResults: 2,
        withheld: 2,
      },
    ]);
    expect(JSON.stringify(batches)).not.toContain("kowalska");
    expect(JSON.stringify(batches)).not.toContain("anna");
  }, 120_000);

  it("counts page 1 only, never a country-less search or one with no words", async () => {
    const { recorder, batches } = capturing();
    const second = await search({ q: "roses", to: "pl", page: "2" }, recorder);
    expect(second.kind).toBe("page");
    await search({ q: "roses" }, recorder);
    await search({ q: "", to: "pl" }, recorder);
    await recorder.flush();
    expect(batches).toEqual([]);
  }, 120_000);

  it("counts a query with no result under `none`, and an RTL or emailed query as withheld only", async () => {
    const { recorder, batches } = capturing();
    await search({ q: "zzzzqx", to: "pl" }, recorder);
    await search({ q: "ورود", to: "pl" }, recorder);
    await search({ q: "anna.kowalska@example.pl", to: "pl" }, recorder);
    await search({ q: "+48 601 234 567", to: "pl" }, recorder);
    await recorder.flush();
    expect(batches[0]?.queries).toEqual([
      expect.objectContaining({
        query: "zzzzqx",
        outcome: "none",
        searches: 1,
      }),
    ]);
    expect(batches[0]?.totals).toEqual([
      expect.objectContaining({ searches: 4, noResults: 4, withheld: 3 }),
    ]);
    const written = JSON.stringify(batches);
    for (const fragment of ["kowalska", "example", "601", "234", "ورود"]) {
      expect(written).not.toContain(fragment);
    }
  }, 120_000);

  it("with no recorder (no database) the page answers, and the boot hook installs nothing", async () => {
    installSearchInsights(undefined);
    const outcome = await searchPage("en", { q: "roses", to: "pl" }, quiet);
    expect(outcome.kind).toBe("page");
    expect(startSearchInsights({})).toBe(false);
    expect(startSearchInsights({ DATABASE_URL: "" })).toBe(false);
    expect(searchInsightsRecorder()).toBeUndefined();
  }, 120_000);
});

describe("the recorder's own rules (§2.10, §11)", () => {
  const vocabulary: SearchVocabulary = new Set(["roses"]);
  const counted = (query: string, found = true) => ({
    locale: "en",
    destination: "PL",
    query,
    found,
    vocabulary,
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("writes nothing when nothing was counted", async () => {
    const { recorder, batches } = capturing();
    await recorder.flush();
    expect(batches).toEqual([]);
  });

  it("keys each search by its UTC day", async () => {
    let now = Date.parse("2027-03-10T23:59:59.999Z");
    const batches: InsightsBatch[] = [];
    const recorder = insightsRecorder({
      write: (batch) => {
        batches.push(batch);
        return Promise.resolve();
      },
      now: () => now,
    });
    recorder.count(counted("roses"));
    now += 1;
    recorder.count(counted("roses"));
    await recorder.flush();
    expect(batches[0]?.totals.map((row) => [row.day, row.searches])).toEqual([
      ["2027-03-10", 1],
      ["2027-03-11", 1],
    ]);
  });

  it("logs a failed flush by error class only and alerts on the third failure in a row, once", async () => {
    const errors: Record<string, unknown>[] = [];
    const alerts: string[] = [];
    let fail = true;
    const recorder = insightsRecorder({
      write: () => {
        if (!fail) return Promise.resolve();
        const error = Object.assign(
          new Error(
            "new row violates check constraint, Failing row contains (roses anna kowalska)",
          ),
          { code: "23514", detail: "anna kowalska" },
        );
        return Promise.reject(error);
      },
      log: {
        info: () => undefined,
        error: (fields) => {
          errors.push(fields);
        },
      },
      alert: (name) => {
        alerts.push(name);
      },
    });
    for (let round = 1; round <= 4; round += 1) {
      recorder.count(counted("roses"));
      await recorder.flush();
      expect(alerts).toEqual(round >= 3 ? [INSIGHTS_FLUSH_FAILED_ALERT] : []);
    }
    expect(errors).toHaveLength(4);
    expect(errors[0]).toEqual({
      event: "search.insights_flush_failed",
      error_class: "Error",
      sqlstate: "23514",
      failures: 1,
    });
    expect(JSON.stringify(errors)).not.toMatch(/roses|anna|kowalska/u);

    fail = false;
    recorder.count(counted("roses"));
    await recorder.flush();
    fail = true;
    for (let round = 1; round <= 3; round += 1) {
      recorder.count(counted("roses"));
      await recorder.flush();
    }
    expect(alerts).toEqual([
      INSIGHTS_FLUSH_FAILED_ALERT,
      INSIGHTS_FLUSH_FAILED_ALERT,
    ]);
  });

  it("raises through the process's hook when no raiser is injected; the results page installs it", async () => {
    const hook = Symbol.for("fo.search.insights.alert");
    expect(typeof (globalThis as Record<symbol, unknown>)[hook]).toBe(
      "function",
    );
    const raised: string[] = [];
    installInsightsAlert((name) => {
      raised.push(name);
    });
    const recorder = insightsRecorder({
      write: () => Promise.reject(new Error("down")),
    });
    for (let round = 1; round <= 3; round += 1) {
      recorder.count(counted("roses"));
      await recorder.flush();
    }
    expect(raised).toEqual([INSIGHTS_FLUSH_FAILED_ALERT]);
  });

  it("logs a successful flush with counts only", async () => {
    const infos: Record<string, unknown>[] = [];
    let now = 1_000;
    const recorder = insightsRecorder({
      write: () => {
        now += 12;
        return Promise.resolve();
      },
      now: () => now,
      log: {
        info: (fields) => {
          infos.push(fields);
        },
        error: () => undefined,
      },
    });
    recorder.count(counted("roses"));
    recorder.count(counted("anna kowalska"));
    await recorder.flush();
    expect(infos).toEqual([
      {
        event: "search.insights_flush",
        rows: 1,
        totals: 1,
        withheld: 1,
        duration_ms: 12,
      },
    ]);
  });

  it("never lets a count throw into the search", () => {
    const errors: Record<string, unknown>[] = [];
    const recorder = insightsRecorder({
      write: () => Promise.resolve(),
      log: {
        info: () => undefined,
        error: (fields) => {
          errors.push(fields);
        },
      },
    });
    const broken: SearchVocabulary = {
      has: () => {
        throw new TypeError("vocabulary gone");
      },
    };
    expect(() => {
      recorder.count({ ...counted("roses anna"), vocabulary: broken });
    }).not.toThrow();
    expect(errors).toEqual([
      { event: "search.insights_count_failed", error_class: "TypeError" },
    ]);
  });

  it("holds at most maxPendingQueries query keys; the overflow is counted as withheld", async () => {
    const batches: InsightsBatch[] = [];
    const recorder = insightsRecorder({
      write: (batch) => {
        batches.push(batch);
        return Promise.resolve();
      },
      maxPendingQueries: 2,
    });
    for (const query of ["roses", "tulips", "lilies", "roses"]) {
      recorder.count(counted(query));
    }
    await recorder.flush();
    expect(batches[0]?.queries.map((row) => [row.query, row.searches])).toEqual(
      [
        ["roses", 2],
        ["tulips", 1],
      ],
    );
    expect(batches[0]?.totals[0]).toMatchObject({ searches: 4, withheld: 1 });
  });

  it("serialises flushes: a flush during a slow write writes the newer counts after it", async () => {
    const written: number[] = [];
    let release: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    const recorder = insightsRecorder({
      write: async (batch) => {
        calls += 1;
        if (calls === 1) await slow;
        written.push(batch.totals[0]?.searches ?? 0);
      },
    });
    recorder.count(counted("roses"));
    const first = recorder.flush();
    await Promise.resolve();
    expect(calls).toBe(1);
    recorder.count(counted("roses"));
    recorder.count(counted("roses"));
    const second = recorder.flush();
    release();
    await Promise.all([first, second]);
    expect(written).toEqual([1, 2]);
  });

  it("recordSearch ignores a missing recorder", () => {
    expect(() => {
      recordSearch(
        undefined,
        "en",
        {
          query: "roses",
          queryWithoutDestination: "roses",
          destination: "PL",
          page: 1,
          count: 1,
          groups: {
            destinations: [],
            occasions: [],
            categories: [],
            help: [],
          },
        } as never,
        undefined,
      );
    }).not.toThrow();
  });
});
