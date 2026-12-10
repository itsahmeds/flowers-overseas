/**
 * **AC-54, the built-site crawl for English on `/de` and `/pl`** (spec 003 §14
 * A-orchestrator-2026-12-10c, T-54; TASK-631).
 *
 * German and Polish are machine-translated, and a locale is switched on (`shown: true`) only once
 * this crawl and `pnpm i18n:check` check 12 (AC-55) are green for it on `main`. It reads what a
 * visitor and a crawler receive and runs the English detector (`englishRun`, AC-53 (d)) over every
 * text node, names dropped first; the `<main>` of a legal document page is the one exception
 * (`content/legal/**` stays with the lawyer). The rules and the document list are
 * `scripts/i18n-crawl.ts`, held to planted cases by `tests/unit/i18n-crawl.test.ts`.
 *
 * **The documents.** Every route `.next/prerender-manifest.json` lists under `/de` and `/pl`, one
 * product page per SKU for each locale's first shop country, and `/de` and `/pl` opened in a
 * browser with no cookies and the consent settings panel open (the panel is a client island, so
 * only a browser sees its text). The browser's language is the page's, as a German or Polish
 * visitor's is. The crawl prints how many documents it read and fails unless that count is the
 * manifest's count for the two locales plus the sample, so an empty or short list cannot pass.
 *
 * It reads the manifest of the build it is pointed at: CI's `e2e` job serves the `preview` job's
 * build from the same checkout; locally, `pnpm build && pnpm start`. It runs once, in
 * `e2e-desktop`: the documents do not depend on the viewport.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { type APIRequestContext, expect, test } from "@playwright/test";

import { openConsentSettings } from "../support/consent.ts";

import {
  CRAWL_LOCALES,
  type EnglishFinding,
  type TextNode,
  crawlNames,
  describeFinding,
  englishInDocument,
  legalDocumentPaths,
  manifestPaths,
  productSample,
  textNodesOf,
} from "../../scripts/i18n-crawl.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const NAMES = crawlNames(ROOT);
const LEGAL: ReadonlySet<string> = new Set(
  CRAWL_LOCALES.flatMap((locale) => [...legalDocumentPaths(locale)]),
);

/** The browser language of a German and a Polish visitor. */
const BROWSER_LOCALE: Readonly<Record<string, string>> = {
  de: "de-DE",
  pl: "pl-PL",
};

type Group = "manifest" | "product";

interface Read {
  readonly path: string;
  readonly group: Group;
  readonly status: number;
  /** Answered as it must: 200, or for a prerendered page a flag keeps off, a `noindex` 404. */
  readonly read: boolean;
  readonly findings: readonly EnglishFinding[];
}

function prerenderManifest(): { routes?: Record<string, unknown> } {
  return JSON.parse(
    readFileSync(join(ROOT, ".next", "prerender-manifest.json"), "utf8"),
  ) as { routes?: Record<string, unknown> };
}

function isNoindex(html: string, header: string | undefined): boolean {
  if (/noindex/u.test(header ?? "")) return true;
  const head = html.slice(0, Math.max(html.indexOf("</head>"), 0));
  return /<meta\b[^>]*name="robots"[^>]*content="[^"]*noindex/iu.test(head);
}

async function readOne(
  request: APIRequestContext,
  path: string,
  group: Group,
): Promise<Read> {
  const response = await request.get(path, { maxRedirects: 0 });
  const html = await response.text();
  const status = response.status();
  const read =
    status === 200 ||
    (group === "manifest" &&
      status === 404 &&
      isNoindex(html, response.headers()["x-robots-tag"]));
  return {
    path,
    group,
    status,
    read,
    findings: englishInDocument(path, textNodesOf(html), {
      legal: LEGAL.has(path),
      names: NAMES,
    }),
  };
}

async function readAll(
  request: APIRequestContext,
  documents: readonly { readonly path: string; readonly group: Group }[],
): Promise<readonly Read[]> {
  const results: Read[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < documents.length) {
      const document = documents[next];
      next += 1;
      if (document === undefined) continue;
      results.push(await readOne(request, document.path, document.group));
    }
  };
  await Promise.all(Array.from({ length: 12 }, worker));
  return results;
}

