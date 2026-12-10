/**
 * The built-site crawl for English on `/de` and `/pl` (spec 003 §14 A-orchestrator-2026-12-10c,
 * AC-54, T-54; TASK-631). The pure half: which documents the crawl reads, how a document's text
 * nodes come out of its HTML, and which of them count as English. The read itself is
 * `tests/e2e/i18n-no-english-crawl.spec.ts`, against CI's built site; `tests/unit/i18n-crawl.test.ts`
 * holds this half to planted cases.
 *
 *  - **The documents**: every route `.next/prerender-manifest.json` lists under `/de` and `/pl`,
 *    one product page per SKU for each locale's first shop country (`CRAWL_SHOP_COUNTRY`, pinned
 *    to `shopCountries()` by the unit test, because the browser suite cannot import the
 *    catalogue), and `/de` and `/pl` with no cookies and the consent settings panel opened (the
 *    e2e file reads those two in a browser).
 *  - **The text nodes**: every run of text between two tags, comments or scripts, entities
 *    decoded, in the whole document (`<title>` and hidden elements included: a closed menu is read
 *    by a screen reader and a crawler too). `<script>` and `<style>` bodies are code, not text.
 *  - **English**: a text node that trips `englishRun()` (`scripts/i18n-english.ts`, AC-53 (d)),
 *    with the brand and every product name dropped first (names are never translated, AC-35).
 *    The one exception is the `<main>` of a legal document page (`content/legal/**`, which stays
 *    with the lawyer): its header, footer and menus are still read.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { COUNTRIES } from "../src/config/countries.ts";
import { INFO_PAGES, infoPageSegments } from "../src/config/info-pages.ts";
import { localePath } from "../src/modules/i18n/routing.ts";
import { BRAND } from "./i18n-check-drafts.ts";
import { englishRun } from "./i18n-english.ts";

/** The locales the crawl reads: the two in a language other than `en`'s. */
export const CRAWL_LOCALES = ["de", "pl"] as const;
export type CrawlLocale = (typeof CRAWL_LOCALES)[number];

/**
 * Each locale's first shop country (`shopCountries(locale)[0]`), the destination of the product
 * sample. `tests/unit/i18n-crawl.test.ts` pins it to the catalogue, so a data edit turns that case
 * red and points here.
 */
export const CRAWL_SHOP_COUNTRY: Readonly<Record<CrawlLocale, string>> = {
  de: "DE",
  pl: "FR",
};

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  middot: "·",
};

/** HTML character references, so `&#x27;` reads as the apostrophe it renders as. */
export function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/giu,
    (whole, body: string) => {
      if (body.startsWith("#x") || body.startsWith("#X")) {
        return String.fromCodePoint(Number.parseInt(body.slice(2), 16));
      }
      if (body.startsWith("#")) {
        return String.fromCodePoint(Number.parseInt(body.slice(1), 10));
      }
      return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
    },
  );
}

export interface TextNode {
  readonly text: string;
  /** Inside the document's `<main>`. */
  readonly inMain: boolean;
}

/** A tag, a comment, or a whole `<script>` or `<style>` element: the boundaries of a text node. */
const BOUNDARY =
  /<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9:-]*)\b[^>]*>/gu;

/** The non-blank text nodes of an HTML document, in document order. */
export function textNodesOf(html: string): readonly TextNode[] {
  const nodes: TextNode[] = [];
  let depth = 0;
  let last = 0;
  const push = (raw: string): void => {
    const text = decodeEntities(raw).replaceAll(/\s+/gu, " ").trim();
    if (text !== "") nodes.push({ text, inMain: depth > 0 });
  };
  for (const match of html.matchAll(BOUNDARY)) {
    push(html.slice(last, match.index));
    last = match.index + match[0].length;
    if (match[1]?.toLowerCase() === "main") {
      depth += match[0].startsWith("</") ? -1 : 1;
      depth = Math.max(depth, 0);
    }
  }
  push(html.slice(last));
  return nodes;
}

/** The legal document pages of a locale (`family: "legal"`), as `localePath()` builds them. */
export function legalDocumentPaths(locale: string): ReadonlySet<string> {
  return new Set(
    INFO_PAGES.filter((entry) => entry.family === "legal").map((entry) => {
      const { segmentKey, leaves } = infoPageSegments(entry.id, locale);
      return localePath(locale, segmentKey, ...leaves);
    }),
  );
}

interface SeedProductRow {
  readonly key: string;
  readonly name: string;
  readonly slug?: string;
}

function seedProducts(root: string, locale: string): readonly SeedProductRow[] {
  return (
    JSON.parse(
      readFileSync(
        join(root, "seed", "data", "copy", locale, "products.json"),
        "utf8",
      ),
    ) as { rows: SeedProductRow[] }
  ).rows;
}

/**
 * The names the detector drops first: the brand and every product name in `en`, `de` and `pl`,
 * longest first so a name inside a longer one is not cut in half.
 */
export function crawlNames(root: string): readonly string[] {
  const names = new Set<string>([BRAND]);
  for (const locale of ["en", ...CRAWL_LOCALES]) {
    for (const row of seedProducts(root, locale)) names.add(row.name);
  }
  return [...names].sort((left, right) => right.length - left.length);
}

/** One English text node: the run the detector flagged and the node it sits in. */
export interface EnglishFinding {
  readonly path: string;
  readonly run: string;
  readonly text: string;
}

/**
 * The English text nodes of one document. On a legal document page (`legal`), the nodes inside
 * `<main>` are the lawyer's document and are not judged; every other node is.
 */
export function englishInDocument(
  path: string,
  nodes: readonly TextNode[],
  options: { readonly legal: boolean; readonly names: readonly string[] },
): readonly EnglishFinding[] {
  return nodes.flatMap((node) => {
    if (options.legal && node.inMain) return [];
    const run = englishRun(node.text, options.names);
    return run === undefined ? [] : [{ path, run, text: node.text }];
  });
}

/** One line per finding, for a test failure a person can act on. */
export function describeFinding(finding: EnglishFinding): string {
  const text =
    finding.text.length > 160
      ? `${finding.text.slice(0, 157)}...`
      : finding.text;
  return `${finding.path}: "${finding.run}" in "${text}"`;
}

/** The prerendered routes of the crawl locales in a build's prerender manifest, sorted. */
export function manifestPaths(
  manifest: { readonly routes?: Readonly<Record<string, unknown>> },
  locales: readonly string[] = CRAWL_LOCALES,
): readonly string[] {
  return Object.keys(manifest.routes ?? {})
    .filter((path) =>
      locales.some(
        (locale) => path === `/${locale}` || path.startsWith(`/${locale}/`),
      ),
    )
    .sort();
}

/** One product page per SKU for the locale's first shop country (AC-54's sample). */
export function productSample(
  root: string,
  locales: readonly CrawlLocale[] = CRAWL_LOCALES,
): readonly string[] {
  const english = seedProducts(root, "en");
  return locales.flatMap((locale) => {
    const own = new Map(
      seedProducts(root, locale).map((row) => [row.key, row.slug] as const),
    );
    const iso2 = CRAWL_SHOP_COUNTRY[locale];
    const country = COUNTRIES.find((entry) => entry.iso2 === iso2);
    const slug = (country?.slugs as Record<string, string> | undefined)?.[
      locale
    ];
    if (slug === undefined) {
      throw new Error(`no ${iso2} slug in ${locale}`);
    }
    return english.map((row) =>
      localePath(locale, {
        pageType: "product",
        country: slug,
        segments: [own.get(row.key) ?? row.slug ?? ""],
      }),
    );
  });
}
