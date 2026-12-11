/**
 * Caveat waits for the buyer on the product page (TASK-650, finding LH-4; `docs/decisions/
 * 2026-12-11-product-lcp-fonts-photo.md`; spec 004 §14 A21 clause 3: Caveat is never preloaded).
 *
 *  - **The mark.** `PrintedCardPreview` draws the product page's card (the one with a sample) with
 *    `data-fo-hand-wait`, the attribute the island removes; checkout's card (no sample, no such
 *    island) carries none, so it stays in Caveat from the first paint. Red with the mark dropped
 *    or put on every card.
 *  - **The rule.** The shipped stylesheet sets a waiting card's `--font-hand` to local faces only,
 *    inside `@media (scripting: enabled)` alone, so with scripts off the card is in Caveat as
 *    before. Red with the query removed (no-script buyers would never see Caveat), with a Caveat
 *    variable left in the stack (the first paint would fetch it), or with the selector renamed
 *    away from the island's literal.
 *
 * The island's half (the card within `HAND_FACE_LEAD` of the viewport, or the field focused, lets
 * Caveat in) is `tests/unit/card-preview-mirror.test.ts`; the browser half (a phone's first paint
 * fetches no Caveat file, and the swap moves nothing) is `tests/e2e/product-card-preview.spec.ts`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HAND_FACE_WAIT } from "../../src/modules/ui/product/HandFaceWait.ts";
import { PrintedCardPreview } from "../../src/modules/ui/product/PrintedCardPreview.tsx";

import { cssRules } from "./support/css-rules.ts";
import { compileScannedCss } from "./support/tailwind.ts";

const repoRoot = resolve(import.meta.dirname, "../..");
const shipped = await compileScannedCss(repoRoot);

const CAPTION = "Printed on our card · included";
const SAMPLE = "Your message, printed on our card and tucked into the bouquet.";

/** The opening tag of the rendered `<figure>`. */
function figureTag(html: string): string {
  return /<figure[^>]*>/u.exec(html)?.[0] ?? "";
}

describe("the product page's card waits for Caveat; checkout's does not (TASK-650)", () => {
  it("names the island's attribute, the one the preview and the stylesheet carry", () => {
    expect(HAND_FACE_WAIT).toBe("data-fo-hand-wait");
    const read = (file: string): string =>
      readFileSync(resolve(repoRoot, file), "utf8");
    expect(read("src/modules/ui/product/PrintedCardPreview.tsx")).toContain(
      `"${HAND_FACE_WAIT}": ""`,
    );
    expect(read("src/app/globals.css")).toContain(
      `[data-fo-card-preview][${HAND_FACE_WAIT}]`,
    );
  });

  it("marks the card that has a sample, and only that card", () => {
    const product = figureTag(
      renderToStaticMarkup(
        <PrintedCardPreview
          caption={CAPTION}
          messageFieldId="pdp-card-message"
          sample={SAMPLE}
        />,
      ),
    );
    const checkout = figureTag(
      renderToStaticMarkup(
        <PrintedCardPreview
          caption={CAPTION}
          message="Happy birthday"
          messageFieldId="card-1"
          signatureFieldId="sign-1"
        />,
      ),
    );
    expect(product).toContain(`${HAND_FACE_WAIT}=""`);
    expect(product).toContain("data-fo-card-preview");
    expect(checkout).toContain("data-fo-card-preview");
    expect(checkout).not.toContain(HAND_FACE_WAIT);
  });
});

describe("the shipped stylesheet keeps a waiting card's lines out of Caveat while scripts run (TASK-650)", () => {
  const rules = cssRules(shipped);
  const waiting = rules.filter(
    (rule) =>
      rule.selector === `[data-fo-card-preview][${HAND_FACE_WAIT}]` &&
      rule.declarations.has("--font-hand"),
  );

  it("has one rule for the waiting card, inside `@media (scripting: enabled)` and nothing else", () => {
    expect(waiting).toHaveLength(1);
    const [rule] = waiting;
    expect(rule?.context).toHaveLength(1);
    expect(rule?.context[0]).toMatch(/^@media \(?scripting:\s*enabled\)?$/u);
    expect([...(rule?.declarations.keys() ?? [])]).toEqual(["--font-hand"]);
  });

  it("names local faces only: no Caveat variable, no Caveat face, ending in the card's own fallbacks", () => {
    const stack = waiting[0]?.declarations.get("--font-hand") ?? "";
    expect(stack).not.toMatch(/var\(|caveat|handFont/iu);
    const card = rules.find(
      (rule) =>
        rule.selector === "[data-fo-card-preview]" &&
        rule.declarations.has("--font-hand"),
    );
    const cardStack = card?.declarations.get("--font-hand") ?? "";
    // The card's stack ends in the same local faces the waiting card uses.
    expect(cardStack).toMatch(/caveat/iu);
    expect(stack).toMatch(/cursive$/u);
    for (const face of stack.split(",").map((part) => part.trim())) {
      expect(cardStack, face).toContain(face);
    }
  });
});
