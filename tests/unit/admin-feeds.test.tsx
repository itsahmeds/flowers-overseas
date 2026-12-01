/**
 * Spec 046's admin feeds pages without a database (§5.3, AC-22, AC-23; T-22's render half, T-24;
 * TASK-455):
 *
 *  - `feeds.view` is admin, content and ops; finance gets 403 on both pages before any read, and
 *    the side bar entry shows for exactly the three roles, labelled from `admin.feeds.navLabel`;
 *  - `/admin/feeds`: one row per eligible feed with its name through `Intl`, its address, its gate
 *    chips, the served count, the preview count with the Preview chip, the excluded count and the
 *    last check (passed, failed with its mismatch link, error with its code, not checked, not
 *    checked yet); the indexing banner open and closed; the empty state; the Flags link for a role
 *    holding `flags.toggle` only;
 *  - `/admin/feeds/[feedKey]`: the preview label on the head, the banner, the tile and the items
 *    caption; each item's price as the page shows it and as sent, and its parity marker; the
 *    exclusions in plain words with their codes; the runs with a failed run's mismatch on the
 *    blush row and an error run's code; zero items; no runs; 404 for an ineligible key;
 *  - the pages' message keys: every one under `admin.feeds`, every one present, none public.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminGoogleFeed } from "../../src/lib/merchant-feed.ts";
import { adminNavFor } from "../../src/modules/admin/nav.ts";
import {
  type FeedRun,
  type FeedsSources,
  feedIdentity,
  lastCheck,
  skuOfItemId,
} from "../../src/modules/admin/feeds.ts";
import type { GoogleFeedBuild } from "../../src/modules/catalog/index.ts";
import {
  type GoogleFeedItem,
  GoogleFeedItemSchema,
} from "../../src/modules/seo/index.ts";
import { renderServerMarkup } from "./support/render-server.ts";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");
vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://flowersoverseas.com");

type Role = "admin" | "ops" | "finance" | "content";

const data = vi.hoisted(() => ({
  roles: ["admin"] as Role[],
  keys: [] as string[],
  feeds: new Map<string, unknown>(),
  runs: [] as unknown[],
  reads: 0,
  actions: [] as string[],
}));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));

vi.mock("@/modules/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/admin")>();
  const session = () =>
    Promise.resolve({
      userId: "11111111-1111-4111-8111-111111111111",
      displayName: "Admin Test",
      roles: data.roles,
      timeZone: "Europe/Tallinn",
    });
  return {
    ...actual,
    requireAdminPage: (
      permission?: Parameters<typeof actual.requireAdminPage>[0],
    ) => actual.requireAdminPage(permission, { session }),
    adminRequestId: () => Promise.resolve("request-1"),
  };
});

vi.mock("@/modules/business", () => ({
  countNewBusinessEnquiries: () => Promise.resolve(0),
}));

/** The reads, faked at the module's own seam: the builds by key, the run rows as stored. */
const SOURCES: FeedsSources = {
  feedKeys: () => {
    data.reads += 1;
    return Promise.resolve(data.keys);
  },
  feed: (key) => {
    data.reads += 1;
    return Promise.resolve(data.feeds.get(key) as AdminGoogleFeed | undefined);
  },
  run: (context) => {
    data.reads += 1;
    data.actions.push(context.action);
    return Promise.resolve(data.runs as never);
  },
};

vi.mock("@/modules/admin/feeds", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/modules/admin/feeds.ts")>();
  return {
    ...actual,
    feedsOverview: (
      ...[actor, deployment]: Parameters<typeof actual.feedsOverview>
    ) => actual.feedsOverview(actor, deployment, SOURCES),
    feedDetail: (
      ...[actor, key, deployment]: Parameters<typeof actual.feedDetail>
    ) => actual.feedDetail(actor, key, deployment, SOURCES),
  };
});

const { default: FeedsPage } =
  await import("../../src/app/admin/(signed-in)/feeds/page.tsx");
const { default: FeedPage } =
  await import("../../src/app/admin/(signed-in)/feeds/[feedKey]/page.tsx");

/* -------------------------------------------------------------------------- */
/* Fixtures: synthetic catalogue values, no real person                       */
/* -------------------------------------------------------------------------- */

const ORIGIN = "https://flowersoverseas.com";

