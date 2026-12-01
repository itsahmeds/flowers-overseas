/**
 * Spec 045's `/admin/search` without a database (§2.10, §5.3 "Admin"; AC-25's render half, T-25;
 * TASK-408). The windows and the k = 3 `HAVING` against Postgres are
 * `tests/integration/search-insights.test.ts`.
 *
 *  - `search.insights.view` is admin, ops and content: the page answers and the side bar shows
 *    "Search insights"; finance gets 403 before any read and no entry; no session redirects to
 *    sign-in; every `/admin` response carries `noindex, nofollow` and `no-store, private`;
 *  - each view reads once under `search.insights.view` and writes one `logAdminRead` row naming
 *    the window and the filters;
 *  - the URL's `days`, `locale` and `to` are parsed to 7, 30 or 90 (else 30), a launch locale and a
 *    registry country (else none);
 *  - the three tables with captions, header cells and end-aligned numbers, the share with no
 *    results through `Intl`, the queries inside `<bdi>`, the note under the threshold, and the
 *    empty state "No searches in this window yet.";
 *  - every key the page reads is under `admin.search`, present in `messages/admin/en.json` and in
 *    no public catalogue; no value has an em or en dash.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminHeaderRules } from "../../src/lib/admin-headers.ts";
import { adminNavFor } from "../../src/modules/admin/nav.ts";
import {
  type SearchInsights,
  noResultShareBp,
  parseSearchInsightsQuery,
  searchInsightsViewId,
  searchInsightsWindow,
} from "../../src/modules/admin/search-insights.ts";
import { renderServerMarkup } from "./support/render-server.ts";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

type Role = "admin" | "ops" | "finance" | "content";

const data = vi.hoisted(() => ({
  roles: ["admin"] as Role[] | null,
  insights: undefined as unknown,
  reads: [] as unknown[],
  views: [] as [string, string][],
}));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));

vi.mock("@/modules/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/admin")>();
  const session = () =>
    Promise.resolve(
      data.roles === null
        ? null
        : {
            userId: "11111111-1111-4111-8111-111111111111",
            displayName: "Admin Test",
            roles: data.roles,
            timeZone: "Europe/Tallinn",
          },
    );
  return {
    ...actual,
    requireAdminPage: (
      permission?: Parameters<typeof actual.requireAdminPage>[0],
    ) => actual.requireAdminPage(permission, { session }),
    adminRequestId: () => Promise.resolve("request-1"),
    logAdminRead: (_actor: unknown, entity: string, id: string) => {
      data.views.push([entity, id]);
      return Promise.resolve();
    },
  };
});

vi.mock("@/modules/admin/search-insights", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../src/modules/admin/search-insights.ts")
    >();
  return {
    ...actual,
    searchInsights: (
      ...[actor, query]: Parameters<typeof actual.searchInsights>
    ) =>
      actual.searchInsights(actor, query, {
        now: () => new Date("2027-05-20T15:00:00.000Z"),
        // The rows a real read returns; the SQL itself runs in the integration suite.
        run: (context) => {
          data.reads.push(context.action);
          return Promise.resolve(data.insights as never);
        },
      }),
  };
});

vi.mock("@/modules/business", () => ({
  countNewBusinessEnquiries: () => Promise.resolve(0),
}));

const { default: SearchPage } =
  await import("../../src/app/admin/(signed-in)/search/page.tsx");

const ROOT = join(import.meta.dirname, "..", "..");

function insights(
  overrides: Partial<SearchInsights> = {},
): Partial<SearchInsights> {
  return {
    totals: { searches: 1234, noResults: 37, withheld: 9 },
    top: [
      { query: "roses", searches: 40 },
      { query: "urodziny mama", searches: 3 },
    ],
    topNoResults: [{ query: "peonies", searches: 5 }],
    ...overrides,
  };
}

/** The read the mock returns: the window and the query come from the real function. */
function setInsights(value: Partial<SearchInsights>): void {
  data.insights = value;
}

async function page(params: Record<string, string> = {}): Promise<string> {
  const element = await SearchPage({ searchParams: Promise.resolve(params) });
  return renderServerMarkup(element);
}

beforeEach(() => {
  data.roles = ["admin"];
  data.reads = [];
  data.views = [];
  setInsights(insights());
});

