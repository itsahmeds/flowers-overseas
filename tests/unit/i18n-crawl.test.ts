/**
 * The built-site crawl's pure half (spec 003 §14 A-orchestrator-2026-12-10c, AC-54, T-54;
 * TASK-631): `scripts/i18n-crawl.ts`. The crawl itself reads CI's build
 * (`tests/e2e/i18n-no-english-crawl.spec.ts`); these cases hold the read to planted documents, so
 * the e2e run cannot pass because the read stopped seeing text:
 *
 *  - a document's text nodes come out whole, entities decoded, scripts and styles left out, and
 *    each knows whether it sits in `<main>`;
 *  - a Polish settings panel with one cookie purpose restored to English is flagged, the
 *    committed Polish purposes are not (T-54's red case, at the unit layer);
 *  - on a legal document page only `<main>` is the lawyer's; its menus are still judged;
 *  - the document list: the legal pages of each locale, the product sample for the pinned first
 *    shop country, and the manifest filter that an empty manifest leaves empty.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  CRAWL_LOCALES,
  CRAWL_SHOP_COUNTRY,
  crawlNames,
  describeFinding,
  englishInDocument,
  legalDocumentPaths,
  manifestPaths,
  productSample,
  textNodesOf,
} from "../../scripts/i18n-crawl.ts";
import { shopCountries } from "../../src/modules/catalog/shop.ts";

const repoRoot = resolve(import.meta.dirname, "../..");

type Tree = { readonly [key: string]: string | Tree };

function messages(locale: string): Tree {
  return JSON.parse(
    readFileSync(resolve(repoRoot, "messages", `${locale}.json`), "utf8"),
  ) as Tree;
}

/** The cookie purposes of a locale, in the register's order. */
function purposes(locale: string): readonly string[] {
  const cookies = (messages(locale)["consent"] as Tree)["cookies"] as Tree;
  return Object.values(cookies).map(
    (cookie) => (cookie as Tree)["purpose"] as string,
  );
}

/** A settings panel as the island renders it: one `<p>` per cookie purpose. */
function panel(lines: readonly string[]): string {
  return `<html lang="pl"><head><title>Kwiaty</title><script>self.__next_f.push([1,"the price of your order is for you"])</script></head><body><header><a href="/pl">Strona główna</a></header><main id="main"><h1>Wyślij kwiaty</h1></main><div data-fo-consent="settings"><div data-fo-consent-panel="">${lines.map((line) => `<p>${line}</p>`).join("")}</div></div></body></html>`;
}

const NAMES = crawlNames(repoRoot);

describe("textNodesOf: what a crawler reads", () => {
  it("returns every text node in order, decoded, with scripts and styles left out", () => {
    expect(
      textNodesOf(
        '<html><head><title>A &amp; B</title><style>.x{content:"the and of for"}</style></head><body><nav>Menü</nav><main><p>Lieferung nach <!-- -->Polen</p><p>it&#x27;s   here</p></main><footer>Fuß</footer><script>var x = "the price is for you";</script></body></html>',
      ),
    ).toEqual([
      { text: "A & B", inMain: false },
      { text: "Menü", inMain: false },
      { text: "Lieferung nach", inMain: true },
      { text: "Polen", inMain: true },
      { text: "it's here", inMain: true },
      { text: "Fuß", inMain: false },
    ]);
  });

  it("reads an empty document as no node", () => {
    expect(textNodesOf("")).toEqual([]);
    expect(textNodesOf("<html><body>  </body></html>")).toEqual([]);
  });
});

