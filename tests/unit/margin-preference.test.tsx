/**
 * Spec 045's margin preference, the page and copy half (§2.5, §2.6, §8; AC-19, AC-21, AC-22; T-19,
 * T-21, T-22; TASK-406):
 *
 *  - AC-21 (results page): with the preference on, exactly one closed `[data-fo-ranking-disclosure]`
 *    `<details>` holding `search.ranking.disclosureWithMargin` word for word, once, and not the
 *    plain sentence; off, the plain sentence and no `WithMargin` value anywhere;
 *  - the four disclosure texts: no em or en dash, no "popular", "bestseller" or "recommended", and
 *    the `de` and `pl` drafts are machine drafts awaiting review (never `reviewed`);
 *  - AC-19: `SearchResultViewSchema`, `SuggestItemSchema` and `ProductCardViewSchema` refuse an
 *    extra `marginBand`, `margin` or `payoutMinor`;
 *  - AC-22: no florist-facing value in `en`, `de` or `pl` (`floristInbox`, `florist`,
 *    `floristAuth`, `forFlorists`) offers ranking or placement, and no florist portal source names
 *    a band.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { LocaleCode } from "../../src/config/locales.ts";
import { rankSignalsRequest } from "../../src/jobs/rank-signals-enqueue.ts";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import { loadMessages } from "../../src/modules/i18n/index.ts";
import {
  type SearchPageView,
  SearchResultViewSchema,
  SearchResultsPage,
  SuggestItemSchema,
  searchPage,
} from "../../src/modules/search/index.ts";
import { ProductCardViewSchema } from "../../src/modules/ui/index.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const messages = (locale: LocaleCode) =>
  loadMessages(locale, MESSAGE_NAMESPACES) as Record<string, unknown>;

function message(locale: LocaleCode, key: string): string {
  let node: unknown = messages(locale);
  for (const part of key.split(".")) {
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node !== "string") throw new Error(`no message ${key}`);
  return node;
}

const escaped = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

async function page(): Promise<SearchPageView> {
  const outcome = await searchPage(
    "en",
    { q: "roses", to: "pl" },
    { log: { info: () => undefined }, slow: { record: () => undefined } },
  );
  if (outcome.kind !== "page") throw new Error("expected a page");
  return outcome.view;
}

function html(view: SearchPageView, marginPreference: boolean): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={view.locale}
      messages={messages(view.locale)}
      timeZone="UTC"
    >
      <SearchResultsPage marginPreference={marginPreference} view={view} />
    </NextIntlClientProvider>,
  );
}

describe("AC-21: the results page's How we sort follows ranking.margin_preference", () => {
  it("on: one closed details holding the margin sentence exactly once, never the plain one", async () => {
    const markup = html(await page(), true);
    expect(markup.match(/data-fo-ranking-disclosure/gu)).toHaveLength(1);
    expect(markup).not.toMatch(/<details[^>]*\sopen(=|\s|>)/u);
    const withMargin = escaped(
      message("en", "search.ranking.disclosureWithMargin"),
    );
    expect(markup.split(withMargin)).toHaveLength(2);
    expect(markup).not.toContain(
      escaped(message("en", "search.ranking.disclosure")),
    );
  });

  it("off: the plain sentence, and no WithMargin value anywhere", async () => {
    const markup = html(await page(), false);
    expect(
      markup.split(escaped(message("en", "search.ranking.disclosure"))),
    ).toHaveLength(2);
    for (const key of [
      "search.ranking.disclosureWithMargin",
      "shop.toolbar.disclosureWithMargin",
    ]) {
      expect(markup).not.toContain(escaped(message("en", key)));
    }
    expect(markup).not.toContain("earn us more");
  });
});

describe("the disclosure copy (§2.6, Appendix A)", () => {
  const KEYS = [
    "search.ranking.disclosureWithMargin",
    "shop.toolbar.disclosureWithMargin",
  ];

  it("en reads exactly as spec 045 §2.6 words it", () => {
    expect(message("en", "search.ranking.disclosureWithMargin")).toBe(
      "Bouquets that match your words most closely come first. Among equally close matches, we put first the bouquets that earn us more, then those we can send to the destination you chose, then those with a photograph, then our own order. Nobody pays us to place a bouquet higher, and the order does not depend on who you are or where you are.",
    );
    expect(message("en", "shop.toolbar.disclosureWithMargin")).toBe(
      "Our order is the order we chose ourselves: we put first the bouquets that earn us more, then those with a photograph, then our own picks. It is not a ranking by sales or popularity, nobody pays us to place a bouquet higher, and it does not change with who you are.",
    );
  });

  it("has no em or en dash and no banned word in any launch language", () => {
    for (const locale of ["en", "en-gb", "de", "pl"] as const) {
      for (const key of KEYS) {
        const text = message(locale, key);
        expect(text, `${locale} ${key}`).not.toMatch(/[–—]/u);
        expect(text.toLowerCase(), `${locale} ${key}`).not.toMatch(
          /popular\b|bestseller|recommended/u,
        );
      }
    }
  });

  it("de and pl are machine drafts awaiting review, en is the source, none is reviewed", () => {
    for (const [locale, source] of [
      ["en", "human"],
      ["de", "machine"],
      ["pl", "machine"],
    ] as const) {
      const meta = JSON.parse(
        readFileSync(join(ROOT, `messages/${locale}.meta.json`), "utf8"),
      ) as Record<string, Record<string, unknown>>;
      for (const key of KEYS) {
        expect(meta[key], `${locale} ${key}`).toEqual({
          source,
          sourceHash: expect.stringMatching(/^[0-9a-f]{64}$/u) as unknown,
          // TASK-405 kept the listing toolbar's line `retained` in `en` until its page reads it.
          ...(locale === "en" && key === "shop.toolbar.disclosureWithMargin"
            ? { retained: true }
            : {}),
        });
      }
    }
  });
});

describe("AC-19: no browser schema has a field for a band, a margin or a payout", () => {
  it.each(["marginBand", "margin", "payoutMinor"])(
    "refuses an extra %s",
    async (field) => {
      const view = await page();
      const card = view.result.cards[0];
      expect(card).toBeDefined();
      expect(ProductCardViewSchema.safeParse(card).success).toBe(true);
      expect(
        ProductCardViewSchema.safeParse({ ...card, [field]: 4 }).success,
      ).toBe(false);
      const suggest = {
        kind: "product",
        label: "Roses",
        href: "/en/poland/flowers",
      };
      expect(SuggestItemSchema.safeParse(suggest).success).toBe(true);
      expect(
        SuggestItemSchema.safeParse({ ...suggest, [field]: 4 }).success,
      ).toBe(false);
      expect(
        SearchResultViewSchema.safeParse({ ...view.result, [field]: 4 })
          .success,
      ).toBe(false);
    },
  );
});

describe("AC-22: florists are never offered placement", () => {
  const WORDS =
    /\brank\b|\branking\b|placement|placed higher|top of the list|visibility|\bpozycja\b|pozycjonowanie|platzierung/iu;

  function strings(node: unknown, path: string): [string, string][] {
    if (typeof node === "string") return [[path, node]];
    if (node === null || typeof node !== "object") return [];
    return Object.entries(node).flatMap(([key, value]) =>
      strings(value, `${path}.${key}`),
    );
  }

  it("no florist-facing value in en, de or pl names ranking or placement", () => {
    for (const locale of ["en", "de", "pl"] as const) {
      const all = JSON.parse(
        readFileSync(join(ROOT, `messages/${locale}.json`), "utf8"),
      ) as Record<string, unknown>;
      const florist = [
        "floristInbox",
        "florist",
        "floristAuth",
        "forFlorists",
      ].flatMap((namespace) => strings(all[namespace], namespace));
      expect(florist.length, locale).toBeGreaterThan(10);
      expect(
        florist
          .filter(([, text]) => WORDS.test(text))
          .map(([path]) => `${locale} ${path}`),
      ).toEqual([]);
    }
  });

  it("no florist portal source names a margin band", () => {
    function walk(dir: string): string[] {
      return readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
      });
    }
    const portal = [
      ...walk(join(ROOT, "src/modules/partners")),
      ...walk(join(ROOT, "src/app/[locale]")).filter((file) =>
        /florist/u.test(file),
      ),
    ].filter((file) => /\.(ts|tsx)$/u.test(file));
    expect(portal.length).toBeGreaterThan(5);
    expect(
      portal.filter((file) =>
        /marginBand|margin_band|rankBand|rank_signal/u.test(
          readFileSync(file, "utf8"),
        ),
      ),
    ).toEqual([]);
  });
});

describe("requestRankSignals: one keyed run 60 s later (§5.2)", () => {
  it("keys a price change by its country and a florist change as every country", () => {
    const now = new Date("2026-12-02T10:00:00Z");
    expect(rankSignalsRequest("PL", now)).toEqual({
      payload: { countryIso: "PL" },
      options: {
        requestId: "system:search.rank_signals",
        singletonKey: "PL",
        startAfter: new Date("2026-12-02T10:01:00Z"),
      },
    });
    expect(rankSignalsRequest(undefined, now).payload).toEqual({});
    expect(rankSignalsRequest(undefined, now).options.singletonKey).toBe("all");
  });
});
