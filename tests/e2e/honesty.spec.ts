/**
 * **T-17 / AC-15** and **T-18 / AC-16**, served (spec 004 §8, §9; `plan/09` Phase 0 AC 6;
 * TASK-053).
 *
 * AC-15 is the Phase 0 criterion this task could break: with the occasion tiles, the explainer,
 * the FAQ and the trust strip, the locale home is now nine sections of copy, and every one of
 * them is a place a review, a rating, a star, a partner name or a florist count could appear. So
 * the assertion is made where a buyer would see it — the **rendered document text** of all four
 * locale homes and the footer — and not only over the catalogue (`tests/unit/home-honesty.test.ts`
 * does that half, with the same patterns and the same reasoning about word boundaries).
 *
 * AC-16 is the other half of the same honesty: spec 007 owns structured data, canonicals and
 * hreflang, and until it lifts `noindex` there must be none of them anywhere. A `FAQPage` block
 * over the five disclosures this task ships would be the obvious, wrong thing to add, so the
 * absence is asserted rather than assumed.
 */
import { expect, test } from "@playwright/test";

import { FORBIDDEN_REVIEW_SHAPES } from "../support/listing-honesty.ts";

const LOCALES = ["/en", "/en-gb", "/de", "/pl"] as const;

/**
 * The forbidden claim shapes of AC-15, word-bounded for the reason the unit half documents:
 * "Start again from the home page" contains `star`.
 */
const FORBIDDEN: readonly {
  readonly name: string;
  readonly pattern: RegExp;
  /** Matched within one rendered line (one block) rather than across the whole document. */
  readonly withinLine?: true;
}[] = [
  ...FORBIDDEN_REVIEW_SHAPES,
  {
    name: "customer count",
    pattern: /\d[\d\s,.]*\s*(customers?|orders? delivered|deliveries)\b/iu,
  },
  {
    name: "partner name",
    pattern: /\b(kwiaciarnia|fleurs|interflora|euroflorist|fleurop)\b/iu,
  },
  // "Blumen" is the German word for flowers and `/de` is drafted German (spec 003 §14 A15): a
  // German shop name is "Blumen" or "Blumenhaus" plus a capitalised name, matched case-sensitively
  // (the unit half, `tests/unit/home-honesty.test.ts`, exercises both sides). Within one line:
  // the `de` header's menu draws "Blumen" and "Anlässe" as two entries, which the collapsed
  // document text reads as "Blumen Anlässe". A shop name is one phrase in one block.
  {
    name: "German shop name",
    pattern: /\bBlumen(?:haus)?\s+\p{Lu}\p{Ll}+/u,
    withinLine: true,
  },
];

/** The claims `text` (an `innerText`) makes, by name. */
function offencesIn(text: string): readonly string[] {
  const collapse = (value: string): string => value.replaceAll(/\s+/g, " ");
  const whole = collapse(text);
  const lines = text.split("\n").map(collapse);
  return FORBIDDEN.filter(({ pattern, withinLine }) =>
    withinLine === true
      ? lines.some((line) => pattern.test(line))
      : pattern.test(whole),
  ).map(({ name }) => name);
}

test.describe("AC-15: nothing on a served page claims what we cannot support", () => {
  for (const path of LOCALES) {
    test(`${path} carries no review, rating, star, testimonial, count or partner name`, async ({
      page,
    }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);

      // The whole document, chrome included: the footer's trust slot, the header's utility strip
      // and the nine sections of the home.
      const text = await page.locator("body").innerText();
      expect(offencesIn(text), text.slice(0, 400)).toEqual([]);
    });

    test(`${path} shows only photographs it has, and no star glyph or rating widget`, async ({
      page,
    }) => {
      await page.goto(path);

      // `plan/10` §3 has not changed and is still the rule; what changed is that we now *have*
      // photographs for some slots (spec 006 §2.4, TASK-080). So the assertion is the rule rather
      // than its Phase-0 consequence: every photo box on the page is either an image the dataset
      // approved, derived and alt-texted, or a captioned placeholder — and never both, never
      // neither, never an `<img>` outside a media box.
      const boxes = page.locator("main [data-fo-media-slot]");
      expect(await boxes.count()).toBeGreaterThan(6);
      // No `<img>` anywhere outside a reserved media box: an image the design did not reserve a
      // box for is both a layout shift and a picture nobody gated.
      expect(await page.locator("main img").count()).toBe(
        await page.locator("main [data-fo-media-slot] img").count(),
      );
      // Some of them are photographs now, and every photograph says something to a screen reader.
      const alts = await page
        .locator("main [data-fo-media-slot] img")
        .evaluateAll((nodes) =>
          nodes.map((node) => (node as HTMLImageElement).alt),
        );
      expect(alts.length).toBeGreaterThan(0);
      for (const alt of alts) expect(alt.trim()).not.toBe("");
      // And every box without one says what it is waiting for, rather than looking broken.
      const empty = await page
        .locator("main [data-fo-media-slot]:not(:has(img))")
        .evaluateAll((nodes) =>
          nodes.map((node) => (node.textContent ?? "").trim()),
        );
      for (const caption of empty) expect(caption).not.toBe("");

      // The delivery band is the one slot that stays a placeholder in every case, because we have
      // no delivery photograph and may not fake one (spec 006 §2.4, `plan/10` §3, §5).
      await expect(
        page.locator('main [data-fo-media-slot="band"] img'),
      ).toHaveCount(0);

      await expect(
        page.locator('[itemtype*="Review"], [itemprop="ratingValue"]'),
      ).toHaveCount(0);
    });
  }

  test("a German shop name is caught in one line and two menu entries are not one", () => {
    expect(offencesIn("Suchen\nBlumen\nAnlässe\nSympathy")).toEqual([]);
    expect(offencesIn("Gebunden von Blumenhaus Müller in Krakau")).toEqual([
      "German shop name",
    ]);
    expect(offencesIn("Gebunden von Blumen Kowalski")).toEqual([
      "German shop name",
    ]);
  });

  test("the footer's trust slot is empty and reserves no box", async ({
    page,
  }) => {
    await page.goto("/en");
    const footer = page.locator("footer");

    await expect(footer).toHaveCount(1);
    const text = await footer.innerText();
    expect(offencesIn(text), text).toEqual([]);
    await expect(footer.locator("img")).toHaveCount(0);
  });
});

