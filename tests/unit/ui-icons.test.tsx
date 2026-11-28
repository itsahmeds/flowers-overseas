/**
 * AC-5's mirroring intent, and the brand mark pinned to its production SVG (TASK-045).
 *
 * Two things a screenshot cannot tell you, and one it can. The screenshot half — arrow and chevron
 * flipped under `dir="rtl"`, shield and wordmark not — is the `/ar-XB` visual baseline (T-07,
 * owned with the RTL layout by TASK-054). What is asserted here is the *system*: that the
 * mirroring decision lives on the icon and is applied by `Icon`, so no call site can get it wrong,
 * and that `Mark` and `content/brand/mark.svg` cannot drift apart.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  WORDMARK_AXES,
  WORDMARK_TRACKING_EM,
} from "../../scripts/fonts/build-wordmark.ts";
import { TRADING_NAME } from "../../src/config/company.data.ts";
import {
  WORDMARK_PATH,
  WORDMARK_VIEW_BOX,
} from "../../src/modules/ui/icons/wordmark-paths.ts";
import { V2_GRID_ICONS } from "../../src/modules/ui/icons/Icon.tsx";
import { Wordmark } from "../../src/modules/ui/icons/Wordmark.tsx";

import {
  Icon,
  ICON_NAMES,
  MIRRORED_IN_RTL,
  Mark,
} from "../../src/modules/ui/index.ts";

const repoRoot = resolve(__dirname, "../..");

describe("the icon set (AC-5)", () => {
  it("draws every icon on its grid (24, or v2's 34) with a 1.6 stroke and currentColor", () => {
    // TASK-232: design system v2's icons keep the sheet's 34 unit grid; only `leaf` ships.
    expect([...V2_GRID_ICONS]).toEqual(["leaf", "camera", "lock"]);
    for (const name of ICON_NAMES) {
      const html = renderToStaticMarkup(<Icon name={name} />);
      expect(html, name).toContain(
        V2_GRID_ICONS.has(name) ? 'viewBox="0 0 34 34"' : 'viewBox="0 0 24 24"',
      );
      expect(html, name).toContain('stroke="currentColor"');
      expect(html, name).toContain('stroke-width="1.6"');
      expect(html, name).toContain('fill="none"');
    }
  });

  it("applies `mirror-in-rtl` to exactly the direction-carrying icons", () => {
    expect([...MIRRORED_IN_RTL].sort()).toEqual(["arrow-end", "chevron-end"]);
    for (const name of ICON_NAMES) {
      const html = renderToStaticMarkup(<Icon name={name} />);
      expect(html.includes("mirror-in-rtl"), name).toBe(
        MIRRORED_IN_RTL.has(name),
      );
    }
    // Two AC-5 names on the "never mirrored" side of the list.
    expect(MIRRORED_IN_RTL.has("shield-check")).toBe(false);
    expect(MIRRORED_IN_RTL.has("calendar")).toBe(false);
  });

  /**
   * The set is the canvas's, and nothing more (`/review 27` required change 2).
   *
   * Spec §3 rules out "an icon system beyond the … icons the chrome needs", so every icon must be
   * traceable to an element of the founder-approved canvas — geometry included, since a redrawn
   * icon that no longer matches the design is the same problem one step later. The two
   * direction-carrying icons are the documented exception: AC-5's `mirror-in-rtl` contract is only
   * observable if a mirrored pair exists.
   */
  it("draws only icons the approved canvas uses (spec §3)", () => {
    const canvas = ["homepage-desktop", "homepage-mobile", "identity"]
      .map((name) =>
        readFileSync(
          resolve(repoRoot, `docs/design/homepage-v1/${name}.dc.html`),
          "utf8",
        ),
      )
      .join("\n");
    // A v2 icon traces to design system v2's sheet ("Line icons, 1.6 stroke"), where it is drawn
    // on the 34 grid (TASK-232), and to nothing else.
    const v2Sheet = readFileSync(
      resolve(repoRoot, "docs/design/system/components.dc.html"),
      "utf8",
    );
    // The header's basket icon traces to the chrome boards' "Header icons" (spec 010 §14
    // A-founder-2026-10-22 D10; TASK-349), which redrew it for the Basket link, and the selector's
    // pin to the same board's `.cm-sel` (TASK-384).
    const chromeSheet = readFileSync(
      resolve(repoRoot, "docs/design/wireframes/chrome-desktop.dc.html"),
      "utf8",
    );
    // The countdown's clock traces to the product board's countdown state (spec 004 §14
    // A-founder-2026-10-24a item 10; TASK-393).
    const productSheet = readFileSync(
      resolve(repoRoot, "docs/design/wireframes/product-desktop.dc.html"),
      "utf8",
    );
    const unapproved: string[] = [];
    for (const name of ICON_NAMES) {
      if (MIRRORED_IN_RTL.has(name)) continue;
      const html = renderToStaticMarkup(<Icon name={name} />);
      // Every geometry attribute of the icon, as the canvas would have written it.
      const geometry = [
        ...html.matchAll(/\s(d|cx|cy|r|x|y|width|height|rx)="([^"]+)"/g),
      ]
        .filter((match) => !["width", "height"].includes(match[1] ?? ""))
        .map((match) => `${match[1] ?? ""}="${match[2] ?? ""}"`);
      expect(geometry.length, name).toBeGreaterThan(0);
      const source = V2_GRID_ICONS.has(name)
        ? v2Sheet
        : name === "basket" || name === "pin"
          ? chromeSheet
          : name === "clock"
            ? productSheet
            : canvas;
      if (geometry.some((attribute) => !source.includes(attribute))) {
        unapproved.push(name);
      }
    }
    expect(unapproved).toEqual([]);
  });

  it("is decorative by default and named only when asked", () => {
    const decorative = renderToStaticMarkup(<Icon name="basket" />);
    expect(decorative).toContain('aria-hidden="true"');
    expect(decorative).not.toContain("role=");
    const named = renderToStaticMarkup(<Icon name="basket" label="Basket" />);
    expect(named).toContain('role="img"');
    expect(named).toContain('aria-label="Basket"');
    expect(named).not.toContain("aria-hidden");
  });
});

