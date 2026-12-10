/**
 * The country shop root as served (spec 008 **AC-1**, AC-6, **AC-8**, AC-22, AC-23, **AC-24**;
 * T-01, T-08, T-24; §14 **A7**; TASK-109).
 *
 * What only a real request can prove: which URLs answer 200 and which 404 **with no `Location`**,
 * that a trailing slash is the one shape that redirects rather than 404s, that the document is the
 * same bytes for a visitor with cookies and one without, and that the page renders with JavaScript
 * disabled — the honest form of "no client island", because a grid that needs a script to appear
 * has one whatever the bundle says.
 *
 * The empty state (AC-8) is **not** here: §2 row 6 gives a shop root only where ≥1 deliverable
 * product does, so no URL on the committed corpus reaches it. Spec 008 §14 **A8 (b)** allows the
 * dev gallery or a fixture provider swap; this task uses the gallery — TASK-108's
 * `/dev/components` renders `ListingEmpty` and `tests/a11y/dev-components.spec.ts` audits it —
 * plus the page-level unit assertion in `tests/unit/catalog-shop-page.test.tsx`. The scan below
 * checks the gallery's rendered empty state for the three things AC-8 names.
 */
import { type APIRequestContext, expect, test } from "@playwright/test";

import { skipsOnCaseInsensitiveHost } from "../support/case-insensitive-host.ts";

const SHOP_URLS = [
  "/en/poland/flowers",
  "/en-gb/poland/flowers",
  "/de/polen/blumen",
  "/pl/polska/kwiaty",
] as const;

async function status(
  request: APIRequestContext,
  url: string,
): Promise<number> {
  const response = await request.get(url, { maxRedirects: 0 });
  return response.status();
}

test.describe("existence and the 404 shapes (AC-1, T-01)", () => {
  for (const url of SHOP_URLS) {
    test(`${url} is served`, async ({ request }) => {
      expect(await status(request, url)).toBe(200);
    });
  }

  test("an unknown slug, another locale's segment, casing and an unknown locale all 404 with no Location", async ({
    request,
  }) => {
    for (const url of [
      // an unknown country slug and a country that is not a destination
      "/en/atlantis/flowers",
      "/en/belgium/flowers",
      // another locale's segment and another locale's slug
      "/en/poland/blumen",
      "/en/polska/kwiaty",
      "/pl/poland/flowers",
      // an unknown page segment under a real destination
      "/en/poland/bouquets",
      // an unknown locale
      "/fr/poland/flowers",
      // the bare page segment (§13 Q4): no country-less categories index ships. The category hub
      // one level down (`/en/flowers/roses`) is TASK-112's and now answers 200 — its own matrix
      // lives in `tests/e2e/hubs.spec.ts`.
      "/en/flowers",
    ]) {
      const response = await request.get(url, { maxRedirects: 0 });
      expect(response.status(), url).toBe(404);
      expect(response.headers()["location"], url).toBeUndefined();
    }
  });

  test("an uppercase variant is not a page (ADR-0006: no case-fixing rewrite)", async ({
    request,
    baseURL,
  }) => {
    // Skipped against a case-insensitive *target*, not on a case-insensitive *machine* — a run
    // from a Mac against the preview or Railway is testing Linux and must run the case.
    //
    // It used to assert `expect([200, 404]).toContain(status)`, which is the whole outcome space
    // of this request: the case passed with its subject removed (TASK-143). Worse, it issued the
    // mis-cased request unguarded, and on APFS that makes Next write its 404 document into the
    // correctly-cased prerender file — `/en/poland/flowers` then serves "Page not found" across
    // server restarts until `.next` is deleted. A local e2e run was corrupting its own build.
    test.skip(
      skipsOnCaseInsensitiveHost(baseURL),
      "case-insensitive target filesystem serves the mis-cased path from the real page's prerendered HTML",
    );
    const response = await request.get("/en/Poland/flowers", {
      maxRedirects: 0,
    });
    expect(response.headers()["location"]).toBeUndefined();
    expect(response.status()).toBe(404);
  });

  test("a trailing slash is a permanent redirect to the bare URL (§14 A7)", async ({
    request,
  }) => {
    const response = await request.get("/en/poland/flowers/", {
      maxRedirects: 0,
    });
    expect([301, 308]).toContain(response.status());
    // The bare URL exactly (TASK-143): `toContain` was also satisfied by a redirect to itself,
    // `/en/poland/flowers/`, or to a guessed form such as `/en/poland/flowers?…` — the two things
    // this case exists to forbid. `tests/e2e/corridor.spec.ts` pins its target the same way.
    expect(response.headers()["location"]).toBe("/en/poland/flowers");
  });
});

/**
 * One page of the shop root: 24 products (spec 008 AC-10 as amended by §14
 * A-founder-2026-10-24a, "24 per page"; AC-91: "page 1 of each country shop root holds 24 cards";
 * TASK-390). Poland lists 84, so page 1 is full.
 */
const PAGE_SIZE = 24;

