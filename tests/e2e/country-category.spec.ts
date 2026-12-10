/**
 * The country category as served (spec 008 **AC-1**, AC-5, AC-6, AC-22, AC-23; T-01, T-05;
 * §14 **A7**, **A8 (c)**; TASK-110).
 *
 * What only a real request can prove: which URLs answer 200 and which 404 **with no `Location`**,
 * that the below-floor category is one of the 404s, that a trailing slash is the one shape that
 * redirects, that the document is the same bytes with cookies and without, and that the page
 * renders with JavaScript disabled — the honest form of "no client island", because a grid that
 * needs a script to appear has one whatever the bundle says.
 *
 * **Four locales, two of which have no page**, and that is the assertion rather than a gap: the
 * ~31 category slugs are human-authored per locale and never machine-drafted (§13 Q10), so `de`
 * and `pl` have no country-category URL until TASK-106 authors their slugs — and what must be true
 * meanwhile is that `/de/polen/blumen/rosen` is a **404 with no `Location`**, not a redirect to
 * English and not an English page under a German URL.
 *
 * The empty state is not here and cannot be: a category page exists only where six products do
 * (§2 row 7), so the empty grid has no URL to render at. The state that matters is the one above
 * it — a category that *falls* below the floor becomes a 404 at the next build — and that is
 * `tests/unit/catalog-category-data-flip.test.ts`, read from the other end.
 */
import { type APIRequestContext, expect, test } from "@playwright/test";

import { skipsOnCaseInsensitiveHost } from "../support/case-insensitive-host.ts";

/**
 * Page size and the corpus (spec 008 AC-10 as amended by §14 A-founder-2026-10-24a: "24 per page";
 * TASK-390). Poland's roses are 15 products, one page, so they draw no pager (§5.3 "single page
 * (not rendered)"); mixed flowers are 50, three pages of 24, 24 and 2. Both counts are pinned in
 * `tests/unit/listing-country-first-screen.test.tsx`. The cases that need a pager read the mixed
 * flowers; the rest keep the roses.
 */
const ROSES_COUNT = 15;
const MIXED = "/en/poland/flowers/mixed-flowers";
const PAGE_SIZE = 24;

/** One category page per locale that has one; the two that do not are asserted as 404s below. */
const CATEGORY_URLS = [
  "/en/poland/flowers/roses",
  "/en-gb/poland/flowers/roses",
  "/en/germany/flowers/hand-tied-bouquets",
  "/en-gb/romania/flowers/mixed-flowers",
] as const;

async function status(
  request: APIRequestContext,
  url: string,
): Promise<number> {
  const response = await request.get(url, { maxRedirects: 0 });
  return response.status();
}