describe("search.insights.view (AC-25)", () => {
  it.each(["admin", "ops", "content"] as const)(
    "%s sees the side bar entry and the page",
    async (role) => {
      data.roles = [role];
      expect(adminNavFor([role]).map((entry) => entry.key)).toContain("search");
      const html = await page();
      expect(html).toContain('href="/admin/search" aria-current="page"');
      expect(html).toContain(">Search insights</a>");
      expect(html).toContain("<h1");
    },
  );

  it("answers 403 to finance before any read or audit row, and hides the entry", async () => {
    data.roles = ["finance"];
    expect(adminNavFor(["finance"]).map((entry) => entry.key)).not.toContain(
      "search",
    );
    await expect(page()).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;403",
    });
    expect(data.reads).toEqual([]);
    expect(data.views).toEqual([]);
  });

  it("redirects to sign-in without a session", async () => {
    data.roles = null;
    await expect(page()).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT"),
    });
    await expect(page()).rejects.toMatchObject({
      digest: expect.stringContaining("/admin/sign-in"),
    });
    expect(data.reads).toEqual([]);
  });

  it("is covered by the /admin header rule: noindex, nofollow and no-store, private", () => {
    const rule = adminHeaderRules().find(
      (entry) => entry.source === "/admin/:path*",
    );
    expect(rule?.headers).toEqual([
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
      { key: "Cache-Control", value: "no-store, private" },
    ]);
  });

  it("reads once under search.insights.view and writes one logAdminRead row per view", async () => {
    await page({ days: "7", to: "pl" });
    expect(data.reads).toEqual(["search.insights.view"]);
    expect(data.views).toEqual([["search_insights", "7d.all.PL"]]);
    await page();
    expect(data.views).toEqual([
      ["search_insights", "7d.all.PL"],
      ["search_insights", "30d.all.all"],
    ]);
  });
});

describe("the page's parameters", () => {
  it("parses the window, the locale and the destination, else the defaults", () => {
    expect(parseSearchInsightsQuery({})).toEqual({ days: 30 });
    expect(
      parseSearchInsightsQuery({ days: "90", locale: "de", to: "pl" }),
    ).toEqual({ days: 90, locale: "de", destination: "PL" });
    expect(
      parseSearchInsightsQuery({
        days: "365",
        locale: "ar-XB",
        to: "zz",
      }),
    ).toEqual({ days: 30 });
    expect(parseSearchInsightsQuery({ days: ["7", "90"] })).toEqual({
      days: 7,
    });
    expect(parseSearchInsightsQuery({ days: "7", to: "<script>" })).toEqual({
      days: 7,
    });
  });

  it("names a view for the audit row and refuses anything else", () => {
    expect(
      searchInsightsViewId({ days: 90, locale: "en-gb", destination: "DE" }),
    ).toBe("90d.en-gb.DE");
  });

  it("spans the window's UTC days, today included", () => {
    const now = new Date("2027-05-20T00:10:00.000Z");
    expect(searchInsightsWindow(7, now)).toEqual({
      from: "2027-05-14",
      to: "2027-05-20",
    });
    expect(searchInsightsWindow(90, now).from).toBe("2027-02-20");
  });

  it("rounds the share with no results half up in basis points", () => {
    expect(noResultShareBp({ searches: 0, noResults: 0 })).toBe(0);
    expect(noResultShareBp({ searches: 3, noResults: 1 })).toBe(3333);
    expect(noResultShareBp({ searches: 3, noResults: 2 })).toBe(6667);
    expect(noResultShareBp({ searches: 1234, noResults: 37 })).toBe(300);
    expect(noResultShareBp({ searches: 8, noResults: 8 })).toBe(10_000);
  });
});

