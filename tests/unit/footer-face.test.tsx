/**
 * The footer sign-off's face waits for hydration (spec 004 AC-24's margin; TASK-429).
 *
 * Three things must hold together for the 17.8 KB Fraunces 300 italic file to stay out of the
 * first paint of a page whose only italic is the sign-off, and for the sign-off to look as it did
 * once the page has hydrated:
 *
 *  - the stylesheet draws the sign-off, while `<html>` carries the hold, from faces that need no
 *    request (the two metric-matched italic `local()` faces it declares), and only with scripting
 *    on;
 *  - the localised layout renders the hold on `<html>` and mounts the release;
 *  - the release removes the hold once React has hydrated.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  FOOTER_FACE_ATTRIBUTE,
  FOOTER_FACE_DEFERRED,
  footerFaceDocumentAttributes,
} from "../../src/modules/ui/deferred/footerFace.ts";
import { compileGlobalsCss } from "./support/tailwind.ts";

const repoRoot = resolve(import.meta.dirname, "../..");

/** The `font-family` the stylesheet gives the sign-off while the hold is on. */
async function heldStack(): Promise<{ media: string; families: string[] }> {
  const css = await compileGlobalsCss(repoRoot, []);
  const selector = `html[${FOOTER_FACE_ATTRIBUTE}="${FOOTER_FACE_DEFERRED}"] [data-fo-footer-signoff]`;
  const at = css.indexOf(selector);
  expect(at, "the hold's rule is in the compiled stylesheet").toBeGreaterThan(
    0,
  );
  const media = css.slice(css.lastIndexOf("@media", at), at);
  const body = css.slice(at, css.indexOf("}", at));
  const value = /font-family:\s*([^;}]+)/.exec(body)?.[1] ?? "";
  return {
    media,
    families: value.split(",").map((family) => family.trim().replace(/"/g, "")),
  };
}

/** Every `@font-face` the stylesheet declares for `family` in italic, with its `src`. */
function italicFaceSources(css: string, family: string): string[] {
  return [...css.matchAll(/@font-face\s*{([^}]*)}/g)]
    .map((match) => match[1] ?? "")
    .filter(
      (face) =>
        face.includes(`font-family: "${family}"`) &&
        face.includes("font-style: italic"),
    )
    .map((face) => /src:\s*([^;]+)/.exec(face)?.[1] ?? "");
}

describe("the stylesheet holds the sign-off in faces that need no request", () => {
  it("applies only with scripting on, so a page without scripts draws Fraunces at once", async () => {
    const { media } = await heldStack();
    expect(media.replace(/\s+/g, " ")).toContain("@media (scripting: enabled)");
  });

  it("names no web font: the two matched italic faces first, then the display stack's tail", async () => {
    const { families } = await heldStack();
    expect(families).toEqual([
      "displayFont Fallback",
      "Fraunces Fallback Liberation",
      "Iowan Old Style",
      "Georgia",
      "serif",
    ]);
  });

  it("declares both leading families as italic faces over local fonts only", async () => {
    const css = readFileSync(resolve(repoRoot, "src/app/globals.css"), "utf8");
    for (const family of [
      "displayFont Fallback",
      "Fraunces Fallback Liberation",
    ]) {
      const sources = italicFaceSources(css, family);
      expect(sources, family).toHaveLength(1);
      expect(sources[0], family).not.toContain("url(");
      expect(sources[0], family).toMatch(/^local\(/);
    }
  });
});

describe("the localised layout holds and releases", () => {
  const layout = readFileSync(
    resolve(repoRoot, "src/app/[locale]/layout.tsx"),
    "utf8",
  );

  it("renders the hold on <html>", () => {
    expect(footerFaceDocumentAttributes()).toEqual({
      "data-fo-footer-face": "deferred",
    });
    const html = layout.slice(
      layout.indexOf("<html"),
      layout.indexOf("<head>"),
    );
    expect(html).toContain("{...footerFaceDocumentAttributes()}");
  });

  it("mounts the release in <body>", () => {
    const body = layout.slice(
      layout.indexOf("<body"),
      layout.indexOf("</body>"),
    );
    expect(body).toContain("<FooterFaceRelease />");
  });
});

describe("FooterFaceRelease", () => {
  afterEach(() => {
    vi.doUnmock("react");
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it("removes the hold in an effect, i.e. after the hydrating commit", async () => {
    const effects: (() => void)[] = [];
    vi.doMock("react", async (importOriginal) => ({
      ...(await importOriginal<typeof import("react")>()),
      useEffect: (effect: () => void) => {
        effects.push(effect);
      },
    }));
    const removeAttribute = vi.fn();
    vi.stubGlobal("document", { documentElement: { removeAttribute } });

    const { FooterFaceRelease } =
      await import("../../src/modules/ui/deferred/FooterFaceRelease.tsx");
    expect(FooterFaceRelease()).toBeNull();
    expect(removeAttribute).not.toHaveBeenCalled();

    expect(effects).toHaveLength(1);
    effects[0]?.();
    expect(removeAttribute).toHaveBeenCalledExactlyOnceWith(
      "data-fo-footer-face",
    );
  });
});