function item(
  sku: string,
  minor: string,
  availability: GoogleFeedItem["availability"] = "in_stock",
): GoogleFeedItem {
  return GoogleFeedItemSchema.parse({
    id: `${sku}.PL.pl`,
    title: `Bukiet ${sku}`,
    description: "Bukiet z dostawą.",
    link: `${ORIGIN}/pl/polska/produkt/${sku.toLowerCase()}`,
    imageLink: `${ORIGIN}/media/${sku.toLowerCase()}-1200.webp`,
    additionalImageLinks: [],
    availability,
    price: { value: minor, currency: "PLN" },
    brand: "Flowers Overseas",
    condition: "new",
    identifierExists: "no",
    googleProductCategory: 2899,
    productType: "bouquet > roses",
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

const GATES_OPEN = {
  feedOn: true,
  indexingEnvironment: false,
  checkoutReal: true,
} as const;

function build(
  feedKey: string,
  preview: boolean,
  gates: GoogleFeedBuild["gates"],
  items: readonly GoogleFeedItem[],
  exclusions: GoogleFeedBuild["exclusions"] = [],
): GoogleFeedBuild {
  const closedBy = !gates.feedOn
    ? "flag_off"
    : !gates.indexingEnvironment
      ? "not_indexing_environment"
      : !gates.checkoutReal
        ? "checkout_not_real"
        : null;
  return {
    feedKey,
    preview,
    gates,
    closedBy,
    items: preview || closedBy === null ? items : [],
    exclusions: preview || closedBy === null ? exclusions : [],
  };
}

function feed(
  feedKey: string,
  gates: GoogleFeedBuild["gates"],
  items: readonly GoogleFeedItem[],
  exclusions: GoogleFeedBuild["exclusions"] = [],
): AdminGoogleFeed {
  return {
    served: build(feedKey, false, gates, items, exclusions),
    preview: build(feedKey, true, gates, items, exclusions),
  };
}

const PL_ITEMS = [
  item("FO-AR-001", "229.00"),
  item("FO-AR-002", "189.00"),
  item("FO-AR-005", "319.00", "out_of_stock"),
];

const PL_EXCLUSIONS = [
  { sku: "FO-AR-007", reason: "no_real_photo" },
  { sku: "FO-AR-011", reason: "image_too_small" },
] as const;

function run(overrides: Partial<FeedRun> = {}): FeedRun {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    feedKey: "pl-pl",
    startedAt: new Date("2026-12-01T02:00:00.000Z"),
    finishedAt: new Date("2026-12-01T02:01:00.000Z"),
    itemsInFeed: 3,
    itemsChecked: 3,
    mismatchCount: 0,
    mismatches: [],
    status: "passed",
    errorCode: null,
    ...overrides,
  };
}

const FAILED = run({
  id: "33333333-3333-4333-8333-333333333333",
  startedAt: new Date("2026-11-30T02:00:00.000Z"),
  status: "failed",
  mismatchCount: 1,
  mismatches: [
    {
      itemId: "FO-AR-003.PL.pl",
      field: "price",
      feedValue: "229.00 PLN",
      pageValue: "249.00 PLN",
    },
  ],
});

const ERRORED = run({
  id: "44444444-4444-4444-8444-444444444444",
  startedAt: new Date("2026-11-28T02:00:00.000Z"),
  finishedAt: null,
  itemsChecked: 0,
  status: "error",
  errorCode: "feed_build_failed",
});

beforeEach(() => {
  data.roles = ["admin"];
  data.reads = 0;
  data.actions = [];
  data.keys = ["pl-pl", "de-de", "de-en"];
  data.feeds = new Map<string, unknown>([
    ["pl-pl", feed("pl-pl", GATES_OPEN, PL_ITEMS, [...PL_EXCLUSIONS])],
    [
      "de-de",
      feed(
        "de-de",
        { ...GATES_OPEN, feedOn: false },
        [],
        [{ sku: "FO-AR-014", reason: "not_indexable" }],
      ),
    ],
    ["de-en", feed("de-en", { ...GATES_OPEN, checkoutReal: false }, [])],
  ]);
  data.runs = [run()];
});

async function overview(): Promise<string> {
  return renderServerMarkup(await FeedsPage());
}

async function detail(feedKey = "pl-pl"): Promise<string> {
  return renderServerMarkup(
    await FeedPage({ params: Promise.resolve({ feedKey }) }),
  );
}

/* -------------------------------------------------------------------------- */
/* Pure parts                                                                 */
/* -------------------------------------------------------------------------- */

describe("the pure parts", () => {
  it("reads a feed key into its country, locale and native currency", () => {
    expect(feedIdentity("de-en")).toEqual({
      feedKey: "de-en",
      iso2: "DE",
      locale: "en",
      currency: "EUR",
    });
    expect(feedIdentity("PL_pl")).toBeUndefined();
    expect(feedIdentity("xx-yy")).toBeUndefined();
  });

  it("says why there is no run: not checked while the flag is off, not yet once it is on", () => {
    expect(lastCheck(false, undefined)).toEqual({ kind: "notChecked" });
    expect(lastCheck(true, undefined)).toEqual({ kind: "notCheckedYet" });
    const newest = run();
    expect(lastCheck(false, newest)).toEqual({ kind: "run", run: newest });
  });

  it("reads the SKU out of an item id, dots and all", () => {
    expect(skuOfItemId("FO-BQ-001.PL.pl")).toBe("FO-BQ-001");
    expect(skuOfItemId("FO-BQ-001.GB.en-gb")).toBe("FO-BQ-001");
  });
});

/* -------------------------------------------------------------------------- */
/* Permission and navigation                                                  */
/* -------------------------------------------------------------------------- */

describe("feeds.view (AC-22)", () => {
  it.each(["admin", "content", "ops"] as const)(
    "%s sees the side bar entry and both pages",
    async (role) => {
      data.roles = [role];
      expect(adminNavFor([role]).map((entry) => entry.key)).toContain("feeds");
      const list = await overview();
      expect(list).toContain('href="/admin/feeds" aria-current="page"');
      expect(list).toContain(">Google feeds</a>");
      expect(await detail()).toContain("Poland · Polish");
    },
  );

  it("answers 403 to finance on both pages before any read, and hides the entry", async () => {
    data.roles = ["finance"];
    expect(adminNavFor(["finance"]).map((entry) => entry.key)).not.toContain(
      "feeds",
    );
    await expect(overview()).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;403",
    });
    await expect(detail()).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;403",
    });
    expect(data.reads).toBe(0);
  });

  it("reads the runs under the feeds.view admin action", async () => {
    await overview();
    await detail();
    expect(data.actions).toEqual(["feeds.view", "feeds.view"]);
  });
});