describe("/admin/search (AC-25)", () => {
  it("draws the totals, the two query tables with captions and end-aligned numbers", async () => {
    const html = await page();
    expect(html).toContain("<caption");
    expect(html).toContain("Search totals in the window");
    expect(html).toContain(
      "Queries searched at least 3 times in the window, most searched first",
    );
    expect(html).toContain('scope="col"');
    expect(html).toMatch(/<span data-total="searches">1,234<\/span>/u);
    expect(html).toMatch(/<span data-total="noResults">37<\/span>/u);
    expect(html).toMatch(/<span data-total="share">3\.00%<\/span>/u);
    expect(html).toMatch(/<span data-total="withheld">9<\/span>/u);
    expect(html).toContain("<bdi>roses</bdi>");
    expect(html).toContain("<bdi>urodziny mama</bdi>");
    expect(html).toContain("<bdi>peonies</bdi>");
    const top = html.slice(html.indexOf('data-table="top"'));
    expect(top.indexOf("roses")).toBeLessThan(top.indexOf("urodziny mama"));
    expect(html).toMatch(/class="[^"]*text-end[^"]*">40<\/td>/u);
  });

  it("offers the three windows as links that keep the filters, the current one marked", async () => {
    const html = await page({ days: "7", locale: "de", to: "pl" });
    expect(html).toContain('href="/admin/search?locale=de&amp;to=PL"');
    expect(html).toContain(
      'href="/admin/search?days=7&amp;locale=de&amp;to=PL" aria-current="page"',
    );
    expect(html).toContain(
      'href="/admin/search?days=90&amp;locale=de&amp;to=PL"',
    );
    expect(html).toContain('<input type="hidden" name="days" value="7"/>');
    expect(html).toContain('name="locale"');
    expect(html).toContain('name="to"');
    expect(html).toContain('href="/admin/search?days=7"');
  });

  it("says so when no query reached the threshold", async () => {
    setInsights(insights({ top: [], topNoResults: [] }));
    const html = await page();
    expect(html).toContain(
      "No query was searched 3 times or more in this window.",
    );
    expect(html).not.toContain('data-table="top"');
  });

  it("shows the empty state with no search in the window", async () => {
    setInsights(
      insights({
        totals: { searches: 0, noResults: 0, withheld: 0 },
        top: [],
        topNoResults: [],
      }),
    );
    const html = await page();
    expect(html).toContain("No searches in this window yet.");
    expect(html).not.toContain("<table");
  });

  it("renders a stored query as text inside bdi, never as markup", async () => {
    setInsights(insights({ top: [{ query: "script alert", searches: 4 }] }));
    const html = await page();
    expect(html).toContain("<bdi>script alert</bdi>");
  });
});

/** Every `adminT("…")` key in the page's source. */
function pageKeys(): string[] {
  const source = readFileSync(
    join(ROOT, "src/app/admin/(signed-in)/search/page.tsx"),
    "utf8",
  );
  return [...source.matchAll(/adminT\(\s*["`]([^"`$]+)["`]/gu)].map(
    (match) => match[1] ?? "",
  );
}

function lookup(catalogue: unknown, key: string): unknown {
  let node = catalogue;
  for (const part of key.split(".")) {
    if (node === null || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

describe("the page's message keys (AC-25)", () => {
  const admin: unknown = JSON.parse(
    readFileSync(join(ROOT, "messages/admin/en.json"), "utf8"),
  );

  it("reads every key from admin.search, and each exists", () => {
    const keys = pageKeys();
    expect(keys.length).toBeGreaterThan(20);
    expect(keys.filter((key) => !key.startsWith("admin.search."))).toEqual([]);
    expect(
      keys.filter((key) => typeof lookup(admin, key) !== "string"),
    ).toEqual([]);
  });

  it("labels the side bar entry from admin.search.navLabel", () => {
    const frame = readFileSync(
      join(ROOT, "src/app/admin/(signed-in)/frame.tsx"),
      "utf8",
    );
    expect(frame).toContain('adminT("admin.search.navLabel")');
    expect(lookup(admin, "admin.nav.search")).toBeUndefined();
  });

  it("has no em or en dash and no review fields", () => {
    const block = JSON.stringify(lookup(admin, "admin.search"));
    expect(block).not.toMatch(/[–—]/u);
    expect(block).not.toMatch(/reviewed/u);
  });

  it("adds no admin.search key to a public catalogue", () => {
    for (const name of ["en", "en-gb", "de", "pl"]) {
      const catalogue: unknown = JSON.parse(
        readFileSync(join(ROOT, `messages/${name}.json`), "utf8"),
      );
      expect(lookup(catalogue, "admin")).toBeUndefined();
    }
  });
});
