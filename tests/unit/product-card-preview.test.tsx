/**
 * The printed-card preview and its field: the product page's one island (spec 004 §14 A21 clauses
 * 3 and 5; spec 009 AC-14 / T-14, the halves that need no browser; TASK-179).
 *
 *  - **No network, no storage, no inline script** — read from the island's source and its whole
 *    import graph, because the failure mode is a transitive import nobody notices.
 *  - **The card message goes only to the start route** (spec 009 §14 A-orchestrator-2026-12-10d,
 *    AC-39; spec 004 §14 A-orchestrator-2026-12-10f; TASK-627) — the `<textarea>` is the page's
 *    only text field, named `cardMessage`, inside the buy form, which posts (never `GET`).
 *  - **Caveat on this page only** — `fonts/hand.ts` is imported by `PrintedCardPreview` and by
 *    nothing else under `src/`, so no other route's graph carries its `@font-face`.
 *  - **Printed, never handwritten** (T-17's messages half) — in every locale's catalogue.
 *
 * The browser halves (typing mirrors into the preview; the network log while typing) are
 * `tests/e2e/product-card-preview.spec.ts`.
 */
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve } from "node:path";

import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { ListingBreadcrumb, productView } from "../../src/modules/catalog";
import { loadMessages } from "../../src/modules/i18n";
import { CARD_MESSAGE_MAX } from "../../src/config/card-message.ts";
import { LAUNCH_LOCALE_DATA } from "../../src/config/locales.data.ts";
import {
  CARD_MESSAGE_MAX as CHECKOUT_CARD_MESSAGE_MAX,
  CHECKOUT_LIMITS,
} from "../../src/config/checkout.ts";
import { ProductPage } from "../../src/modules/ui/product/ProductPage.tsx";

import { importClosure } from "./support/import-closure.ts";

const repoRoot = resolve(import.meta.dirname, "../..");
const ISLAND = "src/modules/ui/product/CardMessageField.tsx";
const PREVIEW = "src/modules/ui/product/PrintedCardPreview.tsx";
const GRAPHEMES = "src/modules/ui/checkout/graphemes.ts";
const ENHANCER = "src/modules/ui/product/DateAndTierEnhancer.ts";
const HAND_WAIT = "src/modules/ui/product/HandFaceWait.ts";
const LOCALES = ["en", "en-gb", "de", "pl"] as const;
const NAMESPACES = [
  "product",
  "delivery",
  "catalog",
  "corridor",
  "breadcrumb",
  "shop",
  "media",
  "a11y",
  "destinations",
  "occasions",
  "common",
] as const;

/** Wednesday 9 September 2026, inside the committed FX snapshot's window. */
const IN_WINDOW = new Date("2026-09-09T07:00:00Z");

async function pageHtml(locale: (typeof LOCALES)[number]): Promise<string> {
  const view = await productView(
    { locale, countryIso: "PL", sku: "FO-BQ-001" },
    { parameterised: false, productLinks: true, now: IN_WINDOW },
  );
  if (view === undefined) throw new Error("Amber Hour to Poland is a page");
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, [...NAMESPACES])}
      timeZone="UTC"
    >
      <ProductPage
        breadcrumb={<ListingBreadcrumb crumbs={view.breadcrumb} />}
        view={view}
      />
    </NextIntlClientProvider>,
  );
}

/** Every `.ts`/`.tsx` file under `src/`. */
function sources(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...sources(path));
    else if (/\.tsx?$/u.test(entry.name)) files.push(path);
  }
  return files;
}

