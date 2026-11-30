/**
 * **T-17 / AC-15's grep half** — "no review, rating, star, testimonial, review count, Trustpilot
 * mark, partner name, partner photo, delivery-photo claim or florist count anywhere rendered …
 * and a repo grep over `messages/en.json` for the forbidden claim shapes" (spec 004 §8, §9 AC-15;
 * `plan/07` §7; `plan/09` Phase 0 AC 6; TASK-053).
 *
 * This is the Phase 0 acceptance criterion that a single well-meaning line of copy breaks, which
 * is why it is a test and not a review note. The DOM half — the same claim shapes asserted over
 * all four locale homes and the footer, served — is `tests/e2e/honesty.spec.ts`; this half reads
 * the catalogue, because a forbidden sentence that no component renders **today** is still a
 * sentence a component will render the week somebody needs a subtitle.
 *
 * ## The one exception, and why it is not a hole
 *
 * `common.floristCount` is a plural message with no call site. It keeps `retained: true` in
 * `messages/en.meta.json` **precisely because nothing renders it** (the spec §2 "Messages" note
 * and the TASK-040 carry-forward): the key is the shape a count would take when there are
 * florists to count, kept so that the day it is used it is already translated and already
 * plural-correct in Polish. The test asserts both halves of that — the key exists, and no file
 * under `src/` reads it — so the exception cannot quietly become a rendered count.
 *
 * ## Why the patterns are word-bounded
 *
 * "Start again from the home page" contains `star`. A substring grep for the forbidden shapes
 * fires on innocent copy, a reviewer adds an ignore list, and the gate stops meaning anything.
 * Every pattern below is anchored on word boundaries and each one is exercised against a sentence
 * that must fire and one that must not.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { launchLocales } from "../../src/config/locales.ts";
import { branchDeletions } from "./support/regex-branches.ts";

const repoRoot = resolve(import.meta.dirname, "../..");

/**
 * The forbidden claim shapes of AC-15, as `plan/09` Phase 0 AC 6 lists them. Each is a *claim we
 * cannot support in Phase 0*: there are no reviews, no ratings, no Trustpilot profile, no named
 * partner, no delivery photograph to show and no florists to count.
 */
const FORBIDDEN: readonly {
  readonly name: string;
  readonly pattern: RegExp;
}[] = [
  { name: "review", pattern: /\breviews?\b/iu },
  { name: "rating", pattern: /\bratings?\b|\brated\b/iu },
  { name: "star", pattern: /\bstars?\b|★|⭐/iu },
  { name: "testimonial", pattern: /\btestimonials?\b/iu },
  { name: "review count", pattern: /\d[\d\s,.]*\s*(reviews?|ratings?)\b/iu },
  {
    name: "out-of-five score",
    pattern: /\b\d(?:[.,]\d)?\s*(?:\/|out of)\s*5\b/iu,
  },
  { name: "Trustpilot mark", pattern: /trustpilot|feefo|reviews\.io/iu },
  { name: "florist count", pattern: /\d[\d\s,.]*\s*florists?\b/iu },
  {
    name: "customer count",
    pattern: /\d[\d\s,.]*\s*(customers?|orders? delivered|deliveries)\b/iu,
  },
  {
    name: "partner name",
    pattern: /\b(kwiaciarnia|fleurs|interflora|euroflorist|fleurop)\b/iu,
  },
  // "Blumen" is the German word for flowers, and `de` is drafted German (spec 003 §14 A15), so a
  // German shop name is "Blumen" or "Blumenhaus" followed by a capitalised name ("Blumen
  // Schmidt"). Case-sensitive on purpose: "Blumen der Saison" and "Blumen senden" are copy.
  {
    name: "German shop name",
    pattern: /\bBlumen(?:haus)?\s+\p{Lu}\p{Ll}+/u,
  },
  // A photograph shown, as opposed to the promise that one is taken and sent: "see the photo
  // below", "photo gallery", "photos of our deliveries".
  {
    name: "delivery-photo gallery claim",
    pattern: /\b(photo|picture)\s+(gallery|below|of (our|recent)\s+deliver)/iu,
  },
];

