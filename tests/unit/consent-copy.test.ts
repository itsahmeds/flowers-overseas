/**
 * The consent and cookie copy a visitor reads (QA-12, QA-13 of `docs/audits/qa-2026-12-08.md`;
 * TASK-535), checked over the resolved catalogues of the four launch locales.
 *
 * 1. **No em or en dash** in any message (founder rule, 2026-10-05 and 2026-10-14). The consent
 *    sheet carried three, and `de`/`pl` repeat them because `consent.*` stays byte-identical to
 *    English until a person writes it (spec 003 §14 A15 clause 4).
 * 2. **A cookie's purpose states its purpose, not its status.** Whether a cookie is set today is
 *    the register's `status` (`src/config/cookies.ts`), which the cookie page prints as "Set
 *    today" or "Planned". A purpose that also said "Not set yet, there is no sign-in" drifted
 *    from the site the day sign-in shipped; with the status in one place it cannot.
 */
import { describe, expect, it } from "vitest";

import { COOKIE_REGISTRY } from "../../src/config/cookies";
import { resolveCatalogue } from "../../src/modules/i18n/messages";

const LOCALES = ["en", "en-gb", "de", "pl"] as const;

/** Every leaf of a nested catalogue as `[dotted key, value]`. */
function leaves(node: unknown, prefix = ""): [string, string][] {
  if (typeof node === "string") return [[prefix, node]];
  if (node === null || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([key, child]) =>
    leaves(child, prefix === "" ? key : `${prefix}.${key}`),
  );
}

function valueOf(locale: string, key: string): string | undefined {
  return leaves(resolveCatalogue(locale)).find(([k]) => k === key)?.[1];
}

describe("consent copy (QA-12, QA-13)", () => {
  for (const locale of LOCALES) {
    it(`${locale}: no message carries an em or en dash`, () => {
      const dashed = leaves(resolveCatalogue(locale))
        .filter(([, value]) => /[–—]/u.test(value))
        .map(([key]) => key);
      expect(dashed).toEqual([]);
    });
  }

  it("no cookie purpose states whether the cookie is set: the register's status owns that", () => {
    const stated = COOKIE_REGISTRY.map((entry) => entry.purposeKey).filter(
      (key) => /not set yet|there is no/iu.test(valueOf("en", key) ?? ""),
    );
    expect(stated).toEqual([]);
  });

  it("the essential category names sign-in, which the register's essential rows now include", () => {
    expect(valueOf("en", "consent.essentialLocked")).toBe(
      "These keep the site working: your language, your basket, your sign-in and the security of your order. They cannot be switched off, and we use them whether or not you accept anything else.",
    );
  });
});
