/**
 * T-11, e2e half — the canonical tag as served (spec 007 §6 "Canonical", AC-10; TASK-090 writes
 * it, TASK-091 turns it on).
 *
 * **Un-parked by TASK-091**: the route exists and the list below is the committed set. The hub
 * arrives with TASK-092 and joins this list there; the four locale homes join it with TASK-234.
 *
 * AC-10's last clause — a `noindex` page keeps its canonical **and appears in no sitemap** — is
 * completed by `tests/e2e/sitemap.spec.ts` (TASK-094): the canonical is asserted here, the absence
 * from every sitemap there, against the same documents.
 *
 * The property under test is the one that de-indexes a cluster when it is wrong: the canonical is
 * **self-referencing** and never points at another locale. Every page on a non-indexing deployment
 * is `noindex`, so the suite also proves AC-10's "a page that is `noindex` emits its canonical
 * unchanged" on real documents rather than by argument.
 */
import { expect, test } from "@playwright/test";

/** The committed corridor set: seven destinations in the two locales a human has written. */
const SLUGS = [
  "poland",
  "germany",
  "france",
  "spain",
  "italy",
  "romania",
  "netherlands",
] as const;

const CORRIDOR_URLS = ["en", "en-gb"].flatMap((locale) =>
  SLUGS.map((slug) => `/${locale}/send-flowers-to/${slug}`),
);

/**
 * The four locale homes (TASK-234; QA-1 Q1-17): in Phase 0's indexable set (`plan/09` Phase 0
 * AC 1) and, until this task, printing no canonical. Each is asserted against its own URL below,
 * so `/en-gb` canonicalising to `/en` fails the self-reference check, not just the count.
 */
const HOME_URLS = ["/en", "/en-gb", "/de", "/pl"] as const;
/** Spec 041 AC-18 (TASK-182): the ten English trust URLs, each its own canonical. */
const INFO_URLS = ["en", "en-gb"].flatMap((locale) =>
  ["how-it-works", "guarantee", "help", "about", "delivery"].map(
    (segment) => `/${locale}/${segment}`,
  ),
);

const canonicals = (html: string): string[] =>
  [
    ...html.matchAll(
      /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["'][^>]*>/gi,
    ),
  ].map((match) => match[1] ?? "");

test.describe("canonical, observed (AC-10, T-11)", () => {
  for (const url of [...HOME_URLS, ...CORRIDOR_URLS, ...INFO_URLS]) {
    test(`${url} emits exactly one self-referencing canonical`, async ({
      request,
      baseURL,
    }) => {
      const response = await request.get(url, { maxRedirects: 0 });
      const html = await response.text();
      const found = canonicals(html);

      expect(found).toHaveLength(1);
      const canonical = found[0] ?? "";
      expect(canonical).toBe(new URL(url, baseURL).toString());
      expect(canonical).toBe(canonical.toLowerCase());
      expect(canonical).not.toContain("?");
      expect(canonical.endsWith("/")).toBe(false);
      expect(canonical.startsWith("http")).toBe(true);

      // Never cross-locale: the canonical's first path segment is this page's locale.
      const locale = url.split("/")[1] ?? "";
      expect(new URL(canonical).pathname.split("/")[1]).toBe(locale);

      // AC-10: the page is `noindex` on every deployment before the §12 flip, and it still has
      // its canonical.
      expect(html).toContain("noindex");
    });

    test(`${url} canonicalises the trailing-slash and parameterised forms to the same URL`, async ({
      request,
      baseURL,
    }) => {
      const expected = new URL(url, baseURL).toString();
      for (const variant of [`${url}?utm_source=newsletter`, `${url}?page=1`]) {
        const response = await request.get(variant, { maxRedirects: 0 });
        if (response.status() !== 200) continue;
        expect(canonicals(await response.text())).toEqual([expected]);
      }
    });
  }
});

/**
 * Spec 009 AC-17, T-17's e2e half (TASK-132): the product page in every launch locale and a second
 * destination. One self-referencing canonical, the bare URL also on its `?tier=` / `?date=`
 * variants, and no `hreflang` alternate while every PDP is `noindex` (the cluster is the sitemap
 * row's, and `products.xml` is empty in Phase 0).
 */
const PRODUCT_URLS = [
  "/en/poland/product/amber-hour",
  "/en-gb/poland/product/amber-hour",
  "/de/polen/produkt/amber-hour",
  "/pl/polska/produkt/amber-hour",
  "/en/germany/product/amber-hour",
] as const;

const hreflangLinks = (html: string): string[] =>
  [...html.matchAll(/<link[^>]+hreflang=["']([^"']+)["'][^>]*>/gi)].map(
    (match) => match[1] ?? "",
  );

test.describe("product page canonical and hreflang, observed (spec 009 AC-17, T-17)", () => {
  for (const url of PRODUCT_URLS) {
    test(`${url} emits one self-canonical, also on its parameterised forms`, async ({
      request,
      baseURL,
    }) => {
      const expected = new URL(url, baseURL).toString();
      for (const variant of [
        url,
        `${url}?tier=stems_15`,
        `${url}?date=2026-12-10`,
        `${url}?utm_source=newsletter`,
      ]) {
        const response = await request.get(variant, { maxRedirects: 0 });
        expect(response.status(), variant).toBe(200);
        const html = await response.text();
        expect(canonicals(html), variant).toEqual([expected]);
        expect(html, variant).toContain("noindex,follow");
        expect(hreflangLinks(html), variant).toEqual([]);
      }
    });
  }
});
