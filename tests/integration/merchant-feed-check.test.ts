/**
 * Spec 046's feed parity check against a migrated PG16 (TASK-454):
 *
 *  - T-25 (AC-24): `0055_merchant_feed_check` up, down, up; after the down the schema, the flags and
 *    the retention rows equal the pre-migration ones exactly; the sweep deletes a 91-day-old run
 *    and keeps an 89-day-old one.
 *  - T-21 (AC-21): `merchant.feed.verify` over a three-item feed whose pages are served by a fetch
 *    stub writes one `passed` row with no mismatch; with the second page's price changed, one
 *    `failed` row with exactly one mismatch naming item 2 and `price`, and one Sentry capture
 *    (spy) through the alert registry; neither row nor event holds a query string, an email
 *    address or the page's person name. A second run on the same date writes nothing; a feed
 *    whose flag is off gets no row; two empty runs in a row raise `merchant.feed_empty`.
 *  - T-03, its database half (AC-3; TASK-453's carry-forward): the seeded flag row reads off, and
 *    the admin toggle turns it on for PL and invalidates exactly `catalog:PL` (whose URLs carry the
 *    feed: `tests/unit/cache-product-tags.test.ts`).
 *
 * Local disposable server only (`support/scratch-db.ts`). No real person: reserved fiction only.
 */
import { randomUUID } from "node:crypto";

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { runRetentionSweep } from "../../src/jobs/retention.ts";
import {
  type FeedVerifyDeps,
  verifyFeeds,
} from "../../src/jobs/merchant-feed-verify.ts";
import type { DbTransaction } from "../../src/lib/db.ts";
import { createFlagReader, loadFlagSnapshot } from "../../src/lib/flags.ts";
import { createLogger } from "../../src/lib/logger.ts";
import { NO_SCOPE_ROW, toggleFlag } from "../../src/modules/admin/flags.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";
import type { GoogleFeedBuild } from "../../src/modules/catalog/index.ts";
import { formatMoney } from "../../src/modules/i18n/index.ts";
import { localDate, raiseAlert } from "../../src/modules/ops/index.ts";
import {
  type GoogleFeedItem,
  GoogleFeedItemSchema,
  jsonLdScript,
} from "../../src/modules/seo/index.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import {
  asApp,
  probeLocalServer,
  rolledBack,
  runner,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

const server = await probeLocalServer();

/**
 * The migrate walk's budget (TASK-645, INT-3). The migrate round trip below runs the real migration runner four runs (down, up, down, up). Each run is a child process
 * that first waits for the runner lock behind any other file's migrate, so its time is mostly the
 * queue: 1 839 ms at most when green on the shared CI runner (seven runs), and past Vitest's 5 000 ms
 * default on a busy one (`referrals-credit-cap`, run 48658066370, 1.2 s on every other run). The
 * walk is the assertion, so it keeps its size and gets a budget that fits it: 120 s, the runner's
 * own limit for one child (`tests/integration/support/scratch-db.ts`), so a hung run or a lock
 * that never frees still fails here rather than at the job's timeout.
 */
const MIGRATE_WALK_TIMEOUT_MS = 120_000;
const BEFORE = "0054";
/** A run is keyed by the Amsterdam date its row started on: today's, as the tick enqueues it. */
const TODAY = localDate(new Date(), "Europe/Amsterdam");
const SITE = "https://flowersoverseas.com/pl/kwiaty-polska";
const MEDIA = "https://media.flowersoverseas.com/p";
/** Fiction on every page: a reviewer's name and a contact address, which no row may carry. */
const PERSON = "Zofia Testowa";
const EMAIL = "kontakt@flowersoverseas.example";
const log = createLogger({ write: () => undefined });

