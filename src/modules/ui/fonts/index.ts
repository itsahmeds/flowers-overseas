/**
 * The self-hosted page faces (spec 004 §2 "Font", §14 A21 clause 3; TASK-045, TASK-175).
 *
 * **Fraunces** (display: roman 400, italic 300) and **Alegreya Sans** (body: 400, 700), each split
 * into a Latin and a Latin-Ext file with a matching `unicode-range`, all committed under this
 * directory by `pnpm fonts:build` (`scripts/fonts/build-fonts.ts`) and served through
 * `next/font/local`: no page ever requests `fonts.googleapis.com` or `fonts.gstatic.com`
 * (ADR-0016's `font-src 'self'`). Caveat, the third family, is the product page's alone and lives
 * in `./hand.ts` so that no other page's module graph contains it.
 *
 * **Why two `localFont()` calls per family.** `next/font/local` writes one set of `declarations`
 * for every `@font-face` of a call, so a `unicode-range` per subset needs a call per subset. Each
 * call becomes its own CSS family, and the theme stacks them **Latin-Ext first**
 * (`--font-body: var(--font-alegreya-ext), var(--font-alegreya)` in `src/app/globals.css`): the
 * Latin-Ext family's faces cover none of the Latin code points, so the browser falls through to
 * the Latin family for every ASCII letter and reaches the Latin-Ext file only for a character such
 * as `ș`, which no launch locale renders, so no page downloads the file. The Polish letters
 * (`ą ć ę ł ń ś ź ż` and capitals; `ó` is Latin-1) ride in the **Latin** files since spec 004 §14
 * A-orchestrator-2026-10-23, so a `pl` header renders from the preloaded Alegreya Sans files on the
 * same timing as an English one and shifts nothing (AC-58, AC-59). The Latin family's variable
 * carries the metric-matched fallback (`adjustFontFallback`) and the named fallbacks, so the stack
 * ends in the right order.
 *
 * **Matched fallback metrics on Linux too.** `adjustFontFallback` writes one metric-matched face
 * over `local("Arial")` / `local("Times New Roman")`, which a Linux machine (the CI runners
 * included) does not have; there the swap fell back to an unmatched system face and a late
 * Fraunces moved the masthead and the hero card (CLS 0.000156 in CI, where AC-7 and AC-28 require
 * 0). The first named fallback of each Latin call is therefore a second metric-matched face,
 * declared in `src/app/globals.css` over the metric-compatible clones Liberation Sans / Arimo and
 * Liberation Serif / Tinos, with the overrides Next computes for the first. The unit case "the
 * metric-matched Linux fallback faces" (`tests/unit/fonts.test.ts`) recomputes those overrides
 * from the committed 400 Latin files with Next's own function and checks that each Latin call
 * below names its face first, so the stylesheet and this file cannot drift apart.
 *
 * **Preloads (A21 clause 3: at most two, never the italic, the Latin-Ext files or Caveat).**
 * `next/font` preloads every file of a call or none of them, and a weight cannot move to a second
 * family without breaking font matching (a family holding only a 400 face renders bold text as a
 * synthesised 400). So the Alegreya Sans **Latin** call — 400 and 700 — is the one preloaded call:
 * two files, 20,124 B against the 50 KB preload budget. Fraunces is preloaded nowhere: A21 permits
 * its Latin roman "only on a page whose LCP element is display-face text", and a layout cannot know
 * that for every page under it. The 700 in the second preload slot is recorded in
 * `docs/tasks/TASK-175.md` under Escalations.
 *
 * Every `localFont()` argument is a literal because Next reads them at compile time; the two
 * `unicode-range` strings are pinned to `unicodeRange()` of the build script by
 * `tests/unit/fonts.test.ts`, so the CSS and the file contents cannot drift apart.
 */
import localFont from "next/font/local";

/** Fraunces, Latin: roman 400 and italic 300, `opsz` 144, `SOFT` 100. `--font-fraunces`. */
export const displayFont = localFont({
  src: [
    { path: "./fraunces-400-latin.woff2", weight: "400", style: "normal" },
    {
      path: "./fraunces-300-italic-latin.woff2",
      weight: "300",
      style: "italic",
    },
  ],
  variable: "--font-fraunces",
  display: "swap",
  preload: false,
  fallback: [
    "Fraunces Fallback Liberation",
    "Iowan Old Style",
    "Georgia",
    "serif",
  ],
  adjustFontFallback: "Times New Roman",
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0104-0107, U+0118-0119, U+0131, U+0141-0144, U+0152-0153, U+015A-015B, U+0179-017C, U+2000-206F, U+20AC, U+2122, U+2190-2193, U+2212",
    },
  ],
});