test.describe("existence and the 404 shapes (AC-1, T-01)", () => {
  for (const url of CATEGORY_URLS) {
    test(`${url} is served`, async ({ request }) => {
      expect(await status(request, url)).toBe(200);
    });
  }

  test("a category below the six-product floor is a 404, not a thin page (§13 Q7)", async ({
    request,
  }) => {
    // Orchids has 3 products in Poland and sunflowers 4, against a floor of 6. Neither has a URL
    // in any locale, and neither is a `noindex` page or an empty grid: `plan/02` §6's "pages that
    // fail the rule are **not created**" is structural here.
    for (const url of [
      "/en/poland/flowers/orchids",
      "/en-gb/poland/flowers/orchids",
      "/en/poland/flowers/sunflowers",
    ]) {
      const response = await request.get(url, { maxRedirects: 0 });
      expect(response.status(), url).toBe(404);
      expect(response.headers()["location"], url).toBeUndefined();
    }
  });

  test("an unknown slug, another locale's segment, a missing slug locale and an unknown locale all 404 with no Location", async ({
    request,
  }) => {
    for (const url of [
      // an unknown category slug and an unknown country slug
      "/en/poland/flowers/orchidee",
      "/en/atlantis/flowers/roses",
      "/en/belgium/flowers/roses",
      // another locale's page segment and another locale's country slug
      "/en/poland/blumen/roses",
      "/en/polska/flowers/roses",
      "/pl/poland/flowers/roses",
      // an English or another locale's slug under a German or Polish URL: TASK-106 authored
      // `rosen` and `roze` (§13 Q10), and no half-translated URL is served or redirected
      "/de/polen/blumen/roses",
      "/pl/polska/kwiaty/roses",
      "/de/polen/blumen/roze",
      // an unknown locale
      "/fr/poland/flowers/roses",
      // one segment too deep
      "/en/poland/flowers/roses/red",
    ]) {
      const response = await request.get(url, { maxRedirects: 0 });
      expect(response.status(), url).toBe(404);
      expect(response.headers()["location"], url).toBeUndefined();
    }
  });

  test("an uppercase variant is not a page (ADR-0006: no case-fixing rewrite)", async ({
    baseURL,
    request,
  }) => {
    // AC-1 names the uppercase variant as a 404 shape, so 404 is the assertion — not "200 or
    // 404", which the route could not fail. The skip is about the **target**, not about the
    // machine Playwright runs on: `skipsOnCaseInsensitiveHost` (the shape of
    // `tests/e2e/locale-routing.spec.ts:45`, TASK-034) stands the case down only when the URL
    // points at a local macOS `pnpm start`, where Next resolves the mis-cased path out of the
    // correctly-cased prerendered file and answers 200 — a fact about APFS, not about this
    // repository. Pointed at the preview, Railway or CI's Linux it runs, including from a Mac,
    // which a `process.platform === "darwin"` predicate would have dropped in silence. The same
    // guard on every platform and every run is `tests/unit/catalog-routes-depth4.test.ts`'s six
    // uppercase rows. Do not probe this URL against a local build you are still measuring — the
    // 404 Next writes lands on the real page's file and serves "Page not found" until you rebuild
    // (carried forward in `docs/tasks/TASK-110.md` for TASK-118's `docs/runbooks/shop-pages.md`).
    test.skip(
      skipsOnCaseInsensitiveHost(baseURL),
      "case-insensitive local filesystem (APFS) serves the mis-cased path from the real page's prerendered HTML",
    );
    const response = await request.get("/en/poland/flowers/Roses", {
      maxRedirects: 0,
    });
    // What must never happen anywhere is a **redirect** that fixes the casing.
    expect(
      response.headers()["location"],
      "/en/poland/flowers/Roses",
    ).toBeUndefined();
    expect(response.status(), "/en/poland/flowers/Roses").toBe(404);
  });

  test("a trailing slash is a permanent redirect to the bare URL (§14 A7)", async ({
    request,
  }) => {
    const response = await request.get("/en/poland/flowers/roses/", {
      maxRedirects: 0,
    });
    expect([301, 308]).toContain(response.status());
    // The bare URL exactly (TASK-143): `toContain` was also satisfied by a redirect to itself or
    // to a guessed form of it.
    expect(response.headers()["location"]).toBe("/en/poland/flowers/roses");
  });
});

