/**
 * T-26, the configuration half (spec 007 AC-25; TASK-095): `categories:seo` ≥ 0.95 is asserted on
 * the indexable corridor set and on nothing else.
 *
 * LHCI applies an `assertMatrix` entry to every URL its `matchingUrlPattern` matches, so the
 * pattern **is** the set. It is pinned here against the registries rather than against a list of
 * URLs: the destinations hub and every corridor page of a locale `isLocaleIndexable()` admits must
 * match, and no URL of a locale it refuses, and no other page type in the measured list, may.
 * `tests/fixtures/seo/lighthouse-urls.json` must carry, per indexable locale, the hub and at least
 * one corridor page that exists, so the assertion has a subject on every run.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { launchLocales } from "../../src/config/locales";

import { listCorridorPages } from "@/modules/geo";
import { isLocaleIndexable, localePath } from "@/modules/i18n";

interface MatrixEntry {
  readonly matchingUrlPattern?: string;
  readonly assertions: Record<string, unknown>;
}

const rc = JSON.parse(
  readFileSync(resolve(__dirname, "../../lighthouserc.json"), "utf8"),
) as {
  ci: {
    collect: { settings: { skipAudits?: readonly string[] } };
    assert: { assertMatrix: readonly MatrixEntry[] };
  };
};
const urls = JSON.parse(
  readFileSync(
    resolve(__dirname, "../fixtures/seo/lighthouse-urls.json"),
    "utf8",
  ),
) as readonly string[];

const ORIGIN = "http://127.0.0.1:3001";

const seoEntries = rc.ci.assert.assertMatrix.filter(
  (entry) => entry.assertions["categories:seo"] !== undefined,
);

/** Whether LHCI would assert `categories:seo` on `path`, as it reads the matrix. */
function seoAssertedOn(path: string): boolean {
  return seoEntries.some(
    (entry) =>
      entry.matchingUrlPattern !== undefined &&
      new RegExp(entry.matchingUrlPattern).test(`${ORIGIN}${path}`),
  );
}

const corridors = listCorridorPages();

/** The hub and every corridor page of `locale`. */
function corridorSetOf(locale: string): readonly string[] {
  return [
    localePath(locale, "destinations"),
    ...corridors
      .filter((page) => page.locale === locale)
      .map((page) => localePath(locale, "destinations", page.slug)),
  ];
}

describe("AC-25: categories:seo is asserted on the indexable corridor set only", () => {
  it("is one entry, an error at 0.95, never on every URL", () => {
    expect(seoEntries).toHaveLength(1);
    expect(seoEntries[0]?.matchingUrlPattern).toBeDefined();
    expect(seoEntries[0]?.assertions["categories:seo"]).toEqual([
      "error",
      { minScore: 0.95 },
    ]);
  });

  it("there is an indexable locale with corridor pages, so the set is not empty", () => {
    const indexable = launchLocales.filter(isLocaleIndexable);
    expect(indexable.length).toBeGreaterThan(0);
    expect(indexable.flatMap(corridorSetOf).length).toBeGreaterThan(
      indexable.length,
    );
  });

  for (const locale of launchLocales) {
    it(`${locale}: the hub and every corridor page are ${isLocaleIndexable(locale) ? "asserted" : "not asserted"}`, () => {
      for (const path of corridorSetOf(locale)) {
        expect(seoAssertedOn(path), path).toBe(isLocaleIndexable(locale));
      }
    });
  }

  it("no other page in the measured list is asserted", () => {
    const corridorPaths = new Set(
      launchLocales.filter(isLocaleIndexable).flatMap(corridorSetOf),
    );
    for (const path of urls) {
      expect(seoAssertedOn(path), path).toBe(corridorPaths.has(path));
    }
  });

  it("the measured list carries each indexable locale's hub and one of its corridor pages", () => {
    for (const locale of launchLocales.filter(isLocaleIndexable)) {
      const [hub, ...pages] = corridorSetOf(locale);
      expect(urls, locale).toContain(hub);
      expect(
        pages.some((path) => urls.includes(path)),
        locale,
      ).toBe(true);
    }
  });

  it("skips exactly the two audits whose answer is the CI build's, not the page's", () => {
    expect(rc.ci.collect.settings.skipAudits).toEqual([
      "is-crawlable",
      "canonical",
    ]);
  });
});