/** Fraunces, Latin-Ext. `--font-fraunces-ext`; first in the display stack. */
export const displayFontExt = localFont({
  src: [
    { path: "./fraunces-400-latin-ext.woff2", weight: "400", style: "normal" },
    {
      path: "./fraunces-300-italic-latin-ext.woff2",
      weight: "300",
      style: "italic",
    },
  ],
  variable: "--font-fraunces-ext",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-0103, U+0108-0117, U+011A-0130, U+0132-0140, U+0145-0151, U+0154-0159, U+015C-0178, U+017D-024F, U+1E00-1EFF, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

/**
 * Fraunces 300 italic, the heading phrase's file (spec 004 AC-24's margin; TASK-429). Only the
 * alphabet, the German and Polish letters and a phrase's punctuation (`EM_REPERTOIRE` in
 * `scripts/fonts/build-fonts.ts`): 11.2 KB against the Latin italic's 17.5 KB. Its family holds no
 * roman face, so it is named only by the italic stack (`--font-display-em`, between the Latin-Ext
 * and the Latin families), never by `--font-display`: there roman text would match its italic face.
 * A character outside its range falls through to the Latin italic, unchanged. Never preloaded
 * (A21 clause 3: "never preload the italic"). `--font-fraunces-em`.
 */
export const displayEmFont = localFont({
  src: [
    {
      path: "./fraunces-300-italic-em.woff2",
      weight: "300",
      style: "italic",
    },
  ],
  variable: "--font-fraunces-em",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0020-0021, U+0027, U+002C-002E, U+003F, U+0041-005A, U+0061-007A, U+00C4, U+00D3, U+00D6, U+00DC, U+00DF, U+00E4, U+00F3, U+00F6, U+00FC, U+0104-0107, U+0118-0119, U+0141-0144, U+015A-015B, U+0179-017C, U+2013, U+2019, U+2026",
    },
  ],
});

/** Alegreya Sans, Latin: 400 and 700. The one preloaded call. `--font-alegreya`. */
export const bodyFont = localFont({
  src: [
    { path: "./alegreya-sans-400-latin.woff2", weight: "400", style: "normal" },
    { path: "./alegreya-sans-700-latin.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-alegreya",
  display: "swap",
  preload: true,
  fallback: [
    "Alegreya Sans Fallback Liberation",
    "Gill Sans",
    "Segoe UI",
    "system-ui",
    "sans-serif",
  ],
  adjustFontFallback: "Arial",
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0104-0107, U+0118-0119, U+0131, U+0141-0144, U+0152-0153, U+015A-015B, U+0179-017C, U+2000-206F, U+20AC, U+2122, U+2190-2193, U+2212",
    },
  ],
});

/** Alegreya Sans, Latin-Ext. `--font-alegreya-ext`; first in the body stack. */
export const bodyFontExt = localFont({
  src: [
    {
      path: "./alegreya-sans-400-latin-ext.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "./alegreya-sans-700-latin-ext.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-alegreya-ext",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-0103, U+0108-0117, U+011A-0130, U+0132-0140, U+0145-0151, U+0154-0159, U+015C-0178, U+017D-024F, U+1E00-1EFF, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

/**
 * The `className` every document's `<html>` carries: the page-face variables in scope.
 *
 * A single string so no layout has to remember the set, and so adding a face is one edit here.
 *
 * Each face is read as possibly absent. `next/font` is compiled only in the page graph; a route
 * handler that reaches this file through the `ui` barrel (via `catalog` or `geo`: `/api/health`,
 * `POST /api/checkout/start`) evaluates `localFont()` as a plain call, which under `next dev`
 * returns `undefined`, and reading `.variable` from it failed every such request at load. A route
 * handler renders no document, so the string it gets is never used; a page always gets all four.
 * `tests/unit/fonts-outside-pages.test.ts` loads this file with `localFont()` returning nothing.
 */
const faces: readonly (typeof displayFont | undefined)[] = [
  displayFont,
  displayFontExt,
  displayEmFont,
  bodyFont,
  bodyFontExt,
];
export const fontVariables = faces
  .map((face) => face?.variable)
  .filter((variable): variable is string => variable !== undefined)
  .join(" ");
