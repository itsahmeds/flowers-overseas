/**
 * QA-20 of `docs/audits/qa-2026-12-08.md` (TASK-536): the basket, checkout, confirmation,
 * tracking, link-ended and plan-cancel pages carried the 500 boundary's meta description ("The page
 * could not be loaded. Nothing you were doing was lost."), because their metadata left the key out
 * and Next merges a page's metadata over the `[locale]` layout's key by key.
 *
 * Each page's metadata now resets the key (`description: null`), so the merged head has none.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Metadata } from "next";
import { describe, expect, it } from "vitest";

import en from "../../messages/en.json" with { type: "json" };
import {
  transactionalMetadata,
  unlistedPageMetadata,
} from "../../src/modules/seo";

const ROOT = join(import.meta.dirname, "../..");
const LOCALE = join(ROOT, "src/app/[locale]");

/** The layout's default pair (`src/app/[locale]/layout.tsx`), as `en` resolves it. */
const LAYOUT_DEFAULT: Metadata = {
  title: en.meta.error.title,
  description: en.meta.error.description,
};

/** Next's merge for the `description` key: the page's value when it sets the key, else the layout's. */
function mergedDescription(layout: Metadata, page: Metadata): unknown {
  return "description" in page
    ? (page.description ?? null)
    : layout.description;
}

/** The QA-20 routes and the helper each must build its head with. */
const ROUTES = [
  ["(checkout)/basket/page.tsx", 'transactionalMetadata("basket"'],
  ["(checkout)/basket/link-ended/page.tsx", 'transactionalMetadata("basket"'],
  ["(checkout)/checkout/page.tsx", "unlistedPageMetadata("],
  ["(checkout)/checkout/done/page.tsx", "unlistedPageMetadata("],
  ["(track)/track/page.tsx", 'transactionalMetadata("trackOrder"'],
  ["(track)/plan/cancel/page.tsx", 'transactionalMetadata("planCancel"'],
] as const;

describe("QA-20: transactional pages carry no error-page description", () => {
  it("both helpers reset the layout's description, so the merged head has none", () => {
    for (const page of [
      transactionalMetadata("basket", "Your basket"),
      unlistedPageMetadata("Checkout"),
    ]) {
      expect(page.description).toBeNull();
      expect(mergedDescription(LAYOUT_DEFAULT, page)).toBeNull();
    }
  });

  it("every QA-20 route builds its metadata with one of the two helpers", () => {
    for (const [file, call] of ROUTES) {
      const source = readFileSync(join(LOCALE, file), "utf8");
      expect(source, file).toContain(call);
      expect(source, file).not.toMatch(/return \{ title:/u);
    }
  });
});
