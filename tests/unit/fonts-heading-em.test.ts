/**
 * The heading phrase's own italic file (spec 004 AC-24's margin, §14 A21 clause 3; TASK-429).
 *
 * The one italic phrase a heading carries is Fraunces 300 italic. The Latin italic file holds the
 * whole repertoire (17.5 KB) and lands before the first paint of every page whose heading has a
 * phrase, so a smaller file with only the letters such a phrase is written in comes first in the
 * italic stack (`--font-display-em`). Its glyphs are the Latin file's own, cut from the same
 * instance, so the phrase looks the same; a character it lacks falls through to the Latin file,
 * which is unchanged. These cases pin the repertoire, the file, the call and the stack, and check
 * that every phrase the four launch catalogues and the content pages mark renders from it alone.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  EM_REPERTOIRE,
  EM_SUBSET,
  FACES,
  FONT_DIR,
  fontFile,
  readManifest,
  subsetOf,
  subsetsOf,
  unicodeRange,
} from "../../scripts/fonts/build-fonts.ts";

const repoRoot = resolve(import.meta.dirname, "../..");
const manifest = readManifest(repoRoot);
const LOCALES = ["en", "en-gb", "de", "pl"] as const;

const italic = FACES.find((face) => face.style === "italic");
const EM_FILE = "fraunces-300-italic-em.woff2";

interface FontFile {
  hasGlyphForCodePoint(codePoint: number): boolean;
  readonly numGlyphs: number;
}
const nextRequire = createRequire(resolve(repoRoot, "package.json"));
const fontkitModule = nextRequire(
  "next/dist/compiled/@next/font/dist/fontkit",
) as {
  default: ((buffer: Buffer) => FontFile) & {
    default?: (buffer: Buffer) => FontFile;
  };
};
const fontFromBuffer = fontkitModule.default.default ?? fontkitModule.default;

function readFont(file: string): FontFile {
  return fontFromBuffer(readFileSync(resolve(repoRoot, FONT_DIR, file)));
}

/** Every phrase a heading marks: `<em>` in a catalogue, `*…*` in a content page. */
function headingPhrases(): string[] {
  const phrases: string[] = [];
  for (const locale of LOCALES) {
    const catalogue = readFileSync(
      resolve(repoRoot, `messages/${locale}.json`),
      "utf8",
    );
    for (const match of catalogue.matchAll(/<em>(.*?)<\/em>/gu)) {
      phrases.push(match[1] ?? "");
    }
    const pages = resolve(repoRoot, `content/pages/${locale}`);
    for (const page of readdirSync(pages).filter((f) => f.endsWith(".md"))) {
      const text = readFileSync(resolve(pages, page), "utf8");
      for (const match of text.matchAll(/(?<!\*)\*([^*\n]+)\*(?!\*)/gu)) {
        phrases.push(match[1] ?? "");
      }
    }
  }
  return phrases;
}

/** The body of a CSS block that opens with `opener`, up to its closing brace. */
function cssBlock(css: string, opener: string): string {
  const start = css.indexOf(opener);
  expect(start, opener).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start));
}