describe("the brand mark (§13 Q1)", () => {
  const svg = readFileSync(resolve(repoRoot, "content/brand/mark.svg"), "utf8");
  const html = renderToStaticMarkup(<Mark />);

  it("renders the same geometry as content/brand/mark.svg", () => {
    // Every path and circle of the production asset, coordinate for coordinate.
    const geometry = [
      ...svg.matchAll(/(?:d|cx|cy|r|transform)="([^"]+)"/g),
    ].map((match) => match[1]);
    expect(geometry.length).toBeGreaterThan(10);
    for (const value of geometry) {
      expect(html, value).toContain(`"${value}"`);
    }
    expect(html).toContain('viewBox="0 0 48 48"');
  });

  it("takes its two colours from the logo tokens, while the file keeps hex for use outside the app", () => {
    // The component: the logo's own tokens (§14 A21 clause 2: `--color-logo-ink` and
    // `--color-logo-accent`, the logo exactly as it ships), so the v2 palette does not re-colour
    // it and `fo/no-raw-color` has nothing to object to.
    expect(html).toContain("var(--color-logo-accent)");
    expect(html).toContain("var(--color-logo-ink)");
    expect(html).not.toContain("var(--color-accent)");
    expect(html).not.toContain("var(--color-ink)");
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}/);
    // The file: hex equivalents, because a favicon, an email and a partner pack have no tokens.
    expect(svg).toMatch(/#[0-9a-fA-F]{6}/);
  });

  it("is never mirrored in RTL, and is decorative unless named", () => {
    expect(html).not.toContain("mirror-in-rtl");
    expect(html).toContain('aria-hidden="true"');
    expect(renderToStaticMarkup(<Mark label="Flowers Overseas" />)).toContain(
      'aria-label="Flowers Overseas"',
    );
  });
});

describe("the outlined wordmark (§14 A21 clause 3; breaker hole 2, PR 168)", () => {
  const svg = readFileSync(
    resolve(__dirname, "../../public/brand/wordmark.svg"),
    "utf8",
  );

  it("renders exactly the committed SVG's outlines and view box", () => {
    expect(/viewBox="([^"]+)"/.exec(svg)?.[1]).toBe(WORDMARK_VIEW_BOX);
    expect(/ d="([^"]+)"/.exec(svg)?.[1]).toBe(WORDMARK_PATH);
    const html = renderToStaticMarkup(<Wordmark />);
    expect(html).toContain(`viewBox="${WORDMARK_VIEW_BOX}"`);
    expect(html).toContain(`d="${WORDMARK_PATH}"`);
  });

  it("is the trading name in Newsreader 500, opsz 32, tracked 0.04em, at the shipped proportions", () => {
    // The source text and the instance the logo shipped in (`subset.json` before TASK-175).
    expect(svg).toContain(`aria-label="${TRADING_NAME}"`);
    expect(WORDMARK_AXES).toEqual({ opsz: 32, wght: 500 });
    expect(WORDMARK_TRACKING_EM).toBe(0.04);
    // 16 glyphs ("Flowers Overseas" less the space has 15 outlines, each a closed path) at a
    // 15972 × 2000 unit box: a width change of a single unit is a different logo.
    expect(WORDMARK_VIEW_BOX).toBe("0 -1470 15972 2000");
    expect(TRADING_NAME).toBe("Flowers Overseas");
  });
});