/** The one retained-but-unrendered key, and the only exception this gate allows. */
const RETAINED_UNRENDERED = "common.floristCount";

/**
 * **The second exception, and the reason it is not a hole** (TASK-054).
 *
 * The verified-reviews section exists — the founder's design has it, spec 016 will fill it, and
 * the day the first completed order produces a review it must render correctly rather than be
 * designed then. Its copy therefore has to live in the catalogue, and its copy is *about*
 * reviews, so a grep for `\breviews?\b` fires on it.
 *
 * What keeps AC-15 true is not this list; it is that **no data can make the section render**:
 * `staticReviewsProvider` is a constant empty list (not a config file, not a flag), and
 * `ReviewsSection` returns `null` for an empty list. So the exception below is paid for by three
 * assertions in the `describe` at the foot of this file — every listed key is a
 * `home.reviews.*` key, the shipped provider is empty, and the section rendered with the shipped
 * provider produces no markup — plus the served-document assertion over all four locale homes in
 * `tests/e2e/honesty.spec.ts`, which is the one a buyer would notice.
 *
 * Nothing may be added here without the same three proofs.
 */
const GATED_UNRENDERED: readonly string[] = [
  "home.reviews.eyebrow",
  "home.reviews.body",
  "home.reviews.trustpilotRegion",
  "home.reviews.trustpilotPending",
];

/**
 * **The third exception: one exact sentence, never a key** (TASK-183). Spec 041 Appendix A.1's
 * approved draft line for a legal document not in force says that "A lawyer will review them
 * before our first order": the verb, done by a lawyer to our own terms, and no claim that anyone
 * has reviewed us. The exemption is the key **and its exact text**, so any other wording under the
 * key, or this wording under any other key, is scanned as before.
 */
const LEGAL_REVIEW_VERB: Readonly<Record<string, string>> = {
  "infoPages.legal.notInForce":
    "Draft, not in force. We are not taking orders yet, so these terms do not apply to anyone. A lawyer will review them before our first order, and the reviewed version will be published here with its date.",
};

/**
 * **The fourth exception: spec 022a's own review words** (TASK-370 to TASK-373). Once reviews are
 * real (a buyer's, from a delivered order), the review email, the review form, the reviews page,
 * the PDP and corridor blocks and the review policy must say "review". Their keys live under these
 * prefixes only, and what keeps AC-15 true is that **only data can make them render**: B9 needs
 * `reviews.invite` on and a delivered `live` order; the form needs a token minted for one; the
 * reviews page answers 404 with zero published reviews, a block needs three, the policy and the
 * footer links exist only while the flag is on or a review is published. The DOM half is spec 022a
 * AC-28's gate (`[data-fo-reviews]`, `tests/unit/reviews-display-gate.test.tsx`): a review word
 * outside that region, or the region with zero published reviews, fails.
 */
const REVIEWS_022A_PREFIXES: readonly string[] = [
  "emails.reviewInvite.",
  "reviews.",
  "footer.reviewLinks.",
];

function flat(
  tree: unknown,
  prefix = "",
  into: Record<string, string> = {},
): Record<string, string> {
  if (typeof tree !== "object" || tree === null) return into;
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "string") into[path] = value;
    else flat(value, path, into);
  }
  return into;
}

function catalogue(locale: string): Record<string, string> {
  return flat(
    JSON.parse(
      readFileSync(resolve(repoRoot, `messages/${locale}.json`), "utf8"),
    ),
  );
}