/** The schema, flag and retention facts a round trip must restore exactly. */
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
    SELECT 'flag ' || key || ' ' || enabled_default FROM feature_flag
    UNION ALL
    SELECT 'retention ' || key || ' ' || coalesce(retention_days::text, '') || ' ' || action
      FROM retention_policy
    ORDER BY 1`;
  return rows.map((row) => row.fact);
}

function item(n: number): GoogleFeedItem {
  const sku = `FO-BQ-00${String(n)}`;
  return GoogleFeedItemSchema.parse({
    id: `${sku}.PL.pl`,
    title: `Bukiet ${String(n)}`,
    description: "Bukiet z kwiatów sezonowych.",
    link: `${SITE}/bukiet-${String(n)}`,
    imageLink: `${MEDIA}/${sku.toLowerCase()}/1200.webp`,
    additionalImageLinks: [],
    availability: "in_stock",
    price: { value: "229.00", currency: "PLN" },
    brand: "Flowers Overseas",
    condition: "new",
    identifierExists: "no",
    googleProductCategory: 2899,
    productType: "flowers > mixed",
    shipping: {
      country: "PL",
      price: { value: "0.00", currency: "PLN" },
      minHandlingTime: 0,
      maxHandlingTime: 0,
      minTransitTime: 0,
      maxTransitTime: 2,
    },
    shipsFromCountry: "PL",
  });
}

const ITEMS = [item(1), item(2), item(3)];

function build(
  items: readonly GoogleFeedItem[],
  feedOn = true,
): GoogleFeedBuild {
  return {
    feedKey: "pl-pl",
    preview: false,
    gates: { feedOn, indexingEnvironment: true, checkoutReal: true },
    closedBy: feedOn ? null : "flag_off",
    items,
    exclusions: [],
  };
}

const SHOWN = formatMoney({ amountMinor: 22900, currency: "PLN" }, "pl");

/** The product page of `feedItem` as the site serves it, at the feed's 229.00 PLN. */
function pageOf(feedItem: GoogleFeedItem): string {
  const script = jsonLdScript([
    {
      "@type": "Product",
      name: feedItem.title,
      offers: {
        "@type": "Offer",
        price: "229.00",
        priceCurrency: "PLN",
        availability: "https://schema.org/InStock",
      },
      review: [{ "@type": "Review", author: PERSON }],
    },
  ]);
  return `<!DOCTYPE html><html lang="pl"><head>
<link rel="canonical" href="${feedItem.link}"/>
<script type="application/ld+json">${script ?? ""}</script>
</head><body><p>${PERSON}</p><a href="mailto:${EMAIL}">${EMAIL}</a>
<bdi class="display num" data-fo-price-total="true" data-fo-tier-slot="total">${SHOWN}</bdi>
</body></html>`;
}

/** A fetch that serves `pages` by URL, every image with 200, anything else with 404. */
function siteFetch(pages: ReadonlyMap<string, string>): typeof fetch {
  return vi.fn((input: string | URL | Request) => {
    const url = String(input);
    const html = pages.get(url);
    if (html !== undefined) {
      return Promise.resolve(
        new Response(html, {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
      );
    }
    return Promise.resolve(
      new Response(null, { status: url.startsWith(MEDIA) ? 200 : 404 }),
    );
  }) as unknown as typeof fetch;
}

function pagesOf(
  overrides: ReadonlyMap<string, string> = new Map(),
): Map<string, string> {
  return new Map(
    ITEMS.map((feedItem) => [
      feedItem.link,
      overrides.get(feedItem.link) ?? pageOf(feedItem),
    ]),
  );
}

describe.skipIf(server.url === undefined)(
  `spec 046 — 0055 up, down, up and the retention row${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "feedcheck_rt");
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it(
      "T-25: the down restores the previous schema, flags and retention rows exactly",
      { timeout: MIGRATE_WALK_TIMEOUT_MS },
      async () => {
        await runner(scratch.url, ["--down", "--to", BEFORE]);
        const before = await schemaFacts(scratch.sql);
        expect(
          before.some((fact) => fact.includes("merchant_feed_check")),
        ).toBe(false);

        await runner(scratch.url);
        const up = await schemaFacts(scratch.sql);
        expect(up).toContain("flag merchant.google_feed false");
        expect(up).toContain("retention merchant_feed_check 90 delete");
        expect(
          up.filter((fact) => fact.startsWith("policy merchant_feed_check.")),
        ).toEqual([
          "policy merchant_feed_check.merchant_feed_check_admin SELECT (app_current_role() = 'admin'::text)",
          "policy merchant_feed_check.merchant_feed_check_system ALL (app_current_role() = 'system'::text)",
        ]);

        await runner(scratch.url, ["--down", "--to", BEFORE]);
        expect(await schemaFacts(scratch.sql)).toEqual(before);

        await runner(scratch.url);
        expect(await schemaFacts(scratch.sql)).toEqual(up);
      },
    );

    it("T-25: the sweep deletes a run 91 days old and keeps one 89 days old", async () => {
      const now = new Date("2027-04-16T12:00:00.000Z");
      const daysAgo = (days: number): Date =>
        new Date(now.getTime() - days * 86_400_000);
      await rolledBack(scratch.sql, async (tx) => {
        await tx`
          INSERT INTO merchant_feed_check
            (feed_key, started_at, items_in_feed, items_checked, mismatch_count, status)
          VALUES ('pl-pl', ${daysAgo(91)}, 1, 1, 0, 'passed'),
                 ('pl-pl', ${daysAgo(89)}, 1, 1, 0, 'passed')`;
        await asApp(tx, { role: "system" });
        await runRetentionSweep(runnerOf(tx), { now, dryRun: false });
        await tx.unsafe("RESET ROLE");
        const left = await tx<{ started_at: Date }[]>`
          SELECT started_at FROM merchant_feed_check`;
        expect(left.map((row) => row.started_at.toISOString())).toEqual([
          daysAgo(89).toISOString(),
        ]);
      });
    });
  },
);