describe("englishInDocument: the consent settings panel (T-54's red case)", () => {
  it("passes the committed Polish panel", () => {
    expect(purposes("pl").length).toBeGreaterThan(0);
    expect(
      englishInDocument("/pl", textNodesOf(panel(purposes("pl"))), {
        legal: false,
        names: NAMES,
      }),
    ).toEqual([]);
  });

  it("flags the one purpose restored to English, and only it", () => {
    const english = purposes("en")[0] ?? "";
    expect(english).toBe(
      "Remembers the language you chose, so we do not ask again.",
    );
    const lines = [english, ...purposes("pl").slice(1)];
    expect(
      englishInDocument("/pl", textNodesOf(panel(lines)), {
        legal: false,
        names: NAMES,
      }).map(describeFinding),
    ).toEqual([`/pl: "Remembers the language you chose" in "${english}"`]);
  });
});

describe("englishInDocument: the legal exception and the names", () => {
  const page =
    "<html><body><header><a>Hilfe</a><a>Read the terms of your order</a></header><main><h1>AGB</h1><p>These are the terms of the contract you make with us.</p></main></body></html>";

  it("does not judge the <main> of a legal document page, but judges its menus", () => {
    expect(
      englishInDocument("/de/rechtliches/agb", textNodesOf(page), {
        legal: true,
        names: NAMES,
      }).map((finding) => finding.run),
    ).toEqual(["Read the terms of your order"]);
  });

  it("judges the <main> of any other page", () => {
    expect(
      englishInDocument("/de/hilfe", textNodesOf(page), {
        legal: false,
        names: NAMES,
      }).map((finding) => finding.run),
    ).toEqual([
      "Read the terms of your order",
      "These are the terms of the contract you make with us",
    ]);
  });

  it("drops the brand and the product names before it judges", () => {
    const nodes = textNodesOf("<p>The Heart of the Garden, ein Strauß</p>");
    expect(
      englishInDocument("/de", nodes, {
        legal: false,
        names: ["The Heart of the Garden"],
      }),
    ).toEqual([]);
    expect(
      englishInDocument("/de", nodes, { legal: false, names: [] }).map(
        (finding) => finding.run,
      ),
    ).toEqual(["The Heart of the Garden"]);
    expect(NAMES).toContain("Flowers Overseas");
    expect(NAMES).toContain("Amber Hour");
  });
});

describe("the document list", () => {
  it("names each locale's legal document pages, the imprint and the terms among them", () => {
    expect(legalDocumentPaths("de")).toContain("/de/rechtliches/agb");
    expect(legalDocumentPaths("pl")).toContain(
      "/pl/informacje-prawne/regulamin",
    );
    for (const locale of CRAWL_LOCALES) {
      const paths = [...legalDocumentPaths(locale)];
      // Eight with the link building page (spec 041 A-founder-2026-12-22, TASK-678).
      expect(paths, locale).toHaveLength(8);
      expect(
        paths.every((path) => path.startsWith(`/${locale}/`)),
        locale,
      ).toBe(true);
    }
  });

  it("pins each locale's first shop country to the catalogue", async () => {
    for (const locale of CRAWL_LOCALES) {
      expect((await shopCountries(locale))[0], locale).toBe(
        CRAWL_SHOP_COUNTRY[locale],
      );
    }
  });

  it("samples one product page per SKU for that country in each locale", () => {
    const skus = (
      JSON.parse(
        readFileSync(
          resolve(repoRoot, "seed/data/copy/en/products.json"),
          "utf8",
        ),
      ) as { rows: unknown[] }
    ).rows.length;
    const sample = productSample(repoRoot);
    expect(skus).toBeGreaterThan(0);
    expect(sample).toHaveLength(2 * skus);
    expect(new Set(sample).size).toBe(sample.length);
    expect(sample.filter((path) => path.startsWith("/de/"))).toHaveLength(skus);
  });

  it("keeps only the crawl locales' routes from the manifest, and an empty manifest gives none", () => {
    expect(
      manifestPaths({
        routes: {
          "/en": {},
          "/de": {},
          "/de/hilfe": {},
          "/pl/pomoc": {},
          "/en-gb/help": {},
          "/delivery": {},
        },
      }),
    ).toEqual(["/de", "/de/hilfe", "/pl/pomoc"]);
    expect(manifestPaths({})).toEqual([]);
  });
});