/** Network, storage, timer and code-loading APIs the island may not touch (spec 009 §2, AC-14). */
const FORBIDDEN = [
  /\bfetch\s*\(/u,
  /\bXMLHttpRequest\b/u,
  /\bWebSocket\b/u,
  /\bEventSource\b/u,
  /\bsendBeacon\b/u,
  /\bimport\s*\(/u,
  /\bset(?:Timeout|Interval)\b/u,
  /\blocalStorage\b/u,
  /\bsessionStorage\b/u,
  /\bdocument\.cookie\b/u,
  /\bhistory\.(push|replace)State\b/u,
  /\blocation\.(href|assign|replace|search|hash)\b/u,
  /dangerouslySetInnerHTML/u,
];

describe("spec 009 AC-14 / T-14: the island makes no network access and adds no inline script", () => {
  it("is a client component whose whole import graph touches no network, storage or loader", () => {
    const source = readFileSync(join(repoRoot, ISLAND), "utf8");
    expect(source.trimStart().startsWith('"use client";')).toBe(true);
    const closure = importClosure(join(repoRoot, ISLAND));
    // React is the only package it imports: no `next-intl`, no zod, no barrel. Its local imports
    // are checkout's dependency-free grapheme count (spec 004 AC-51: one way to count) and the
    // size and date half, `DateAndTierEnhancer` (TASK-129), and Caveat's wait, `HandFaceWait`
    // (TASK-650: it only removes an attribute; the browser's CSS font loading fetches the face).
    expect([...closure.packages]).toEqual(["react"]);
    expect([...closure.files].sort()).toEqual(
      [ISLAND, GRAPHEMES, ENHANCER, HAND_WAIT]
        .map((file) => join(repoRoot, file))
        .sort(),
    );
    for (const file of closure.files) {
      const code = readFileSync(file, "utf8")
        // Comments name the APIs the island refuses; only code counts.
        .replace(/\/\*[\s\S]*?\*\//gu, "")
        .replace(/(^|[^:])\/\/.*$/gmu, "$1");
      for (const pattern of FORBIDDEN) {
        expect(pattern.exec(code)?.[0], `${file}: ${String(pattern)}`).toBe(
          undefined,
        );
      }
    }
  });

  it("is the only client component the product page's own directory adds", () => {
    const dir = join(repoRoot, "src/modules/ui/product");
    const clients = readdirSync(dir).filter((name) =>
      readFileSync(join(dir, name), "utf8")
        .trimStart()
        .startsWith('"use client"'),
    );
    // `PlanBuyForm.tsx` is the plan page's form, moved here by TASK-539 (spec 005 AC-3: no client
    // code in `modules/catalog`); the product page does not import it.
    expect(clients).toEqual(["CardMessageField.tsx", "PlanBuyForm.tsx"]);
    expect(readFileSync(join(dir, "ProductPage.tsx"), "utf8")).not.toMatch(
      /from "\.\/PlanBuyForm/u,
    );
  });
});

describe("A21 clause 5 as amended (spec 004 A-orchestrator-2026-12-10f): the card message is named and posted with the buy form only", () => {
  it("renders exactly one text field, a `<textarea>` named `cardMessage` inside the posting buy form, in four locales (spec 009 AC-39)", async () => {
    for (const locale of LOCALES) {
      const html = await pageHtml(locale);
      const fields = [
        ...html.matchAll(
          /<(textarea|input(?![^>]*type="(?:radio|hidden)"))\b[^>]*>/gu,
        ),
      ];
      expect(
        fields.map((field) => field[1]),
        locale,
      ).toEqual(["textarea"]);
      const textarea = fields[0]?.[0] ?? "";
      expect(/\sname="([^"]*)"/u.exec(textarea)?.[1], locale).toBe(
        "cardMessage",
      );
      // It belongs to the buy form, which posts: no submit of that form is a `GET`.
      const form = /<form\b[^>]*>[\s\S]*?<\/form>/u.exec(html)?.[0] ?? "";
      expect(form, locale).toContain(textarea);
      expect(/^<form\b[^>]*>/u.exec(form)?.[0], locale).toMatch(
        /\smethod="post"/u,
      );
      expect(html, locale).not.toMatch(/formMethod="get"/iu);
      // No `maxLength`: it counts UTF-16 units and would refuse a 200-grapheme message with an
      // emoji in it; the island counts graphemes (spec 004 AC-51).
      expect(textarea, locale).not.toMatch(/maxLength=/iu);
      // Visible text names it (WCAG 1.3.1): the step's legend, through `aria-labelledby`.
      const labelledBy =
        /\baria-labelledby="([^"]+)"/u.exec(textarea)?.[1] ?? "!";
      expect(html, locale).toMatch(
        new RegExp(`<legend[^>]*id="${labelledBy}"[^>]*>`, "u"),
      );
      // No inline script is rendered by the page component.
      expect(html, locale).not.toMatch(/<script\b/u);
    }
  });

  it("prints `product.card.carried` directly under the field, at the start of the counter's row, and the field names both (spec 009 AC-40)", async () => {
    for (const locale of LOCALES) {
      const html = await pageHtml(locale);
      const messages = loadMessages(locale, ["product"]) as {
        product: { card: { carried: string } };
      };
      const carried = messages.product.card.carried.replaceAll("'", "&#x27;");
      const textarea = /<textarea\b[^>]*>[\s\S]*?<\/textarea>/u.exec(html)?.[0];
      expect(textarea, locale).toBeDefined();
      const after = html.slice(
        html.indexOf(textarea ?? "!") + (textarea ?? "").length,
      );
      expect(after, locale).toMatch(
        new RegExp(
          `^<div class="[^"]*\\bjustify-between\\b[^"]*"><p class="[^"]*" id="pdp-card-message-note">${carried}</p><p class="[^"]*" id="pdp-card-message-count">`,
          "u",
        ),
      );
      expect(
        /\baria-describedby="([^"]+)"/u.exec(textarea ?? "")?.[1],
        locale,
      ).toBe("pdp-card-message-note pdp-card-message-count");
    }
  });

  it("draws the preview once, above the field in the card section, with the sample sentence and the printed label as its caption (`d1210`; spec 042 motion 15, TASK-308)", async () => {
    const html = await pageHtml("en");
    const en = loadMessages("en", ["product", "catalog"]) as {
      product: { card: { printed: string } };
      catalog: { addon: { card: { description: string } } };
    };
    // The buy column draws the preview above the field at every width (`d1210` `.d10-paper`):
    // one figure, not a shown/hidden pair.
    const previews = [...html.matchAll(/data-fo-card-preview/gu)];
    expect(previews).toHaveLength(1);
    const figure =
      /<figure[^>]*data-fo-card-preview[^>]*>[\s\S]*?<\/figure>/u.exec(
        html,
      )?.[0];
    expect(figure).toBeDefined();
    // The sample is the figure's own first line, before the words line, and shown (not hidden
    // from assistive technology) while the field is empty.
    expect(figure).toContain(
      `<p class="font-hand m-0 text-[22px] leading-[1.25] font-[500] wrap-anywhere whitespace-pre-line col-start-1 row-start-1 line-clamp-4 h-[110px] text-ink-3" data-fo-card-sample="true">${en.catalog.addon.card.description}</p>`,
    );
    // The literal, not the catalogue's current value: A21 clause 5's label as the founder approved
    // it (`/break` round 1 hole 2 on PR 170).
    expect(en.product.card.printed).toBe("Printed on our card · included");
    // Spec 042's band: the label moves from under the field into the card's caption, once.
    expect(html.split(`>${en.product.card.printed}<`)).toHaveLength(2);
    expect(figure).toMatch(
      new RegExp(
        `<figcaption[^>]*>${en.product.card.printed}</figcaption></figure>$`,
        "u",
      ),
    );
    // Inside the card section, before the field in the source (above it, so the phone's keyboard
    // never hides it), 200 px wide, with no CSS `order`, and never hidden at a width.
    const card = html.slice(html.indexOf("data-fo-pdp-card"));
    expect(card.indexOf("data-fo-card-preview")).toBeGreaterThan(-1);
    expect(card.indexOf("data-fo-card-preview")).toBeLessThan(
      card.indexOf("<textarea"),
    );
    expect(figure).toMatch(/^<figure class="[^"]* w-\[200px\]!"/u);
    expect(figure).not.toMatch(/order-first/u);
    expect(html).not.toMatch(
      /class="[^"]*(lg:)?hidden[^"]*"><figure[^>]*data-fo-card-preview/u,
    );
  });

  it("gives the island an empty words line keyed to the field, after the sample, in four locales (spec 042 AC-10)", async () => {
    for (const locale of LOCALES) {
      const html = await pageHtml(locale);
      const lines =
        /<div class="grid"( data-fo-card-swap="")?>([\s\S]*?)<\/div>/u.exec(
          html.slice(html.indexOf("data-fo-card-preview")),
        );
      expect(lines?.[1], locale).toBe(' data-fo-card-swap=""');
      // The sample, then the words: the island writes into the `<bdi>` of the line it finds by
      // `[data-fo-card-text]` and marks the line before it; `globals.css` swaps the two on that.
      expect(lines?.[2], locale).toMatch(
        /^<p class="[^"]*" data-fo-card-sample="true">[^<]+<\/p><p class="[^"]*" data-fo-card-text="true"><bdi data-fo-mirror="pdp-card-message" dir="auto"><\/bdi><\/p>$/u,
      );
      // No signature line on the product page.
      expect(html, locale).not.toContain("data-fo-card-signature");
    }
  });
});