describe.skipIf(server.url === undefined)(
  `spec 046 — merchant.feed.verify on a migrated database${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    const sentry = vi.fn();

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "feedcheck");
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    beforeEach(async () => {
      sentry.mockClear();
      await scratch.sql`DELETE FROM merchant_feed_check`;
      await scratch.sql`DELETE FROM ops_alert`;
    });

    /** `fn` in one committed transaction as the job's `system` context. */
    function system<T>(fn: (db: DbTransaction) => Promise<T>): Promise<T> {
      return scratch.sql.begin(async (tx) => {
        await asApp(tx, { role: "system" });
        return fn(drizzleOver(tx, scratch.sql));
      }) as Promise<T>;
    }

    function deps(
      feed: GoogleFeedBuild,
      pages: ReadonlyMap<string, string>,
      indexing = true,
    ): FeedVerifyDeps {
      return {
        feedKeys: () => Promise.resolve(["pl-pl"]),
        build: () => Promise.resolve(feed),
        indexing,
        system,
        fetch: siteFetch(pages),
        alert: (name, input) =>
          raiseAlert(name, input, {
            transaction: (fn) =>
              scratch.sql.begin(async (tx) => {
                await asApp(tx, { role: "system" });
                return fn(runnerOf(tx));
              }) as never,
            sentry,
            enqueue: () => Promise.resolve(),
            environment: "test",
            log,
            strict: true,
          }),
        log,
      };
    }

    async function runs(): Promise<Record<string, unknown>[]> {
      return scratch.sql<Record<string, unknown>[]>`
        SELECT feed_key, items_in_feed, items_checked, mismatch_count, mismatches, status,
               error_code, finished_at IS NOT NULL AS finished
          FROM merchant_feed_check ORDER BY started_at`;
    }

    it("T-21: pages that match the feed give one passed row and no alert", async () => {
      await verifyFeeds(TODAY, deps(build(ITEMS), pagesOf()));
      expect(await runs()).toEqual([
        {
          feed_key: "pl-pl",
          items_in_feed: 3,
          items_checked: 3,
          mismatch_count: 0,
          mismatches: [],
          status: "passed",
          error_code: null,
          finished: true,
        },
      ]);
      expect(sentry).not.toHaveBeenCalled();
    });

    it("T-21: the second page's changed price fails the run with one mismatch and one Sentry event, no PII", async () => {
      const [, second] = ITEMS;
      if (second === undefined) throw new Error("fixture");
      const shown = formatMoney({ amountMinor: 24900, currency: "PLN" }, "pl");
      const pages = pagesOf(
        new Map([[second.link, pageOf(second).replace(SHOWN, shown)]]),
      );
      await verifyFeeds(TODAY, deps(build(ITEMS), pages));

      const rows = await runs();
      expect(rows).toEqual([
        {
          feed_key: "pl-pl",
          items_in_feed: 3,
          items_checked: 3,
          mismatch_count: 1,
          mismatches: [
            {
              itemId: "FO-BQ-002.PL.pl",
              field: "price",
              feedValue: SHOWN,
              pageValue: shown,
            },
          ],
          status: "failed",
          error_code: null,
          finished: true,
        },
      ]);
      expect(sentry).toHaveBeenCalledTimes(1);
      expect(sentry.mock.calls[0]?.[0]).toBe("merchant.feed_check_failed");
      const [alert] = await scratch.sql<{ name: string; context: unknown }[]>`
        SELECT name, context FROM ops_alert`;
      expect(alert).toEqual({
        name: "merchant.feed_check_failed",
        context: { count: 1, code: "failed" },
      });

      const written = JSON.stringify([rows, sentry.mock.calls, alert]);
      expect(written).not.toContain("?");
      expect(written).not.toContain("@");
      expect(written).not.toContain(PERSON);
    });

    it("T-21: a canonical with a query string is stored without it", async () => {
      const [first] = ITEMS;
      if (first === undefined) throw new Error("fixture");
      const tracked = `${first.link}?utm_source=${encodeURIComponent(EMAIL)}`;
      const pages = pagesOf(
        new Map([
          [
            first.link,
            pageOf(first).replace(`href="${first.link}"`, `href="${tracked}"`),
          ],
        ]),
      );
      await verifyFeeds(TODAY, deps(build(ITEMS), pages));
      const rows = await runs();
      expect(rows[0]?.["mismatches"]).toEqual([
        {
          itemId: "FO-BQ-001.PL.pl",
          field: "canonical",
          feedValue: first.link,
          pageValue: first.link,
        },
      ]);
      const written = JSON.stringify([rows, sentry.mock.calls]);
      expect(written).not.toContain("?");
      expect(written).not.toContain("utm_source");
    });

    it("runs once per feed and date: a second run on the same date writes and fetches nothing", async () => {
      await verifyFeeds(TODAY, deps(build(ITEMS), pagesOf()));
      const again = deps(build(ITEMS), pagesOf());
      expect(await verifyFeeds(TODAY, again)).toEqual([]);
      expect(again.fetch).not.toHaveBeenCalled();
      expect(await runs()).toHaveLength(1);
    });

    it("takes over the running row a crashed run left on that date", async () => {
      await scratch.sql`
        INSERT INTO merchant_feed_check
          (feed_key, items_in_feed, items_checked, mismatch_count, status)
        VALUES ('pl-pl', 3, 0, 0, 'running')`;
      await verifyFeeds(TODAY, deps(build(ITEMS), pagesOf()));
      expect(
        (await runs()).map((row) => [row["status"], row["finished"]]),
      ).toEqual([["passed", true]]);
    });

    it("writes no row for a feed whose flag is off", async () => {
      expect(
        await verifyFeeds(TODAY, deps(build([], false), pagesOf())),
      ).toEqual([]);
      expect(await runs()).toEqual([]);
    });

    it("warns once a flagged feed served no item on two runs in a row, in the indexing environment only", async () => {
      const yesterdaysRun = () => scratch.sql`
        UPDATE merchant_feed_check SET started_at = started_at - interval '1 day'`;
      // Outside the indexing environment every feed is empty by design (AC-4): no warning.
      await verifyFeeds(TODAY, deps(build([]), pagesOf(), false));
      await yesterdaysRun();
      await verifyFeeds(TODAY, deps(build([]), pagesOf(), false));
      expect(sentry).not.toHaveBeenCalled();

      await scratch.sql`DELETE FROM merchant_feed_check`;
      await verifyFeeds(TODAY, deps(build([]), pagesOf()));
      expect(sentry).not.toHaveBeenCalled();
      await yesterdaysRun();
      await verifyFeeds(TODAY, deps(build([]), pagesOf()));
      expect(sentry.mock.calls.map((call) => call[0])).toEqual([
        "merchant.feed_empty",
      ]);
      expect(
        (await runs()).map((row) => [row["items_in_feed"], row["status"]]),
      ).toEqual([
        [0, "passed"],
        [0, "passed"],
      ]);
    });

    it("T-03: the seeded flag reads off; the admin toggle turns it on for PL and purges catalog:PL", async () => {
      let now = 0;
      const reader = createFlagReader({
        load: () =>
          rolledBack(scratch.sql, async (tx) => {
            await asApp(tx, { role: "system" });
            return loadFlagSnapshot(drizzleOver(tx, scratch.sql));
          }),
        now: () => now,
      });
      const pl = { kind: "country", ref: "PL" } as const;
      expect(await reader.isEnabled("merchant.google_feed", pl)).toBe(false);

      const founder = randomUUID();
      await scratch.sql`INSERT INTO users (id, email) VALUES (${founder}, 'founder@example.test')`;
      await scratch.sql`INSERT INTO admin_profile (user_id, display_name) VALUES (${founder}, 'Founder Test')`;
      await scratch.sql`INSERT INTO user_role (user_id, role) VALUES (${founder}, 'admin')`;
      const run: AdminRunner = (context, fn) =>
        scratch.sql.begin(async (tx) => {
          await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
          await asApp(tx, { role: "admin", userId: founder });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never;
      const invalidated: (readonly string[])[] = [];
      const result = await toggleFlag(
        { userId: founder, requestId: randomUUID(), roles: ["admin"] },
        {
          key: "merchant.google_feed",
          scopeKind: "country",
          scopeRef: "PL",
          enabled: "on",
          version: NO_SCOPE_ROW,
        },
        {
          run,
          log,
          invalidate: (tags) => {
            invalidated.push(tags);
            return Promise.resolve();
          },
        },
      );
      expect(result).toMatchObject({ ok: true, changed: true });
      expect(invalidated).toEqual([["catalog:PL"]]);
      now = 60_000;
      expect(await reader.isEnabled("merchant.google_feed", pl)).toBe(true);
    });
  },
);