describe("AC-15: the message catalogues carry no claim we cannot support", () => {
  for (const locale of launchLocales) {
    it(`${locale}.json contains none of the forbidden claim shapes`, () => {
      const offences: string[] = [];
      for (const [key, value] of Object.entries(catalogue(locale))) {
        if (key === RETAINED_UNRENDERED) continue;
        if (GATED_UNRENDERED.includes(key)) continue;
        if (LEGAL_REVIEW_VERB[key] === value) continue;
        if (REVIEWS_022A_PREFIXES.some((prefix) => key.startsWith(prefix))) {
          continue;
        }
        for (const { name, pattern } of FORBIDDEN) {
          if (pattern.test(value)) offences.push(`${key}: ${name} — ${value}`);
        }
      }
      expect(offences).toEqual([]);
    });
  }

  it("fires on each shape the criterion names", () => {
    for (const claim of [
      "Rated 4.8 out of 5 by our customers",
      "Read the reviews from buyers in Warsaw",
      "★★★★★ — the bouquet was perfect",
      "See our Trustpilot score",
      "A testimonial from a buyer in Berlin",
      "1,240 customers have sent flowers with us",
      "We work with 47 florists across Europe",
      "Made by Kwiaciarnia Rosa in Warszawa",
      "See the photo gallery of our deliveries",
    ]) {
      expect(
        FORBIDDEN.some(({ pattern }) => pattern.test(claim)),
        claim,
      ).toBe(true);
    }
  });

  /**
   * The case above asks only that *some* pattern fires on each claim, so a pattern — or one
   * branch of one — that another pattern shadows can be deleted with every case green: "Rated
   * 4.8 out of 5" is caught by `rating` whether or not `out-of-five score` exists, and no claim
   * above exercises `review count`, `feefo` or `fleurop` at all (TASK-143). So every pattern is
   * mutated — each `|` branch at every depth deleted in turn — and some sample of **that** pattern
   * must be caught by it and missed by the mutant.
   *
   * The generator covers `|` branches only; class members and `?` atoms are covered by the
   * samples, which is why each plural has its singular (`One star`, `Leave a review`, `1 review`,
   * `1 florist`…) and `4 out of 5` sits beside `4.8 out of 5` (`/break 99` round 1). Fifteen such
   * mutants have no sample because no count a page could print tells them apart: every
   * `[.,]` / `(?:[.,]\d)?` deletion in the out-of-five score (the match starts at the decimal
   * digit), and each member of `[\d\s,.]` in the three counts (the match starts at the last digit,
   * and a separator is followed by a digit, not by the noun).
   */
  it("needs every branch of every pattern: each single-branch deletion is caught by a sample", () => {
    const SAMPLES: ReadonlyMap<string, readonly string[]> = new Map([
      ["review", ["Read the reviews", "Leave a review"]],
      ["rating", ["Our rating", "Our ratings", "Rated highly"]],
      ["star", ["Five stars", "One star", "★★★★★", "⭐"]],
      ["testimonial", ["A testimonial from Berlin", "Testimonials"]],
      ["review count", ["112 reviews", "1 review", "112 ratings", "1 rating"]],
      ["out-of-five score", ["4.8 out of 5", "4.8/5", "4 out of 5"]],
      ["Trustpilot mark", ["Trustpilot", "Feefo", "reviews.io"]],
      ["florist count", ["47 florists", "1 florist"]],
      [
        "customer count",
        [
          "1,240 customers",
          "1 customer",
          "900 orders delivered",
          "1 order delivered",
          "900 deliveries",
        ],
      ],
      [
        "partner name",
        [
          "Kwiaciarnia Rosa",
          "Fleurs de Paris",
          "Interflora",
          "Euroflorist",
          "Fleurop",
        ],
      ],
      ["German shop name", ["Blumen Schmidt", "Blumenhaus Meyer"]],
      [
        "delivery-photo gallery claim",
        [
          "photo gallery",
          "picture below",
          "photo of our deliveries",
          "photo of recent deliveries",
        ],
      ],
    ]);
    expect([...SAMPLES.keys()]).toStrictEqual(
      FORBIDDEN.map(({ name }) => name),
    );
    const survivors: string[] = [];
    const mutants: Record<string, number> = {};
    for (const { name, pattern } of FORBIDDEN) {
      const samples = SAMPLES.get(name) ?? [];
      expect(samples.length, name).toBeGreaterThan(0);
      for (const sample of samples)
        expect(pattern.test(sample), sample).toBe(true);
      mutants[name] = 0;
      for (const { branch, mutant } of branchDeletions(pattern)) {
        mutants[name] += 1;
        if (!samples.some((sample) => !mutant.test(sample))) {
          survivors.push(`${name}: ${branch}`);
        }
      }
    }
    // Stated per pattern (`/review 99` round 1), so a generator that found no alternation cannot
    // pass as zero-vs-zero, and one claim losing a branch cannot hide behind another gaining one.
    // They sum to 27; a single-branch pattern yields none.
    expect(mutants).toStrictEqual({
      review: 0,
      rating: 2,
      star: 3,
      testimonial: 0,
      "review count": 2,
      "out-of-five score": 2,
      "Trustpilot mark": 3,
      "florist count": 0,
      "customer count": 3,
      "partner name": 5,
      "German shop name": 0,
      "delivery-photo gallery claim": 7,
    });
    expect(survivors).toStrictEqual([]);
  });

  it("leaves the shipped copy's innocent prose alone", () => {
    for (const allowed of [
      // `star` inside a word, which is what a substring grep gets wrong.
      "That page does not exist. Start again from the home page.",
      // The promise that a photograph is taken — true, and not a photograph shown.
      "We photograph it at the door",
      // Spec 004 §14 A-founder-2026-10-24a item 11 (TASK-394): AC-15 exempts exactly these three
      // keys' texts (`home.proof.photo.title`, `.body`, `trust.photo.short`) while
      // `deliveryPhotoRequired()` holds, and keeps every other shape.
      "We email you the picture of what was handed over",
      "Photo at the door",
      "A picture arrives when the flowers do, so you know it happened.",
      "Our florist in the recipient's town makes it and hands it over in person.",
      "7-day freshness guarantee",
      // German copy: the common noun, never a shop name.
      "Blumen der Saison, Blumen senden, Blumen für jemanden, der weit weg ist.",
    ]) {
      expect(
        FORBIDDEN.filter(({ pattern }) => pattern.test(allowed)).map(
          (entry) => entry.name,
        ),
        allowed,
      ).toEqual([]);
    }
  });
});