describe("spec 004 AC-51 / T-56 (unit half): one 200-grapheme card limit, shared with checkout", () => {
  it("is one exported constant equal to 200, and checkout's card limit is that constant", () => {
    expect(CARD_MESSAGE_MAX).toBe(200);
    expect(CHECKOUT_LIMITS.cardMessage).toBe(CARD_MESSAGE_MAX);
    expect(CHECKOUT_CARD_MESSAGE_MAX).toBe(CARD_MESSAGE_MAX);
    // `checkout.ts` takes the number from the shared file rather than restating it.
    const checkout = readFileSync(
      join(repoRoot, "src/config/checkout.ts"),
      "utf8",
    );
    expect(checkout).toMatch(/cardMessage:\s*CARD_MESSAGE_MAX,/u);
  });

  it("the page's counter reads the shared limit, in every locale", async () => {
    for (const locale of LOCALES) {
      const html = await pageHtml(locale);
      const counter =
        /<p[^>]*id="pdp-card-message-count"[^>]*>([\s\S]*?)<\/p>/u.exec(
          html,
        )?.[1] ?? "";
      expect(counter.replace(/<!-- -->/gu, ""), locale).toBe(
        `0 / ${String(CARD_MESSAGE_MAX)}`,
      );
    }
  });

  it("no product-page source holds a card limit of its own: 400 appears nowhere, and the island imports no number", () => {
    const dir = join(repoRoot, "src/modules/ui/product");
    for (const name of readdirSync(dir)) {
      const code = readFileSync(join(dir, name), "utf8");
      expect(/\b400\b/u.exec(code)?.[0], name).toBe(undefined);
    }
    const page = readFileSync(join(dir, "ProductPage.tsx"), "utf8");
    expect(page).toMatch(
      /import \{ CARD_MESSAGE_MAX \} from "@\/config\/card-message";/u,
    );
    expect(page).not.toMatch(/const CARD_MESSAGE_MAX\b/u);
  });
});

