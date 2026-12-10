/**
 * Spec 042 AC-7, AC-8 (motion 14, the photo morph; TASK-639, sweep finding MORPH-1b): the product
 * page's `@view-transition` opt-in is in its `<head>`, and the motion module finds it there.
 *
 * Chromium resolves an inbound cross-document view transition when it dispatches `pagereveal`,
 * from the opt-in as the document's active style last computed it. It computes it at
 * `WillInsertBody` and then only at a style update. A rule parsed inside `<body>` therefore counts
 * only after the next style update. When the first frame comes before the parser finishes, as on a
 * slow runner with a 400 kB product page, the transition is aborted ("ViewTransition opt-in
 * disabled") and the buyer's morph is lost (CI run 48573530600, T-8 "original", T-9 run 1 and 5).
 *
 *  - **In the head.** Rendered as a whole document, the product page's rule comes before `<body>`,
 *    exactly once (red on the `Gallery` that wrote `<style data-fo-morph>` in place).
 *  - **Found there.** `armMorph` takes that very element as the opt-in it turns off after the first
 *    frame (AC-8) and adds none of its own (red on the `morph.ts` that looked for
 *    `style[data-fo-morph]`, which React does not write on a hoisted style).
 *  - **The only hoisted style.** `armMorph` finds it as `style[data-href]`, so no other source file
 *    may hand React a `<style>` with a `precedence` (red with a second one in `src/`).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../messages/en.json";
import { type MessageNamespace, loadMessages } from "../../src/modules/i18n";
import { armMorph, morphHeroRule } from "../../src/modules/ui/motion/morph.ts";
import { Gallery } from "../../src/modules/ui/product/Gallery.tsx";

vi.mock("@/config/interactions", () => ({
  interactions: { morph: true, cardPreviewMotion: true },
}));

const HERO = "fo-bq-001-hero";
const SRC = resolve(import.meta.dirname, "../../src");
const NAMESPACES = Object.keys(en) as MessageNamespace[];

/** The product page as a whole document, the gallery inside `<body>` (React writes the `<head>`). */
function productDocument(): string {
  return renderToStaticMarkup(
    <html lang="en">
      <body>
        <NextIntlClientProvider
          locale="en"
          messages={loadMessages("en", NAMESPACES)}
          timeZone="UTC"
        >
          <main>
            <Gallery
              gallery={{
                kind: "photos",
                hero: { assetId: HERO, alt: "Orange garden roses" },
                thumbs: [],
              }}
              locale="en"
              priority
              productName="Amber Hour"
            />
          </main>
        </NextIntlClientProvider>
      </body>
    </html>,
  );
}

/** The `<style>` elements of a markup string: their attributes and their text. */
function styles(html: string): { attrs: Map<string, string>; text: string }[] {
  return [...html.matchAll(/<style([^>]*)>([\s\S]*?)<\/style>/g)].map(
    (match) => ({
      attrs: new Map(
        [...(match[1] ?? "").matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(
          (attr) => [attr[1] ?? "", attr[2] ?? ""],
        ),
      ),
      text: match[2] ?? "",
    }),
  );
}

/** Whether an element with these attributes matches `style[name]` or `style[name="value"]`. */
function matches(selector: string, attrs: Map<string, string>): boolean {
  const parts = /^style\[([\w-]+)(?:="([^"]*)")?\]$/.exec(selector);
  if (!parts) return false;
  const [, name = "", value] = parts;
  return attrs.has(name) && (value === undefined || attrs.get(name) === value);
}

let frames: (() => void)[];

beforeEach(() => {
  frames = [];
  vi.stubGlobal("addEventListener", () => {});
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    frames.push(callback);
    return frames.length;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the product page's opt-in is in its head (MORPH-1b)", () => {
  it("comes before `<body>`, once", () => {
    const html = productDocument();
    const rule = morphHeroRule(HERO) ?? "";
    expect(rule).toContain("@view-transition{navigation:auto}");
    expect(html.split(rule)).toHaveLength(2);
    const head = html.slice(0, html.indexOf("<body"));
    expect(head).toContain(rule);
  });

  it("is the element `armMorph` turns off after the first frame, and it adds none", () => {
    const [hoisted, ...others] = styles(productDocument());
    expect(others).toEqual([]);
    const element = { media: "", textContent: hoisted?.text ?? "" };
    const appended: unknown[] = [];
    const d = {
      querySelector: (selector: string) =>
        hoisted && matches(selector, hoisted.attrs) ? element : null,
      head: {
        appendChild: (node: unknown) => {
          appended.push(node);
          return node;
        },
      },
      createElement: () => ({ media: "", textContent: "" }),
      documentElement: { clientWidth: 1440 },
    } as unknown as Document;

    armMorph(d);
    expect(element.media).toBe("");
    for (const callback of frames.splice(0)) callback();
    expect(element.media).toBe("not all");
    expect(element.textContent).toBe(morphHeroRule(HERO));
    expect(appended).toEqual([]);
  });
});

describe("no other hoisted style (MORPH-1b)", () => {
  it("leaves `Gallery` the only source file whose `<style>` takes a `precedence`", () => {
    const hoisting = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .filter((file) =>
        /<style\b[^>]*\bprecedence=/.test(
          readFileSync(join(SRC, file), "utf8"),
        ),
      )
      .map((file) => relative(SRC, join(SRC, file)));
    expect(hoisting).toEqual(["modules/ui/product/Gallery.tsx"]);
  });
});