test.describe("what the page renders (AC-6, AC-24)", () => {
  test("opens with the priced grid, before any prose block", async ({
    page,
  }) => {
    await page.goto("/en/poland/flowers");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("[data-fo-listing-grid]")).toHaveCount(1);
    await expect(page.locator("[data-fo-product-card]")).toHaveCount(PAGE_SIZE);
    // The Phase 0 state, said once in the quiet line (spec 043 AC-7): no control that cannot act.
    // The one form in `<main>` is TASK-114's sort control, a `GET` form that re-renders the same
    // bouquets in another order; its Sort button is in `<noscript>` (spec 043 item 3), so with
    // JavaScript on `<main>` holds no button at all. Counted exactly, so a basket, an email
    // capture or a second form fails here.
    await expect(
      page
        .locator("main [data-fo-listing-status]")
        .getByText("Ordering opens soon"),
    ).toBeVisible();
    await expect(page.locator('main form[method="get"]')).toHaveCount(1);
    await expect(page.locator("main form")).toHaveCount(1);
    await expect(page.locator("main button")).toHaveCount(0);
  });

  test("nominates exactly one LCP image — the first card's photograph — and preloads that one (AC-24)", async ({
    page,
  }) => {
    // **The stated number, and why it is 1** (TASK-143). All 24 cards of page 1 of
    // `/en/poland/flowers` carry an approved photograph since TASK-168 (two since TASK-080), so
    // AC-24's "exactly one image per page carries `priority`" must pick the first.
    // This case used to assert `preloads === priority` with `priority <= 1`: the page read
    // against itself, which a page nominating nothing passes as zero-vs-zero. The expectation is
    // now the **first card's own `<source>`** — PR 89 round 3's idiom from
    // `tests/e2e/country-category.spec.ts` — so a missing nomination, a second one, or one that
    // moved to the second photograph fails here. If the first card's photograph is ever
    // withdrawn this goes red and the new numbers are written here deliberately.
    const EXPECTED_NOMINATIONS = 1;
    await page.goto("/en/poland/flowers");

    const firstCard = page.locator("[data-fo-product-card]").first();
    await expect(firstCard).toBeVisible();
    // The whole descriptor React's `preload()` emits, `imagesrcset` **and** `imagesizes`
    // (`tests/support/lcp-nomination.ts`'s `ImageDescriptor`): comparing the srcset alone let a
    // preload with the wrong `sizes` — the browser then fetches a different candidate than the
    // `<picture>` does — pass here and fail only in the unit half (`/review 99` round 1).
    const firstPhotograph = await firstCard
      .locator("picture source")
      .first()
      .evaluateAll((nodes) =>
        nodes.map((node) => ({
          srcset: node.getAttribute("srcset") ?? "",
          sizes: node.getAttribute("sizes") ?? "",
        })),
      );
    expect(firstPhotograph).toHaveLength(EXPECTED_NOMINATIONS);

    const preloaded = await page
      .locator('head link[rel="preload"][as="image"]')
      .evaluateAll((nodes) =>
        nodes.map((node) => ({
          srcset: node.getAttribute("imagesrcset") ?? "",
          sizes: node.getAttribute("imagesizes") ?? "",
        })),
      );
    expect(preloaded).toEqual(firstPhotograph);
    await expect(
      firstCard.locator('img[fetchpriority="high"][loading="eager"]'),
    ).toHaveCount(EXPECTED_NOMINATIONS);
    await expect(page.locator('img[fetchpriority="high"]')).toHaveCount(
      EXPECTED_NOMINATIONS,
    );
    await expect(page.locator('img[loading="eager"]')).toHaveCount(
      EXPECTED_NOMINATIONS,
    );
    // The other 23 photographs on the page are lazy, which is the "and nothing else" half.
    await expect(page.locator("[data-fo-product-card] img")).toHaveCount(
      PAGE_SIZE,
    );
    // Scoped to `<main>`: the header's mega menu carries its own lazy featured photographs in its
    // closed panels (TASK-383), which are not this page's.
    await expect(page.locator('main img[loading="lazy"]')).toHaveCount(
      PAGE_SIZE - EXPECTED_NOMINATIONS,
    );
  });

  test("renders with JavaScript disabled (AC-23)", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/en/poland/flowers");
    await expect(page.locator("[data-fo-product-card]")).toHaveCount(PAGE_SIZE);
    await expect(page.locator("[data-fo-category-tile]").first()).toBeVisible();
    await expect(page.locator("table caption")).toBeVisible();
    await context.close();
  });
});

test.describe("the cached response (AC-22)", () => {
  test("carries no Vary and no Set-Cookie, and is byte-identical with the cookies", async ({
    request,
  }) => {
    const plain = await request.get("/en/poland/flowers");
    const withCookies = await request.get("/en/poland/flowers", {
      headers: { cookie: "fo_locale=en; fo_currency=PLN; fo_consent=all" },
    });
    // Next's own `Vary` names the RSC routing headers and `Accept-Encoding`; what AC-22 forbids
    // is a response that varies by **cookie**, which is what would make a cached body differ per
    // visitor (`tests/e2e/corridor.spec.ts` reads AC-23 the same way).
    expect(plain.headers()["vary"] ?? "").not.toMatch(/cookie/iu);
    expect(plain.headers()["set-cookie"]).toBeUndefined();
    expect(await withCookies.text()).toBe(await plain.text());
  });
});

test.describe("the empty state, through the gallery (AC-8, T-08, §14 A8 (b))", () => {
  test("one sentence, the ways out, and no grid, skeleton or card", async ({
    page,
  }) => {
    const response = await page.goto("/dev/components");
    expect(
      response?.status(),
      "/dev/components must be served; is ENABLE_DEV_UI=true on the target?",
    ).toBe(200);

    const empty = page.locator("[data-fo-listing-empty]").first();
    await expect(empty).toBeVisible();
    await expect(empty.locator("ul")).toHaveCount(0);
    await expect(empty.locator("[data-fo-product-card]")).toHaveCount(0);
    await expect(empty.locator("[data-fo-listing-grid]")).toHaveCount(0);
    await expect(empty.locator("a")).not.toHaveCount(0);
    const text = await empty.innerText();
    expect(text).toMatch(/Nothing we can deliver/iu);
    expect(text).not.toMatch(/[£€]|PLN|zł/u);
  });
});