describe("A21 clause 3: Caveat is reachable from the printed-card preview only", () => {
  it("imports `fonts/hand.ts` from `PrintedCardPreview` and from no other source file", () => {
    const importers = sources(join(repoRoot, "src"))
      .filter((file) =>
        /from\s+["'][^"']*fonts\/hand(\.ts)?["']/u.test(
          readFileSync(file, "utf8"),
        ),
      )
      .map((file) => relative(repoRoot, file));
    expect(importers).toEqual([PREVIEW]);
  });

  it("sets the hand face on the card's lines of words only: the sample, the words, the signature (A-founder-2026-10-20c clause 1)", async () => {
    const source = readFileSync(join(repoRoot, PREVIEW), "utf8").replace(
      /\/\*[\s\S]*?\*\//gu,
      "",
    );
    // One class string carries the face, and only the three lines use it.
    expect([...source.matchAll(/\bfont-hand\b/gu)]).toHaveLength(1);
    const html = await pageHtml("en");
    const hand = [
      ...html.matchAll(/<(\w+)\b[^>]*class="[^"]*\bfont-hand\b[^"]*"[^>]*>/gu),
    ];
    expect(hand.map((tag) => /data-fo-card-(\w+)/u.exec(tag[0])?.[1])).toEqual([
      "sample",
      "text",
    ]);
    // Never a heading, a label, a button or a price on the page.
    for (const tag of hand) expect(tag[1]).toBe("p");
  });
});