/* -------------------------------------------------------------------------- */
/* /admin/feeds                                                               */
/* -------------------------------------------------------------------------- */

describe("/admin/feeds (AC-22)", () => {
  it("names each feed through Intl and gives its address", async () => {
    const html = await overview();
    expect(html).toContain("Poland · Polish");
    expect(html).toContain("Germany · German");
    expect(html).toContain("Germany · English");
    expect(html).toContain(`${ORIGIN}/feeds/google/pl-pl.xml`);
    expect(html).toContain(`${ORIGIN}/feeds/google/de-en.xml`);
  });

  it("shows the served count with every gate applied and the preview count with the Preview chip", async () => {
    const html = await overview();
    // Outside the indexing environment Google gets 0; the preview still shows 3.
    expect(html).toContain('data-served="pl-pl">0</b>');
    expect(html).toContain('data-preview="pl-pl">3</span>');
    expect(html).toMatch(/data-preview="pl-pl">3<\/span> <span[^>]*>Preview</u);
  });

  it("serves the items once every gate is open", async () => {
    data.feeds.set(
      "pl-pl",
      feed("pl-pl", { ...GATES_OPEN, indexingEnvironment: true }, PL_ITEMS),
    );
    expect(await overview()).toContain('data-served="pl-pl">3</b>');
  });

  it("says in the banner that search engines cannot see the site yet", async () => {
    const html = await overview();
    expect(html).toContain(
      "Search engines cannot see this site yet, so every feed serves 0 products.",
    );
    expect(html).not.toContain("Search engines can see the site.");
  });

  it("names gates 2 and 3 per row in words", async () => {
    const html = await overview();
    expect(html).toContain("Flag off");
    expect(html).toContain("Checkout not real");
    expect(html).toContain("Real checkout");
  });

  it("links a closed flag to Flags for admin only", async () => {
    expect(await overview()).toContain("Turn on in Flags");
    data.roles = ["ops"];
    expect(await overview()).not.toContain("Turn on in Flags");
  });

  it("gives each last-check state its words", async () => {
    data.keys = ["pl-pl", "de-de", "de-en"];
    data.runs = [run()];
    const html = await overview();
    expect(html).toContain("Passed");
    expect(html).toContain(
      "Not checked: the check runs on feeds whose flag is on",
    );
    expect(html).toContain("Not checked yet");
  });

  it("links a failed check's mismatches to the run on the feed page", async () => {
    data.runs = [FAILED];
    expect(await overview()).toMatch(
      /href="\/admin\/feeds\/pl-pl#runs"[^>]*>1 mismatch</u,
    );
  });

  it("shows an error check's code as stored", async () => {
    data.runs = [ERRORED];
    const html = await overview();
    expect(html).toContain("The check could not finish");
    expect(html).toContain("<code>feed_build_failed</code>");
  });

  it("says why there is no feed when no country is live", async () => {
    data.keys = [];
    const html = await overview();
    expect(html).toContain("No feed yet");
    expect(html).toContain('href="/admin/countries"');
  });
});

/* -------------------------------------------------------------------------- */
/* /admin/feeds/[feedKey]                                                     */
/* -------------------------------------------------------------------------- */