test.describe("what the page renders (AC-6, §14 A8 (c))", () => {
  test("one h1, the sibling row, one grid and no control that cannot act", async ({
    page,
  }) => {
    // Mixed flowers, not roses: the pager is counted below, and since 24 per page the roses are
    // one page with no pager (TASK-603).
    await page.goto(MIXED);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("Mixed flowers to Poland");
    await expect(page.locator("[data-fo-listing-grid]")).toHaveCount(1);
    await expect(page.locator("[data-fo-product-card]")).toHaveCount(PAGE_SIZE);
    // The sibling row is the whole browsing affordance (§13 Q6): links to pages that exist, the
    // current category marked and not a link to itself.
    // Above the grid, at every width, in the one "Categories" disclosure whose `<summary>` is
    // displayed (A-founder-2026-10-15c; TASK-241); no chip line beside it.
    const siblings = page.locator("main details[data-fo-listing-categories]");
    await expect(siblings).toHaveCount(1);
    await expect(siblings.locator("> summary")).toBeVisible();
    await expect(page.locator("main [data-fo-listing-chips]")).toHaveCount(0);
    await expect(siblings.locator("a")).not.toHaveCount(0);
    await expect(siblings.locator('[aria-current="page"]')).toHaveCount(1);
    // The Phase 0 state, said once in the quiet line (spec 043 AC-7).
    await expect(
      page
        .locator("main [data-fo-listing-status]")
        .getByText("Ordering opens soon"),
    ).toBeVisible();
    // Since spec 008 §14 A15 (TASK-187) the sort form and the pager are here: one `GET` form
    // above the grid (C3, TASK-241) whose `<noscript>` submit can act with no JavaScript (none
    // renders with it on; spec 043 item 3), and a pager of real links. Counted exactly, so a
    // basket or a second form fails here.
    await expect(page.locator('main form[method="get"]')).toHaveCount(1);
    await expect(page.locator("main button")).toHaveCount(0);
    await expect(page.locator("main select")).toHaveCount(1);
    await expect(
      page.locator('main nav[aria-label="Pages of products"]'),
    ).toHaveCount(1);
  });

  test("every link on the page is to a URL that exists (AC-5's link half)", async ({
    page,
    request,
  }) => {
    await page.goto(MIXED);
    const hrefs = await page
      .locator("main a[href^='/']")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("href") ?? ""),
      );
    expect(hrefs.length).toBeGreaterThan(5);
    // The pager's own `?page=N` links (N >= 2), and nothing else parameterised: since TASK-146
    // the country category pages, and spec 008 §14 A15 (a) reads AC-15's "no parameterised URL as
    // an `<a href>`" as sort and facet parameters, because AC-10 requires the pager's real links.
    const pagerHrefs = await page
      .locator("main nav[data-fo-pagination] a[href^='/']")
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("href") ?? ""),
      );
    // Fifty products at 24 a page: pages 2 and 3, each once in the pager's own links.
    expect([...new Set(pagerHrefs)].sort()).toEqual([
      `${MIXED}?page=2`,
      `${MIXED}?page=3`,
    ]);
    for (const href of new Set(hrefs)) {
      expect(href, href).not.toMatch(/[?&]sort=/u);
      if (/[?&]page=/u.test(href)) {
        expect(href, href).toMatch(
          /^\/en\/poland\/flowers\/mixed-flowers\?page=(?:[2-9]|[1-9]\d+)$/u,
        );
        expect(pagerHrefs, href).toContain(href);
      }
      expect(await status(request, href), href).toBe(200);
    }
  });

  test("nominates exactly one LCP image — the first card's photograph — and preloads that one (AC-24)", async ({
    page,
  }) => {
    // **The stated number, and why it is 1.** All fifteen of the fifteen cards of
    // `/en/poland/flowers/roses` carry an approved photograph since TASK-168 (three since
    // TASK-080), so AC-24's "exactly one image per page carries `priority`" has fifteen
    // candidates and must pick the first (one page of 24 since TASK-390). `EXPECTED_NOMINATIONS` is pinned to that corpus rather
    // than recomputed from the page: if the first card's photograph is ever withdrawn this goes
    // red and the new number is written here deliberately.
    //
    // Nothing below is counted from the page's own nominations — `preloads === priority` reads
    // the page against itself and would pass on a page that nominates nothing. The expectation is
    // the **first card's own `<source>`**, which is also AC-24's "built from the same manifest
    // lookup as its `srcset`": a nomination that moved to the second card would carry a different
    // descriptor and fail here.
    const EXPECTED_NOMINATIONS = 1;
    await page.goto("/en/poland/flowers/roses");

    const firstCard = page.locator("[data-fo-product-card]").first();
    await expect(firstCard).toBeVisible();
    const firstPhotograph = await firstCard
      .locator("picture source")
      .first()
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("srcset") ?? ""),
      );
    expect(firstPhotograph).toHaveLength(EXPECTED_NOMINATIONS);

    const preloaded = await page
      .locator('head link[rel="preload"][as="image"]')
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("imagesrcset") ?? ""),
      );
    // One `toEqual` that can fail on either side: a missing nomination, a second one, or one
    // built from a different lookup than the first card's own `<picture>`.
    expect(preloaded).toEqual(firstPhotograph);
    await expect(page.locator('img[fetchpriority="high"]')).toHaveCount(
      EXPECTED_NOMINATIONS,
    );
    await expect(page.locator('img[loading="eager"]')).toHaveCount(
      EXPECTED_NOMINATIONS,
    );
    // The other fourteen photographs on the page are lazy, which is the "and nothing else" half.
    await expect(page.locator("[data-fo-product-card] img")).toHaveCount(
      ROSES_COUNT,
    );
    // Scoped to `<main>`: the header's mega menu carries its own lazy featured photographs in its
    // closed panels (TASK-383), which are not this page's.
    await expect(page.locator('main img[loading="lazy"]')).toHaveCount(
      ROSES_COUNT - EXPECTED_NOMINATIONS,
    );
  });

  test("renders with JavaScript disabled (AC-23)", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/en/poland/flowers/roses");
    await expect(page.locator("[data-fo-product-card]")).toHaveCount(
      ROSES_COUNT,
    );
    // The sibling categories: the "Categories" disclosure, whose links are in the HTML closed
    // (A-founder-2026-10-15c; TASK-241). Real links.
    await expect(
      page.locator("main [data-fo-listing-categories] > summary"),
    ).toBeVisible();
    await expect(
      page.locator("main [data-fo-listing-categories] a[href]"),
    ).not.toHaveCount(0);
    await context.close();
  });
});

test.describe("the cached response (AC-22)", () => {
  test("carries no Vary and no Set-Cookie, and is byte-identical with the cookies", async ({
    request,
  }) => {
    const url = "/en/poland/flowers/roses";
    const plain = await request.get(url);
    const withCookies = await request.get(url, {
      headers: { cookie: "fo_locale=en; fo_currency=PLN; fo_consent=all" },
    });
    // Next's own `Vary` names the RSC routing headers and `Accept-Encoding`; what AC-22 forbids is
    // a response that varies by **cookie**, which is what would make a cached body differ per
    // visitor.
    expect(plain.headers()["vary"] ?? "").not.toMatch(/cookie/iu);
    expect(plain.headers()["set-cookie"]).toBeUndefined();
    expect(await withCookies.text()).toBe(await plain.text());
  });
});