/**
 * The sample's box does not depend on the face (spec 004 §14 A21 clause 3, CLS; TASK-642, finding
 * DE-1). Caveat is never preloaded, so the sample line is laid out first in a fallback face and
 * again when Caveat swaps in; in German and Polish the two broke into a different number of lines,
 * the card changed height, and the buy form's lower controls moved (CLS about 0.0002). The sample
 * is now a fixed box of a whole number of Caveat lines, clamped to them, so the swap repaints
 * glyphs and moves nothing. These cases read that box from the rendered class, and set each shown
 * locale's sample in the committed Caveat files at the card's inner width (the page's
 * `w-[200px]!` less the card's `p-[18px]`), so a translation that needs one more line is red here
 * rather than clipped on the page. `tests/e2e/header.spec.ts` and
 * `tests/e2e/product-card-preview.spec.ts` measure the shift in Chromium.
 */
describe("the sample's box is the same in every face (CLS; TASK-642)", () => {
  interface FontFile {
    readonly unitsPerEm: number;
    hasGlyphForCodePoint(codePoint: number): boolean;
    layout(text: string): { positions: readonly { xAdvance: number }[] };
  }
  const nextRequire = createRequire(resolve(repoRoot, "package.json"));
  const fontkitModule = nextRequire(
    "next/dist/compiled/@next/font/dist/fontkit",
  ) as {
    default: ((buffer: Buffer) => FontFile) & {
      default?: (buffer: Buffer) => FontFile;
    };
  };
  const open = fontkitModule.default.default ?? fontkitModule.default;
  const [latin, latinExt] = [
    "caveat-500-latin.woff2",
    "caveat-500-latin-ext.woff2",
  ].map((file) =>
    open(readFileSync(join(repoRoot, "src/modules/ui/fonts", file))),
  ) as [FontFile, FontFile];

  /** The advance of `text` at `px`, each run in the file whose subset holds it, kerned. */
  function advance(text: string, px: number): number {
    let total = 0;
    let run = "";
    let runFont: FontFile | null = null;
    const flush = (): void => {
      if (runFont === null || run === "") return;
      const units = runFont
        .layout(run)
        .positions.reduce((sum, position) => sum + position.xAdvance, 0);
      total += (units / runFont.unitsPerEm) * px;
      run = "";
    };
    for (const character of text) {
      const codePoint = character.codePointAt(0) ?? 0;
      const font = latin.hasGlyphForCodePoint(codePoint) ? latin : latinExt;
      if (font !== runFont) {
        flush();
        runFont = font;
      }
      run += character;
    }
    flush();
    return total;
  }

  /** The lines the browser breaks `text` into at spaces (`whitespace-pre-line`), greedily. */
  function lineCount(text: string, px: number, width: number): number {
    let lines = 0;
    for (const paragraph of text.split("\n")) {
      let line = "";
      lines += 1;
      for (const word of paragraph.split(/ +/u)) {
        const candidate = line === "" ? word : `${line} ${word}`;
        if (line === "" || advance(candidate, px) <= width) line = candidate;
        else {
          lines += 1;
          line = word;
        }
      }
    }
    return lines;
  }

  const shown = LAUNCH_LOCALE_DATA.filter((locale) => locale.shown).map(
    (locale) => locale.code,
  ) as (typeof LOCALES)[number][];

  it("is a fixed box of whole Caveat lines, clamped to them, in every shown locale's page", async () => {
    expect(shown).toEqual(expect.arrayContaining(["en", "de", "pl"]));
    for (const locale of shown) {
      const html = await pageHtml(locale);
      const sampleClass =
        /<p class="([^"]*)" data-fo-card-sample/u.exec(html)?.[1] ?? "";
      const size = Number(/(?:^| )text-\[(\d+)px\]/u.exec(sampleClass)?.[1]);
      const leading = Number(
        /(?:^| )leading-\[(\d+(?:\.\d+)?)\]/u.exec(sampleClass)?.[1],
      );
      const lines = Number(/(?:^| )line-clamp-(\d+)/u.exec(sampleClass)?.[1]);
      const height = Number(/(?:^| )h-\[(\d+)px\]/u.exec(sampleClass)?.[1]);
      expect(size, locale).toBe(22);
      expect(leading, locale).toBe(1.25);
      expect(lines, `${locale}: line-clamp`).toBeGreaterThan(0);
      // Exactly that many lines tall, whatever face lays them out.
      expect(height, `${locale}: h-[…px]`).toBe(lines * size * leading);
    }
  });

  it("holds every shown locale's sample, set in Caveat at the card's inner width, without clipping a line", async () => {
    const html = await pageHtml("en");
    const figureClass =
      /<figure class="([^"]*)"[^>]*data-fo-card-preview/u.exec(html)?.[1] ?? "";
    const cardWidth = Number(/(?:^| )w-\[(\d+)px\]!/u.exec(figureClass)?.[1]);
    const cardPadding = Number(
      /(?:^| )p-\[(\d+)px\](?: |$)/u.exec(figureClass)?.[1],
    );
    expect(cardWidth).toBe(200);
    expect(cardPadding).toBe(18);
    const sampleClass =
      /<p class="([^"]*)" data-fo-card-sample/u.exec(html)?.[1] ?? "";
    const lines = Number(/(?:^| )line-clamp-(\d+)/u.exec(sampleClass)?.[1]);
    for (const locale of shown) {
      const sample = (
        loadMessages(locale, ["catalog"]) as {
          catalog: { addon: { card: { description: string } } };
        }
      ).catalog.addon.card.description;
      expect(
        lineCount(sample, 22, cardWidth - 2 * cardPadding),
        `${locale}: "${sample}"`,
      ).toBeLessThanOrEqual(lines);
    }
    // The finding's own samples take all four lines in Caveat: the box is not slack.
    expect(lines).toBe(4);
  });
});