describe("the heading phrase's italic file (TASK-429)", () => {
  it("holds the alphabet, the German and Polish letters and the phrase punctuation, and nothing else", () => {
    expect(EM_REPERTOIRE).toBe(
      "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜäöüßĄąĆćĘęŁłŃńÓóŚśŹźŻż .,!?'’-–…",
    );
  });

  it("takes every character from the Latin italic file, whose range it narrows", () => {
    for (const character of EM_REPERTOIRE) {
      expect(subsetOf(character), character).toBe("latin");
    }
    expect(unicodeRange(EM_SUBSET)).toBe(
      "U+0020-0021, U+0027, U+002C-002E, U+003F, U+0041-005A, U+0061-007A, U+00C4, U+00D3, U+00D6, U+00DC, U+00DF, U+00E4, U+00F3, U+00F6, U+00FC, U+0104-0107, U+0118-0119, U+0141-0144, U+015A-015B, U+0179-017C, U+2013, U+2019, U+2026",
    );
  });

  it("is cut for the italic face alone, after its Latin and Latin-Ext files", () => {
    expect(italic).toBeDefined();
    for (const face of FACES) {
      expect(subsetsOf(face), face.stem).toEqual(
        face === italic
          ? ["latin", "latin-ext", EM_SUBSET]
          : ["latin", "latin-ext"],
      );
    }
    expect(fontFile({ stem: italic?.stem ?? "" }, EM_SUBSET)).toBe(EM_FILE);
  });

  it("is committed with its range, its role and its real size in the manifest", () => {
    const entry = manifest.faces.find((face) => face.file === EM_FILE);
    expect(entry).toMatchObject({
      family: "Fraunces",
      weight: 300,
      style: "italic",
      subset: EM_SUBSET,
      role: "display-em",
      unicodeRange: unicodeRange(EM_SUBSET),
      bytes: statSync(resolve(repoRoot, FONT_DIR, EM_FILE)).size,
    });
  });

  it("carries a glyph for every repertoire character and none beyond it, and weighs less than the Latin italic", () => {
    const em = readFont(EM_FILE);
    const missing = [...EM_REPERTOIRE].filter(
      (character) => !em.hasGlyphForCodePoint(character.codePointAt(0) ?? 0),
    );
    expect(missing).toEqual([]);
    for (const character of "0123456789€£“”„—ÉéÇç") {
      expect(em.hasGlyphForCodePoint(character.codePointAt(0) ?? 0)).toBe(
        false,
      );
    }
    const latin = manifest.faces.find(
      (face) => face.file === "fraunces-300-italic-latin.woff2",
    );
    const own = manifest.faces.find((face) => face.file === EM_FILE);
    expect(own?.bytes ?? Infinity).toBeLessThan(latin?.bytes ?? 0);
  });

  it("covers every phrase a heading marks in the en, en-gb, de and pl catalogues and content pages", () => {
    const phrases = headingPhrases();
    expect(phrases.length).toBeGreaterThan(50);
    const outside = new Set(
      phrases.flatMap((phrase) =>
        [...phrase].filter((character) => !EM_REPERTOIRE.includes(character)),
      ),
    );
    expect([...outside]).toEqual([]);
  });

  it("is served by its own next/font call, italic 300, never preloaded, with its own range", () => {
    const code = readFileSync(
      resolve(repoRoot, "src/modules/ui/fonts/index.ts"),
      "utf8",
    ).replaceAll(/\/\*[\s\S]*?\*\//g, "");
    const calls = code
      .split("localFont({")
      .slice(1)
      .filter((call) => call.includes(`"./${EM_FILE}"`));
    expect(calls).toHaveLength(1);
    const call = calls[0] ?? "";
    expect(call).toContain('weight: "300"');
    expect(call).toContain('style: "italic"');
    expect(call).toContain('variable: "--font-fraunces-em"');
    expect(call).toContain("preload: false");
    expect(call).toContain('display: "swap"');
    expect(call).not.toContain("-latin");
    expect(/prop: "unicode-range",\s*value:\s*"([^"]+)"/.exec(call)?.[1]).toBe(
      unicodeRange(EM_SUBSET),
    );
    expect(code).toMatch(/displayEmFont,\n\s*bodyFont,/);
  });

  it("comes before the Latin family in the italic stack, which the heading phrase and display-em use", () => {
    const css = readFileSync(resolve(repoRoot, "src/app/globals.css"), "utf8");
    expect(/--font-display-em:\s*([^;]+);/u.exec(css)?.[1]).toBe(
      "var(--font-fraunces-ext), var(--font-fraunces-em), var(--font-fraunces)",
    );
    expect(cssBlock(css, "  & em {")).toContain(
      "font-family: var(--font-display-em);",
    );
    expect(cssBlock(css, "@utility display-em {")).toContain(
      "font-family: var(--font-display-em);",
    );
    // The roman stack never names the italic-only family: roman text would match its italic face.
    expect(css).toContain(
      "--font-display: var(--font-fraunces-ext), var(--font-fraunces);",
    );
  });
});