test.describe("spec 003 AC-54 / T-54: no English on the built /de and /pl", () => {
  test.describe.configure({ mode: "serial", timeout: 600_000 });

  let reads: readonly Read[] = [];
  let panels: readonly EnglishFinding[] = [];
  let panelNodes: Record<string, number> = {};
  let counts = { manifest: 0, products: 0 };

  test.beforeAll(async ({ playwright, browser }, testInfo) => {
    testInfo.skip(
      testInfo.project.name !== "e2e-desktop",
      "the documents do not depend on the viewport; one read is enough",
    );
    testInfo.setTimeout(600_000);
    const baseURL = testInfo.project.use.baseURL;
    const extraHTTPHeaders = testInfo.project.use.extraHTTPHeaders;
    const request = await playwright.request.newContext({
      ...(baseURL === undefined ? {} : { baseURL }),
      ...(extraHTTPHeaders === undefined ? {} : { extraHTTPHeaders }),
    });
    const manifest = manifestPaths(prerenderManifest());
    const products = productSample(ROOT);
    counts = { manifest: manifest.length, products: products.length };
    reads = await readAll(request, [
      ...manifest.map((path) => ({ path, group: "manifest" as const })),
      ...products.map((path) => ({ path, group: "product" as const })),
    ]);
    await request.dispose();

    // The consent settings panel, opened by a first-time visitor: no cookie at all.
    const found: EnglishFinding[] = [];
    const nodeCounts: Record<string, number> = {};
    for (const locale of CRAWL_LOCALES) {
      const context = await browser.newContext({
        storageState: { cookies: [], origins: [] },
        locale: BROWSER_LOCALE[locale] ?? locale,
        ...(baseURL === undefined ? {} : { baseURL }),
        ...(extraHTTPHeaders === undefined ? {} : { extraHTTPHeaders }),
      });
      const page = await context.newPage();
      const path = `/${locale}`;
      await page.goto(path);
      await openConsentSettings(page);
      const nodes: TextNode[] = await page.evaluate(() => {
        const out: { text: string; inMain: boolean }[] = [];
        const walker = document.createTreeWalker(
          document.documentElement,
          NodeFilter.SHOW_TEXT,
        );
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement;
          if (parent === null || parent.closest("script, style") !== null) {
            continue;
          }
          const text = (node.textContent ?? "").replace(/\s+/gu, " ").trim();
          if (text !== "") {
            out.push({ text, inMain: parent.closest("main") !== null });
          }
        }
        return out;
      });
      const panelText = await page
        .locator("[data-fo-consent-panel]")
        .innerText();
      nodeCounts[locale] = panelText.trim() === "" ? 0 : nodes.length;
      found.push(
        ...englishInDocument(`${path} (consent settings open)`, nodes, {
          legal: false,
          names: NAMES,
        }),
      );
      await context.close();
    }
    panels = found;
    panelNodes = nodeCounts;

    console.log(
      `i18n-crawl: read ${String(reads.filter((entry) => entry.read).length + Object.keys(panelNodes).length)} documents (${String(counts.manifest)} prerendered in de and pl; ${String(counts.products)} product pages; ${String(Object.keys(panelNodes).length)} pages with the consent settings open); ${String(reads.flatMap((entry) => entry.findings).length + panels.length)} English text node(s)`,
    );
  });

  test("read every prerendered de and pl document, the product sample and the two open panels", () => {
    const manifest = manifestPaths(prerenderManifest());
    for (const locale of CRAWL_LOCALES) {
      expect(
        manifest.filter(
          (path) => path === `/${locale}` || path.startsWith(`/${locale}/`),
        ).length,
        locale,
      ).toBeGreaterThan(0);
    }
    expect(counts.manifest).toBe(manifest.length);
    expect(counts.products).toBeGreaterThan(0);
    expect(
      reads
        .filter((entry) => !entry.read)
        .map((entry) => `${entry.path} answered ${String(entry.status)}`),
    ).toEqual([]);
    expect(reads.filter((entry) => entry.read)).toHaveLength(
      manifest.length + counts.products,
    );
    for (const locale of CRAWL_LOCALES) {
      expect(panelNodes[locale], locale).toBeGreaterThan(0);
    }
  });

  test("no text node outside a legal document's <main> reads as English", () => {
    expect(
      [...reads.flatMap((entry) => entry.findings), ...panels].map(
        describeFinding,
      ),
    ).toEqual([]);
  });
});