describe("A21 clause 5 / spec 004 T-17 (messages half): cards are printed, never handwritten", () => {
  it("has no “handwritten” or “hand-written” in any locale's messages", () => {
    for (const locale of LOCALES) {
      const raw = readFileSync(
        join(repoRoot, "messages", `${locale}.json`),
        "utf8",
      );
      expect(/hand-?written/iu.exec(raw)?.[0], locale).toBe(undefined);
    }
  });

  it("names the card add-on “Printed card” in `en`", () => {
    const en = loadMessages("en", ["catalog"]) as {
      catalog: { addon: { card: { name: string; description: string } } };
    };
    expect(en.catalog.addon.card.name).toBe("Printed card");
    expect(en.catalog.addon.card.description).toMatch(/printed/iu);
  });
});

describe("spec 042 §12: the card preview's build switch", () => {
  const render = async (cardPreviewMotion: boolean): Promise<string> => {
    vi.resetModules();
    vi.doMock("../../src/config/interactions.ts", () => ({
      interactions: { cardPreviewMotion },
    }));
    const { PrintedCardPreview } =
      await import("../../src/modules/ui/product/PrintedCardPreview.tsx");
    vi.doUnmock("../../src/config/interactions.ts");
    return renderToStaticMarkup(
      <PrintedCardPreview
        caption="Printed on our card · included"
        messageFieldId="pdp-card-message"
        sample="Your message, printed on our card and tucked into the bouquet."
      />,
    );
  };

  it("marks the cell for the crossfade when on, and leaves the swap instant (no mark) when off", async () => {
    const on = await render(true);
    const off = await render(false);
    expect(on).toContain('<div class="grid" data-fo-card-swap="">');
    expect(off).toContain('<div class="grid">');
    expect(off).not.toContain("data-fo-card-swap");
    // Off changes nothing else: the same card, sample, words line and caption.
    expect(off).toBe(on.replace(' data-fo-card-swap=""', ""));
  });

  it("ships on", async () => {
    const { interactions } = await import("../../src/config/interactions.ts");
    expect(interactions.cardPreviewMotion).toBe(true);
  });
});