describe("/admin/feeds/[feedKey] (AC-6's listing, AC-18's input, AC-22)", () => {
  it("labels the preview on the head, the banner, the tile and the items caption", async () => {
    const html = await detail();
    expect(html).toContain(
      "This page shows a preview: the products the feed would send if all three whole-feed gates were open.",
    );
    expect(html.match(/>Preview<\/span>/gu)?.length).toBe(4);
  });

  it("gives each item's price as the page shows it and as the XML sends it", async () => {
    const html = await detail();
    expect(html).toContain("229,00 zł");
    expect(html).toContain('<code class="text-[13px]">229.00 PLN</code>');
    expect(html).toContain("out_of_stock");
  });

  it("marks every preview item for the parity test, and nothing else", async () => {
    const html = await detail();
    const markers = [...html.matchAll(/data-feed-item-link="([^"]+)"/gu)].map(
      (match) => match[1],
    );
    expect(markers).toEqual(PL_ITEMS.map((entry) => entry.link));
    expect(html).toContain(
      `data-feed-item-link="${ORIGIN}/pl/polska/produkt/fo-ar-001" data-feed-item-price="229.00" data-feed-item-currency="PLN"`,
    );
  });

  it("lists each exclusion with its reason in plain words and its code", async () => {
    const html = await detail();
    expect(html).toContain("The main image is not a real photograph yet.");
    expect(html).toContain("The main photograph is under 800 px on one side.");
    expect(html).toContain("no_real_photo");
    expect(html).toContain("FO-AR-011");
  });

  it("puts a failed run's mismatch on the blush row, named in words", async () => {
    data.runs = [run(), FAILED, ERRORED];
    const html = await detail();
    expect(html).toMatch(
      /<tr class="\[&amp;&gt;td\]:bg-blush">(?:(?!<\/tr>)[\s\S])*FO-AR-003\.PL\.pl(?:(?!<\/tr>)[\s\S])*price(?:(?!<\/tr>)[\s\S])*249\.00 PLN/u,
    );
    expect(html.match(/\[&amp;&gt;td\]:bg-blush/gu)?.length).toBe(2);
    expect(html).toContain("feed_build_failed");
    expect(html).toContain("not finished");
  });

  it("says so when no product would be sent and when no check ran yet", async () => {
    data.runs = [];
    const html = await detail("de-de");
    expect(html).toContain("No product would be sent");
    expect(html).toContain("Every product priced in Germany fails a check.");
    expect(html).toContain("No check yet");
    expect(html).toContain(
      "The page is not indexed in this language (copy not reviewed).",
    );
  });

  it("names the closed whole-feed gates", async () => {
    const html = await detail("de-de");
    expect(html).toContain(
      "Closed: </span>Flag merchant.google_feed is on for Germany",
    );
    expect(html).toContain(
      "Open: </span>Checkout takes real payments in Germany",
    );
    expect(html).toContain(
      "Google receives 0 products from this feed until every gate is open.",
    );
  });

  it("answers 404 to a key that is not an eligible feed", async () => {
    await expect(detail("pl-en")).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
    await expect(detail("PL_pl")).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
  });
});

/* -------------------------------------------------------------------------- */
/* AC-23: the keys                                                            */
/* -------------------------------------------------------------------------- */

const ROOT = resolve(import.meta.dirname, "../..");
const PAGES = join(ROOT, "src/app/admin/(signed-in)/feeds");

function pageSources(): string[] {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx?$/u.test(entry.name))
        files.push(readFileSync(path, "utf8"));
    }
  };
  walk(PAGES);
  return files;
}

function has(messages: unknown, key: string): boolean {
  let node = messages;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null || !(part in node)) {
      return false;
    }
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string";
}

describe("the pages' message keys (AC-23)", () => {
  const admin: unknown = JSON.parse(
    readFileSync(join(ROOT, "messages/admin/en.json"), "utf8"),
  );

  it("reads every key from admin.feeds, and each exists", () => {
    const keys = pageSources().flatMap((source) =>
      [...source.matchAll(/adminT\(\s*["`]([^"`$]+)["`]/gu)].map(
        (match) => match[1] ?? "",
      ),
    );
    expect(keys.length).toBeGreaterThan(40);
    expect(keys.filter((key) => !key.startsWith("admin.feeds."))).toEqual([]);
    expect(keys.filter((key) => !has(admin, key))).toEqual([]);
  });

  it("labels the side bar entry from admin.feeds.navLabel", () => {
    const frame = readFileSync(
      join(ROOT, "src/app/admin/(signed-in)/frame.tsx"),
      "utf8",
    );
    expect(frame).toContain('adminT("admin.feeds.navLabel")');
    expect(has(admin, "admin.nav.feeds")).toBe(false);
  });

  it("adds no feeds namespace to any public catalogue", () => {
    for (const name of ["en", "en-gb", "de", "pl"]) {
      const catalogue = readFileSync(
        join(ROOT, `messages/${name}.json`),
        "utf8",
      );
      expect(catalogue).not.toMatch(/"feeds"\s*:/u);
    }
  });
});