/**
 * **Narrowed by TASK-093 (spec 007 AC-15), the way AC-10 narrowed the canonical clause.** AC-16's
 * subject is structured data *this spec* would invent — a `FAQPage` over the five disclosures, a
 * `Review`, a rating — and spec 007 §2 always owned what the locale home does publish. Since
 * TASK-093 that is exactly two nodes in one document: `Organization` (name, url, logo — nothing
 * `company.ts` does not hold) and `WebSite` without a `SearchAction`. The assertion is therefore
 * "nothing but those two", which is stricter than the old "none at all" in the direction that
 * matters: a third node, a rating or a product would fail it. The canonical is spec 007's too
 * (AC-10; TASK-234, QA-1 Q1-17): the home emits exactly one, its own URL, which is the AC-10
 * narrowing applied, not a 004 canonical. The hreflang cluster is still spec 007's and still
 * absent here (TASK-096).
 */
test.describe("AC-16: no structured data or hreflang from a 004 page; the canonical is spec 007's", () => {
  for (const path of LOCALES) {
    test(`${path} emits only spec 007's identity JSON-LD and self-canonical, no alternate`, async ({
      page,
      baseURL,
    }) => {
      await page.goto(path);

      const blocks = await page
        .locator('script[type="application/ld+json"]')
        .allTextContents();
      expect(blocks).toHaveLength(1);
      const document = JSON.parse(blocks[0] ?? "{}") as Record<string, unknown>;
      const graph = (document["@graph"] ?? []) as readonly Record<
        string,
        unknown
      >[];
      // Spec 004 AC-107 (TASK-387): after the identity pair, one `ItemList` per product section
      // of the v3 home, and nothing else.
      const types = graph.map((node) => node["@type"]);
      expect(types.slice(0, 2)).toEqual(["Organization", "WebSite"]);
      expect(types.length).toBeGreaterThanOrEqual(4);
      for (const type of types.slice(2)) expect(type).toBe("ItemList");
      expect(blocks[0]).not.toContain("SearchAction");
      expect(blocks[0]).not.toContain("FAQPage");
      expect(blocks[0]).not.toContain("Product");
      expect(blocks[0]).not.toContain("Review");

      // Spec 007 AC-10: exactly one canonical, the page's own URL (never another locale's).
      const canonical = page.locator('link[rel="canonical"]');
      await expect(canonical).toHaveCount(1);
      await expect(canonical).toHaveAttribute(
        "href",
        new URL(path, baseURL).toString(),
      );
      await expect(page.locator('link[rel="alternate"]')).toHaveCount(0);
      // The document is still `noindex,nofollow` until spec 007 says otherwise (spec 003 AC-7).
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        "content",
        /noindex/,
      );
    });
  }

  test("the FAQ's three disclosures ship no FAQPage markup", async ({
    page,
  }) => {
    await page.goto("/en");

    // v2 (TASK-177): the seven-day and the price answers are gone (founder, 2026-10-04).
    await expect(page.locator("[data-fo-faq] details")).toHaveCount(3);
    await expect(
      page.locator('[data-fo-faq] [itemtype*="FAQPage"], [data-fo-faq] script'),
    ).toHaveCount(0);
    // And none from the document either: the home's chrome FAQ is not the authored 8-12 band a
    // corridor guide carries, so nothing on this page is a `FAQPage` (spec 007 AC-15).
    const blocks = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents();
    expect(blocks.join("")).not.toContain("FAQPage");
  });
});

/**
 * Spec 022a **AC-28** and **AC-27**'s served half (TASK-373). The seed publishes no review and both
 * review flags are off, so every page renders exactly as before: no `[data-fo-reviews]` region (a
 * planted one with zero reviews is the gate's red case, `tests/support/reviews-gate.ts`), no
 * footer review link, no review page, and no `aggregateRating`, `Review` or Trustpilot figure in
 * any JSON-LD.
 */
test.describe("AC-28: with zero published reviews nothing about reviews is served", () => {
  for (const path of [...LOCALES, "/en/send-flowers-to/poland"]) {
    test(`${path} has no review region, link or markup`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBeLessThan(400);
      await expect(page.locator("[data-fo-reviews]")).toHaveCount(0);
      const blocks = (
        await page
          .locator('script[type="application/ld+json"]')
          .allTextContents()
      ).join("");
      expect(blocks).not.toMatch(
        /aggregateRating|"Review"|"review"|trustpilot/iu,
      );
    });
  }

  for (const path of [
    "/en/reviews",
    "/de/bewertungen",
    "/pl/opinie",
    "/en/legal/reviews",
  ]) {
    test(`${path} answers 404 on the seed`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
    });
  }
});