describe("AC-16: this spec's message additions change no indexability answer", () => {
  it("keeps `en`/`en-gb` indexable and `de`/`pl` out of the index", async () => {
    const { UNREVIEWED_SHARE_THRESHOLD } =
      await import("../../src/modules/i18n/review.ts");
    const { isLocaleIndexable, unreviewedShare } =
      await import("../../src/modules/i18n");

    // TASK-084 reset the seven keys it reworded to `reviewed: false` until the founder skims
    // them (spec 004 §14 A5), so the English share is no longer exactly 0. What the AC measures
    // is the *answer*, and the answer is unchanged: a copy pass may queue work for the founder,
    // it may not quietly take the source locale out of the index.
    for (const locale of ["en", "en-gb"] as const) {
      expect(isLocaleIndexable(locale), locale).toBe(true);
      // A short founder review queue — one key from `/review 58`, seven more reworded by
      // TASK-084's copy pass — sits within the 5% rule (spec 003 §2: `<=`), so English is
      // indexable exactly as it was before either task. `i18n-messages-schema.test.ts` pins the
      // queue key-exact; `i18n-review.test.ts` pins the boundary.
      expect(unreviewedShare(locale), locale).toBeLessThanOrEqual(
        UNREVIEWED_SHARE_THRESHOLD,
      );
    }
    // The recomputed share is the only thing this task moves, and it moves it the honest way:
    // 57 new English keys, echoed into `de`/`pl` as machine drafts, so both stay non-indexable.
    for (const locale of ["de", "pl"] as const) {
      expect(isLocaleIndexable(locale), locale).toBe(false);
      expect(unreviewedShare(locale), locale).toBeGreaterThan(0.05);
    }
  });

  it("emits no hreflang page for a locale whose copy is a draft", async () => {
    const { alternatesFor } = await import("../../src/modules/i18n");
    const pages = alternatesFor(
      { pageType: "home" },
      { baseUrl: "https://flowersoverseas.com" },
    );

    // `tests/unit/i18n-alternates.test.ts` owns the generator's properties; what is asserted
    // here is that TASK-053's 57 keys did not move the answer — two indexable pages, and the
    // German and Polish homes still absent.
    expect(pages.map((page) => page.url)).toEqual([
      "https://flowersoverseas.com/en",
      "https://flowersoverseas.com/en-gb",
    ]);
  });
});

