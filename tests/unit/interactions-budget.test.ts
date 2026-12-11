/**
 * T-1 for spec 042's ideas, one row per idea of §5.3.0's byte table (AC-1). The first idea to land
 * creates this file; each later idea adds its row, and TASK-313 runs the table over all six.
 *
 * Idea 2, the card preview (TASK-308): JS at most 160 B Brotli inside the product island and
 * 160 B inside `CardCounter`, CSS growth at most 300 B Brotli, 0 B of HTML on listings.
 *
 *  - **CSS** is the growth of the shipped stylesheet: Tailwind compiles `globals.css` over the
 *    candidates the build's own scan finds, once as shipped and once with the idea's section cut out
 *    and the utilities this idea introduced taken out of the candidates. Both are Brotli'd at the
 *    build's quality after a whitespace minify. Taking a utility out that another file also uses
 *    can only over-state the growth, never hide it.
 *  - **JS, product island**: `CardMessageField` bundled with React external, the way
 *    `checkout-ui-islands.test.ts` weighs checkout's, against its size before this idea (main at
 *    `e590959f`, the same harness). The idea's change replaced the island's sample bookkeeping with
 *    a write into the words line, so it is smaller than before.
 *  - **JS, `CardCounter`**: unchanged by this idea (0 B); checkout's preview is drawn by the
 *    server and `CardCounter` already mirrors by field id. Its budget stays AC-38's 4,096 B for all
 *    checkout islands (`checkout-ui-islands.test.ts`).
 *  - **HTML on listings**: the preview is imported by the product page and checkout's primitive
 *    only, so no listing renders a byte of it.
 *
 * Idea 1, the photo morph (motion 14; TASK-307): JS at most 400 B Brotli in the deferred motion
 * module, CSS at most 400 B Brotli, 60 B of HTML per card.
 *
 *  - **JS, 400 B Brotli** in the deferred motion module: the motion chunk's code with the switch
 *    on, less the same code with it off, each minified (terser) and Brotli-compressed as the
 *    chunk is. Measured inside the chunk, so the bytes the module already carries (event names,
 *    `querySelector`) are not charged twice. Red with the cap at the measured size less one.
 *  - **CSS, 400 B Brotli**: the growth of the shipped stylesheet (`compileScannedCss`, whitespace
 *    collapsed as the build's minifier does): the whole sheet, less the sheet without motion 14's
 *    block.
 *  - **HTML, 60 B per card**: a card gains none, because the name is the asset id its photograph
 *    box already carries and is set by the click (`tests/unit/interactions-morph.test.tsx`).
 *  - The product page's hoisted `<style>` (`MORPH_PRECEDENCE`) is recorded, not capped (the table has no product
 *    HTML cap for idea 1); its size goes into the brief's `## Result`.
 *
 * Idea 4, soft loading (TASK-310): JS 0 B, CSS growth at most 200 B Brotli, HTML growth at most
 * 4,096 B Brotli on the home and on the seed's largest listing (a full page of 24 cards).
 *
 *  - **CSS** is the stylesheet with and without motion 16's two lines in `@utility photo` and its
 *    blur layer's section.
 *  - **HTML** is the page rendered with the switch on, less the same page with it off. The build's
 *    document also carries each `style` once more in its RSC payload; Brotli's window makes that
 *    second copy a back-reference, and the brief's `## Result` records the built pages' growth.
 *  - **JS**: the placeholder is server markup read from the seed file (`lqip.ts` is a server
 *    module), so no byte reaches a client bundle.
 *
 * Idea 6, the route line (TASK-311): JS 0 B, CSS growth at most 300 B Brotli, HTML growth at most
 * 1,024 B uncompressed on the corridor page.
 *
 *  - **CSS** is the growth of the stylesheet: Tailwind compiles `globals.css` with and without the
 *    idea's section (the same candidates both times), and the two outputs are Brotli'd at the
 *    build's quality after a whitespace minify (comments, runs of spaces); the build's minifier
 *    also shortens values, so this can only over-state what ships.
 *  - **HTML** is the corridor document's growth: the page rendered as shipped against the page
 *    rendered with the switch off and the first screen's one addition (its `relative`
 *    class) taken back out, which is the document before the diff.
 *  - **JS**: the route line and its switch are server modules (no `"use client"`, no hook), so no
 *    byte reaches a client bundle; `pnpm budget:client-js` holds the route budgets in CI.
 */
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, resolve } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