describe("`common.floristCount` keeps `retained: true` because nothing renders it", () => {
  it("is present in the catalogue and flagged retained", () => {
    const meta = JSON.parse(
      readFileSync(resolve(repoRoot, "messages/en.meta.json"), "utf8"),
    ) as Record<string, { retained?: boolean }>;

    expect(catalogue("en")[RETAINED_UNRENDERED]).toBeDefined();
    expect(meta[RETAINED_UNRENDERED]?.retained).toBe(true);
  });

  it("is read by no file under `src/`", async () => {
    const { readdir, readFile } = await import("node:fs/promises");
    const files: string[] = [];
    const walk = async (dir: string): Promise<void> => {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) await walk(path);
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(path);
      }
    };
    await walk(resolve(repoRoot, "src"));

    const readers: string[] = [];
    for (const file of files) {
      const source = await readFile(file, "utf8");
      // Either spelling a call site could use: the flattened key, or `t("floristCount")` in a
      // file bound to the `common` namespace.
      if (
        source.includes("common.floristCount") ||
        (source.includes('useTranslations("common")') &&
          source.includes('"floristCount"'))
      ) {
        readers.push(file);
      }
    }
    expect(readers).toEqual([]);
  });
});

/**
 * The price of the `GATED_UNRENDERED` exception above (TASK-054): the copy of a section that
 * cannot render is allowed in the catalogue **only** while nothing can make it render.
 */
describe("the verified-reviews copy is unreachable, which is why the grep excuses it", () => {
  it("excuses only `home.reviews.*` keys, and every one of them exists", () => {
    const en = catalogue("en");
    for (const key of GATED_UNRENDERED) {
      expect(key.startsWith("home.reviews."), key).toBe(true);
      expect(en[key], key).toBeDefined();
    }
  });

  it("excuses no key that the forbidden patterns would not have caught anyway", () => {
    const en = catalogue("en");
    for (const key of GATED_UNRENDERED) {
      const value = en[key] ?? "";
      expect(
        FORBIDDEN.some(({ pattern }) => pattern.test(value)),
        `${key} is on the exception list but is not a forbidden shape: remove it`,
      ).toBe(true);
    }
  });

  it("ships a reviews provider that answers with nothing, and no data that could change it", async () => {
    const { staticReviewsProvider } =
      await import("../../src/modules/ui/home/reviews-provider.ts");
    expect(staticReviewsProvider.list()).toEqual([]);

    // No review **data** lives in `src/config`: a review can only arrive from a buyer, which is
    // what the founder's 2026-09-08 "real-only, never seeded" ruling requires. The one
    // `src/config/reviews.*` is spec 022a's constants file (TASK-368), and every export of it is a
    // number (a delay, a cap, a threshold, an hour), never a review.
    const { readdir } = await import("node:fs/promises");
    const config = await readdir(resolve(repoRoot, "src/config"));
    expect(config.filter((entry) => entry.startsWith("reviews"))).toEqual([
      "reviews.ts",
    ]);
    const constants = await import("../../src/config/reviews.ts");
    for (const [name, value] of Object.entries(constants)) {
      expect(typeof value, name).toBe("number");
    }
  });
});