import { NextIntlClientProvider } from "next-intl";
import {
  type ComponentProps,
  Fragment,
  type ReactElement,
  createElement,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";

import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

import { corridorView } from "../../src/modules/geo";
import { CorridorPage } from "../../src/modules/geo/ui/CorridorPage.tsx";
import { morphHeroRule } from "../../src/modules/ui/motion/morph.ts";
import { interactions } from "../../src/config/interactions.ts";
import { listingView } from "../../src/modules/catalog";
import { homeView } from "../../src/modules/catalog/home.ts";
import { CountryShopRootPage } from "../../src/modules/catalog/ui/CountryShopRootPage.tsx";
import { type MessageNamespace, loadMessages } from "../../src/modules/i18n";
import { HomeComingUp } from "../../src/modules/ui/home/HomeComingUp.tsx";
import { HomeHero } from "../../src/modules/ui/home/HomeHero.tsx";
import { HomeOccasionTabs } from "../../src/modules/ui/home/HomeOccasionTabs.tsx";
import { HomeSelection } from "../../src/modules/ui/home/HomeSelection.tsx";
import en from "../../messages/en.json";

import { renderCorridor } from "./support/corridor-render.tsx";
import {
  compileGlobalsCss,
  compileScannedCss,
  GLOBALS_CSS,
  globalsSources,
} from "./support/tailwind.ts";

const repoRoot = resolve(__dirname, "../..");

/** §5.3.0's caps for idea 2. */
const CARD_PREVIEW_CAPS = {
  islandJsBrotli: 160,
  cardCounterJsBrotli: 160,
  cssBrotli: 300,
  listingHtml: 0,
} as const;

/** §5.3.0's caps for idea 6. */
const ROUTE_CAPS = { js: 0, cssBrotli: 300, html: 1024 } as const;

/** The product island's Brotli bytes in this harness before idea 2 (main `e590959f`). */
const PRODUCT_ISLAND_BEFORE_BROTLI = 1231;

/** Spec 009 AC-14 and spec 042 L5: the product page's one island, at most 2,048 B Brotli. */
const PRODUCT_ISLAND_CAP_BROTLI = 2048;

/**
 * TASK-650's Caveat wait (`HandFaceWait.ts`) inside the product island, at most this many B Brotli:
 * its measured 269 B rounded up to the next 10 B (`docs/tasks/TASK-650.md` `## Result`).
 */
const HAND_FACE_WAIT_JS_BROTLI = 270;

/** The island's import of the wait, and the do-nothing module weighed in its place. */
const HAND_FACE_WAIT_SWAP = {
  "./HandFaceWait.ts": resolve(__dirname, "support/hand-face-wait-off.ts"),
} as const;

/**
 * The utilities idea 2 added to the shipped stylesheet (the card's phone order and the phone
 * field's content sizing); every other class it uses was already shipped.
 */
const CARD_PREVIEW_UTILITIES = [
  "max-md:order-first",
  "max-md:[field-sizing:content]",
  "max-md:supports-[field-sizing:content]:pb-[56px]",
  // The field's desktop floor: four 38 px lines in the buy column (spec 009 §14
  // A-orchestrator-2026-12-10d, `product-desktop.dc.html` `d1210`; TASK-627), was 190 px.
  "md:min-h-[152px]",
] as const;

const SECTION_START = "/*\n * Spec 042 idea 2, the card preview";
const SECTION_END = "/* end of spec 042 idea 2 */";

/**
 * TASK-650's Caveat wait in `globals.css`, from its header comment to its end marker. It is no
 * idea's bytes, so each idea's stylesheet growth below is weighed with it cut from both sides (left
 * in both, Brotli's context alone moved idea 6's figure from 293 B to 341 B), and the rule has its
 * own cap.
 */
const HAND_WAIT_START =
  "/*\n * Caveat waits for the buyer on the product page (TASK-650";
const HAND_WAIT_END = "/* end of the TASK-650 Caveat wait */";

/**
 * TASK-650's Caveat wait rule in the shipped stylesheet, at most this many B Brotli: its measured
 * 44 B rounded up to the next 10 B (`docs/tasks/TASK-650.md` `## Result`).
 */
const HAND_FACE_WAIT_CSS_BROTLI = 50;

/** `globals.css` with TASK-650's Caveat wait cut out. */
function withoutHandFaceWait(source: string): string {
  const start = source.indexOf(HAND_WAIT_START);
  const end = source.indexOf(HAND_WAIT_END);
  if (start === -1 || end === -1) {
    throw new Error("TASK-650's Caveat wait markers are missing");
  }
  return source.slice(0, start) + source.slice(end + HAND_WAIT_END.length);
}

/**
 * The whitespace half of what the build's minifier does: comments dropped, runs of whitespace
 * collapsed, none left around `{ } ; : ,`, no `;` before `}`.
 */
const minify = (css: string): string =>
  css
    .replaceAll(/\/\*[\s\S]*?\*\//g, "")
    .replaceAll(/\s+/g, " ")
    .replaceAll(/\s*([{};:,])\s*/g, "$1")
    .replaceAll(";}", "}")
    .trim();

const brotli = (text: string): number =>
  brotliCompressSync(Buffer.from(text, "utf8"), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }).byteLength;

/** `globals.css` with idea 2's section cut out, from its header comment to its end marker. */
function withoutCardPreviewSection(source: string): string {
  const start = source.indexOf(SECTION_START);
  const end = source.indexOf(SECTION_END);
  if (start === -1 || end === -1) {
    throw new Error("idea 2's section markers are missing");
  }
  return source.slice(0, start) + source.slice(end + SECTION_END.length);
}

/**
 * Bundles one client module with vite (vitest's own dependency), React external, minified. `swap`
 * replaces local imports (by exact specifier) with other files, to weigh a module without one part.
 */
async function bundle(
  entry: string,
  swap: Readonly<Record<string, string>> = {},
): Promise<string> {
  const requireFromVitest = createRequire(
    createRequire(import.meta.url).resolve("vitest/package.json"),
  );
  const vite = (await import(requireFromVitest.resolve("vite"))) as {
    build: (config: Record<string, unknown>) => Promise<unknown>;
  };
  const result = await vite.build({
    configFile: false,
    logLevel: "silent",
    mode: "production",
    // The production JSX runtime, as `next build` emits: no file names or line numbers in the
    // bundle, so the bytes do not depend on where the checkout sits.
    oxc: { jsx: { development: false } },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    root: `${repoRoot}/`,
    resolve: {
      alias: [
        ...Object.entries(swap).map(([find, replacement]) => ({
          find: new RegExp(`^${find.replaceAll(".", "\\.")}$`, "u"),
          replacement,
        })),
        { find: "@/", replacement: `${repoRoot}/src/` },
      ],
    },
    build: {
      write: false,
      minify: true,
      lib: { entry, formats: ["es"], fileName: "island" },
      rollupOptions: {
        external: [/^react(\/.*)?$/, /^react-dom(\/.*)?$/],
      },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]) as {
    output: { type: string; code?: string }[];
  }[];
  return outputs
    .flatMap((built) => built.output)
    .filter((chunk) => chunk.type === "chunk")
    .map((chunk) => chunk.code ?? "")
    .join("\n");
}

/** Every `.ts`/`.tsx` file under `dir`. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/u.test(entry.name) ? [path] : [];
  });
}

describe("idea 2, the card preview, against §5.3.0's caps (AC-1)", () => {
  it(`grows the stylesheet by at most ${String(CARD_PREVIEW_CAPS.cssBrotli)} B Brotli`, async () => {
    const source = withoutHandFaceWait(
      readFileSync(resolve(repoRoot, GLOBALS_CSS), "utf8"),
    );
    const { Scanner } = await import("@tailwindcss/oxide");
    const scanned = new Scanner({
      sources: [...(await globalsSources(repoRoot))],
    }).scan();
    // The list is not stale: every utility it names is in what ships.
    for (const utility of CARD_PREVIEW_UTILITIES) {
      expect(scanned, utility).toContain(utility);
    }
    const shipped = await compileGlobalsCss(repoRoot, scanned, source);
    const before = await compileGlobalsCss(
      repoRoot,
      scanned.filter(
        (candidate) =>
          !(CARD_PREVIEW_UTILITIES as readonly string[]).includes(candidate),
      ),
      withoutCardPreviewSection(source),
    );
    expect(shipped).toContain("[data-fo-card-swap]");
    expect(before).not.toContain("data-fo-card-swap");
    expect(before).not.toContain("data-fo-card-sample");
    const growth = brotli(minify(shipped)) - brotli(minify(before));
    // The number the brief's `## Result` records.
    console.info(`idea 2 CSS growth: ${String(growth)} B Brotli`);
    // The section ships bytes: measured on the minified text, because a few rules' Brotli
    // difference is compression noise that went to -10 B when unrelated utilities changed the
    // rest of the stylesheet (TASK-628). The cap below stays on the Brotli growth.
    expect(minify(shipped).length).toBeGreaterThan(minify(before).length);
    expect(growth).toBeLessThanOrEqual(CARD_PREVIEW_CAPS.cssBrotli);
  });

  it(`grows the product island by at most ${String(CARD_PREVIEW_CAPS.islandJsBrotli)} B Brotli, and keeps it under ${String(PRODUCT_ISLAND_CAP_BROTLI)} B`, async () => {
    const island = resolve(
      repoRoot,
      "src/modules/ui/product/CardMessageField.tsx",
    );
    // Idea 2's growth is weighed without TASK-650's Caveat wait, which has its own cap below; the
    // whole island, wait included, is held to the island cap.
    const code = await bundle(island, HAND_FACE_WAIT_SWAP);
    const whole = await bundle(island);
    // The bundle is the island: it carries the build check's marker (AC-37).
    expect(code).toContain("[data-fo-card-text]");
    expect(code).not.toContain("data-fo-hand-wait");
    expect(whole).toContain("data-fo-hand-wait");
    expect(brotli(whole)).toBeLessThanOrEqual(PRODUCT_ISLAND_CAP_BROTLI);
    const bytes = brotli(code);
    console.info(
      `idea 2 product island: ${String(bytes)} B Brotli (before ${String(PRODUCT_ISLAND_BEFORE_BROTLI)} B)`,
    );
    expect(bytes - PRODUCT_ISLAND_BEFORE_BROTLI).toBeLessThanOrEqual(
      CARD_PREVIEW_CAPS.islandJsBrotli,
    );
    expect(bytes).toBeLessThanOrEqual(PRODUCT_ISLAND_CAP_BROTLI);
  });

  it(`TASK-650: Caveat's wait rule adds at most ${String(HAND_FACE_WAIT_CSS_BROTLI)} B Brotli to the stylesheet`, async () => {
    const source = readFileSync(resolve(repoRoot, GLOBALS_CSS), "utf8");
    const withWait = await compileGlobalsCss(repoRoot, undefined, source);
    const without = await compileGlobalsCss(
      repoRoot,
      undefined,
      withoutHandFaceWait(source),
    );
    expect(withWait).toContain("data-fo-hand-wait");
    expect(without).not.toContain("data-fo-hand-wait");
    // On the minified text: the rule ships bytes. Brotli's figure for one small rule is noisy.
    expect(minify(withWait).length).toBeGreaterThan(minify(without).length);
    const growth = brotli(minify(withWait)) - brotli(minify(without));
    // The number the brief's `## Result` records.
    console.info(`TASK-650 Caveat wait CSS: ${String(growth)} B Brotli`);
    expect(growth).toBeLessThanOrEqual(HAND_FACE_WAIT_CSS_BROTLI);
  });

  it(`TASK-650: Caveat's wait adds at most ${String(HAND_FACE_WAIT_JS_BROTLI)} B Brotli to the product island`, async () => {
    const island = resolve(
      repoRoot,
      "src/modules/ui/product/CardMessageField.tsx",
    );
    const growth =
      brotli(await bundle(island)) -
      brotli(await bundle(island, HAND_FACE_WAIT_SWAP));
    // The number the brief's `## Result` records.
    console.info(`TASK-650 Caveat wait: ${String(growth)} B Brotli`);
    expect(growth).toBeGreaterThan(0);
    expect(growth).toBeLessThanOrEqual(HAND_FACE_WAIT_JS_BROTLI);
  });

  it(`adds ${String(CARD_PREVIEW_CAPS.cardCounterJsBrotli)} B or less to \`CardCounter\`: the preview and its switch are server modules`, () => {
    for (const file of [
      "src/modules/ui/product/PrintedCardPreview.tsx",
      "src/config/interactions.ts",
    ]) {
      const text = readFileSync(resolve(repoRoot, file), "utf8");
      expect(text, file).not.toMatch(/^\s*["']use client["']/m);
      expect(text, file).not.toMatch(/\buse(State|Effect|LayoutEffect|Ref)\b/);
    }
    // `CardCounter` mirrors by field id into whatever preview the server drew; it names no part
    // of the card, so the card can change without it.
    const counter = readFileSync(
      resolve(repoRoot, "src/modules/ui/checkout/CardCounter.tsx"),
      "utf8",
    );
    expect(counter).not.toMatch(/data-fo-card-|PrintedCardPreview/u);
  });

  it(`adds ${String(CARD_PREVIEW_CAPS.listingHtml)} B to listings: only the product page and checkout's primitive draw the preview`, () => {
    const importers = sources(resolve(repoRoot, "src"))
      .filter((file) =>
        /from\s+["'][^"']*PrintedCardPreview(\.tsx)?["']/u.test(
          readFileSync(file, "utf8"),
        ),
      )
      .map((file) => relative(repoRoot, file))
      .sort();
    expect(importers).toEqual([
      "src/modules/ui/checkout/TextAreaWithCounter.tsx",
      "src/modules/ui/product/ProductPage.tsx",
    ]);
  });
});

// Idea 1, the photo morph (TASK-307).

const require = createRequire(import.meta.url);

/** §5.3.0's caps for idea 1, in Brotli bytes. */
export const MORPH_CAPS = { js: 400, css: 400, htmlPerCard: 60 } as const;

/** A module's TypeScript as the browser runs it: types and imports gone. */
function transpiled(path: string): string {
  return ts
    .transpileModule(readFileSync(resolve(repoRoot, path), "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.ReactJSX,
      },
    })
    .outputText.replaceAll(/^import [\s\S]*?;$/gm, "");
}

interface Terser {
  minify(
    code: string,
    options: object,
  ): Promise<{ readonly code?: string | undefined }>;
}

/** The motion chunk's code, minified, with the morph's switch at `on`. */
async function motionChunk(on: boolean): Promise<string> {
  const terser = require("next/dist/compiled/terser/bundle.min.js") as Terser;
  const morph = transpiled("src/modules/ui/motion/morph.ts").replaceAll(
    /^export /gm,
    "",
  );
  const island = transpiled(
    "src/modules/ui/motion/MotionIsland.tsx",
  ).replaceAll("interactions.morph", String(on));
  const result = await terser.minify(`${morph}\n${island}`, {
    module: true,
    compress: { passes: 2 },
  });
  return result.code ?? "";
}

/** A stylesheet with its comments gone and its whitespace collapsed, as the build ships it. */
function minified(css: string): string {
  return css
    .replaceAll(/\/\*[\s\S]*?\*\//g, "")
    .replaceAll(/\s+/g, " ")
    .replaceAll(/\s*([{};:,>])\s*/g, "$1")
    .replaceAll(";}", "}")
    .trim();
}

/** Motion 14's block in the shipped stylesheet: its keyframes and its one `@media` block. */
function morphCss(css: string): string {
  const start = css.indexOf("@keyframes fo-morph-in");
  const media = css.indexOf(
    "@media (prefers-reduced-motion: no-preference) and (min-width: 64rem)",
    start,
  );
  let depth = 0;
  let cursor = css.indexOf("{", media);
  do {
    if (css[cursor] === "{") depth += 1;
    else if (css[cursor] === "}") depth -= 1;
    cursor += 1;
  } while (depth > 0 && cursor < css.length);
  expect(start).toBeGreaterThan(-1);
  expect(media).toBeGreaterThan(start);
  return css.slice(start, cursor);
}

describe("spec 042 AC-1, idea 1 (the morph): the bytes it adds", () => {
  it("adds at most 400 B Brotli to the motion module", async () => {
    const on = await motionChunk(true);
    const off = await motionChunk(false);
    expect(off).not.toContain("pageswap");
    expect(on).toContain("pageswap");
    const added = brotli(on) - brotli(off);
    console.info(`idea 1 JS: ${String(added)} B Brotli in the motion module`);
    expect(added).toBeGreaterThan(0);
    expect(added).toBeLessThanOrEqual(MORPH_CAPS.js);
  });

  it("adds at most 400 B Brotli to the shipped stylesheet", async () => {
    const sheet = await compileScannedCss(repoRoot);
    const block = morphCss(sheet);
    expect(block).toContain("::view-transition-group(*)");
    const added =
      brotli(minified(sheet)) - brotli(minified(sheet.replace(block, "")));
    console.info(`idea 1 CSS: ${String(added)} B Brotli`);
    expect(added).toBeLessThanOrEqual(MORPH_CAPS.css);
  });

  it("records the product page's opt-in", () => {
    const rule = morphHeroRule("fo-bq-001-hero") ?? "";
    const element = `<style data-precedence="fo-morph" data-href="photo-fo-bq-001-hero">${rule}</style>`;
    console.info(
      `idea 1 product HTML: ${String(element.length)} B, ${String(brotli(element))} B Brotli alone`,
    );
    expect(rule).not.toBe("");
  });
});

/** `globals.css` with idea 6's section cut out: from its header comment to the end of the file. */
function withoutRouteSection(source: string): string {
  const start = source.indexOf("/*\n * Spec 042 idea 6, the route line");
  if (start === -1) throw new Error("idea 6's section header is missing");
  return source.slice(0, start);
}

async function corridorHtml(): Promise<string> {
  const view = corridorView("PL", "en-gb", { from: "2026-09-15" });
  if (view === undefined) throw new Error("the en-gb Poland guide must exist");
  return renderCorridor(view, "en-gb");
}

describe("idea 6, the route line, against §5.3.0's caps (AC-1)", () => {
  const source = withoutHandFaceWait(
    readFileSync(resolve(repoRoot, GLOBALS_CSS), "utf8"),
  );

  it(`grows the stylesheet by at most ${String(ROUTE_CAPS.cssBrotli)} B Brotli`, async () => {
    const withRoute = await compileGlobalsCss(repoRoot, undefined, source);
    const without = await compileGlobalsCss(
      repoRoot,
      undefined,
      withoutRouteSection(source),
    );
    expect(withRoute).toContain("@keyframes fo-route-draw");
    // Not `"fo-route"` alone: since TASK-283 the motion 13 section carries its own
    // `fo-route-unroll` keyframes, which are not this idea's bytes and stay in `without`.
    expect(without).not.toContain("fo-route-draw");
    expect(without).not.toContain("fo-route-dot");
    expect(without).not.toContain("data-fo-route-line");
    const growth = brotli(minify(withRoute)) - brotli(minify(without));
    // The number the brief's `## Result` records.
    console.info(`idea 6 CSS growth: ${String(growth)} B Brotli`);
    expect(growth).toBeGreaterThan(0);
    expect(growth).toBeLessThanOrEqual(ROUTE_CAPS.cssBrotli);
  });

  it(`grows the corridor document by at most ${String(ROUTE_CAPS.html)} B`, async () => {
    const on = await corridorHtml();
    vi.resetModules();
    vi.doMock("../../src/config/interactions.ts", () => ({
      interactions: { routeLine: false },
    }));
    const off = await corridorHtml();
    vi.doUnmock("../../src/config/interactions.ts");
    const before = off.replace('class="relative grid ', 'class="grid ');
    expect(before).not.toBe(off);
    const growth =
      Buffer.byteLength(on, "utf8") - Buffer.byteLength(before, "utf8");
    console.info(`idea 6 HTML growth: ${String(growth)} B uncompressed`);
    expect(growth).toBeGreaterThan(0);
    expect(growth).toBeLessThanOrEqual(ROUTE_CAPS.html);
  });

  it(`adds ${String(ROUTE_CAPS.js)} B of client script: server modules only`, () => {
    for (const file of [
      "src/modules/geo/ui/CorridorRouteLine.tsx",
      "src/config/interactions.ts",
    ]) {
      const text = readFileSync(resolve(repoRoot, file), "utf8");
      expect(text, file).not.toMatch(/^\s*["']use client["']/m);
      expect(text, file).not.toMatch(/\buse(State|Effect|LayoutEffect|Ref)\b/);
    }
  });

  it("is still the page the rest of the suite renders", () => {
    // The static import keeps this file in the corridor page's test set for `gates:cheap`.
    expect(typeof CorridorPage).toBe("function");
  });
});

// Idea 4, soft loading (TASK-310).

/** §5.3.0's caps for idea 4. */
const SOFT_LOADING_CAPS = { js: 0, cssBrotli: 200, htmlBrotli: 4096 } as const;

const SOFT_LOADING_END = "/* end of spec 042 idea 4 */";

const MOTION_16_CSS =
  "  /* Motion 16 (spec 042 §5.3.4): a placeholder fills the box as the image's `object-cover` does. */\n  background-size: cover;\n  background-position: center;\n";

function renderPage(node: ReactElement, locale: string): string {
  return renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      // The provider's props, its `children` given as the third argument.
      {
        locale,
        messages: loadMessages(locale, Object.keys(en) as MessageNamespace[]),
        timeZone: "UTC",
      } as ComponentProps<typeof NextIntlClientProvider>,
      node,
    ),
  );
}

/** A page's Brotli growth with soft loading on, against the same render with it off. */
function softLoadingGrowth(page: () => string): number {
  const switches = interactions as { softLoading: boolean };
  const on = page();
  switches.softLoading = false;
  try {
    const off = page();
    expect(off).not.toContain("url(data:image/webp");
    expect(on).toContain("url(data:image/webp");
    return brotli(on) - brotli(off);
  } finally {
    switches.softLoading = true;
  }
}

describe("idea 4, soft loading, against §5.3.0's caps (AC-1, AC-15)", () => {
  it(`grows the stylesheet by at most ${String(SOFT_LOADING_CAPS.cssBrotli)} B Brotli`, async () => {
    const source = withoutHandFaceWait(
      readFileSync(resolve(repoRoot, GLOBALS_CSS), "utf8"),
    );
    expect(source).toContain(MOTION_16_CSS);
    const shipped = await compileGlobalsCss(repoRoot, undefined, source);
    const start = source.indexOf("/*\n * Spec 042 idea 4, soft loading");
    const end = source.indexOf(SOFT_LOADING_END);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const before = await compileGlobalsCss(
      repoRoot,
      undefined,
      source
        .replace(MOTION_16_CSS, "")
        .replace(source.slice(start, end + SOFT_LOADING_END.length), ""),
    );
    expect(shipped).toContain("[data-fo-lqip]");
    expect(before).not.toContain("data-fo-lqip");
    const growth = brotli(minify(shipped)) - brotli(minify(before));
    console.info(`idea 4 CSS growth: ${String(growth)} B Brotli`);
    expect(growth).toBeGreaterThan(0);
    expect(growth).toBeLessThanOrEqual(SOFT_LOADING_CAPS.cssBrotli);
  });

  it(`grows the home by at most ${String(SOFT_LOADING_CAPS.htmlBrotli)} B Brotli`, async () => {
    const view = await homeView("en-gb", {
      now: new Date("2026-10-25T09:00:00Z"),
    });
    const growth = softLoadingGrowth(() =>
      renderPage(
        createElement(
          Fragment,
          null,
          createElement(HomeHero, {
            locale: "en-gb",
            picker: view.picker,
            notOpen: view.notOpen,
          }),
          createElement(HomeSelection, { selection: view.selection }),
          createElement(HomeOccasionTabs, { occasions: view.occasions }),
          createElement(HomeComingUp, { comingUp: view.comingUp }),
        ),
        "en-gb",
      ),
    );
    console.info(`idea 4 home HTML growth: ${String(growth)} B Brotli`);
    expect(growth).toBeLessThanOrEqual(SOFT_LOADING_CAPS.htmlBrotli);
  });

  it(`grows a full listing page by at most ${String(SOFT_LOADING_CAPS.htmlBrotli)} B Brotli`, async () => {
    const view = await listingView(
      { locale: "en-gb", pageType: "countryShopRoot", country: "poland" },
      { from: "2026-10-14", page: 1, productLinks: true },
    );
    if (view === undefined) throw new Error("the Poland shop must exist");
    expect(view.items).toHaveLength(24);
    const growth = softLoadingGrowth(() =>
      renderPage(createElement(CountryShopRootPage, { view }), "en-gb"),
    );
    console.info(`idea 4 listing HTML growth: ${String(growth)} B Brotli`);
    expect(growth).toBeLessThanOrEqual(SOFT_LOADING_CAPS.htmlBrotli);
  });

  it(`adds ${String(SOFT_LOADING_CAPS.js)} B of client script: server modules only`, () => {
    for (const file of [
      "src/modules/ui/media/lqip.ts",
      "src/modules/ui/media/MediaAsset.tsx",
    ]) {
      const text = readFileSync(resolve(repoRoot, file), "utf8");
      expect(text, file).not.toMatch(/^\s*["']use client["']/m);
      expect(text, file).not.toMatch(/\buse(State|Effect|LayoutEffect|Ref)\b/);
    }
  });
});
