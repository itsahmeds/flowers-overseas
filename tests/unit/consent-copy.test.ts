/**
 * The cookie copy a visitor reads (QA-12 of `docs/audits/qa-2026-12-08.md`; TASK-535).
 *
 * **A cookie's purpose states its purpose, not its status.** Whether a cookie is set today is the
 * register's `status` (`src/config/cookies.ts`), which the cookie page prints as "Set today" or
 * "Planned". A purpose that also said "Not set yet, there is no sign-in" drifted from the site the
 * day buyer sign-in shipped; with the status in one place it cannot. The dashes of QA-13 are
 * `i18n:check`'s body scan, whose pending list (`PENDING_DASH_KEYS`) is now empty.
 */
import { describe, expect, it } from "vitest";

import { COOKIE_REGISTRY } from "../../src/config/cookies";
import { resolveCatalogue } from "../../src/modules/i18n/messages";

/** Every leaf of a nested catalogue as `[dotted key, value]`. */
function leaves(node: unknown, prefix = ""): [string, string][] {
  if (typeof node === "string") return [[prefix, node]];
  if (node === null || typeof node !== "object") return [];
  return Object.entries(node).flatMap(([key, child]) =>
    leaves(child, prefix === "" ? key : `${prefix}.${key}`),
  );
}

const EN = new Map(leaves(resolveCatalogue("en")));

describe("cookie copy (QA-12)", () => {
  it("no cookie purpose states whether the cookie is set: the register's status owns that", () => {
    const stated = COOKIE_REGISTRY.map((entry) => entry.purposeKey).filter(
      (key) => /not set yet|there is no/iu.test(EN.get(key) ?? ""),
    );
    expect(stated).toEqual([]);
  });

  it("the purposes of the four rows that said so read as their purpose alone", () => {
    expect(
      [
        "consent.cookies.session.purpose",
        "consent.cookies.csrf.purpose",
        "consent.cookies.currency.purpose",
        "consent.cookies.basket.purpose",
      ].map((key) => EN.get(key)),
    ).toEqual([
      "Keeps you signed in to your account while you order.",
      "Stops a form you send us being forged by someone else.",
      "Remembers the currency you chose to pay in.",
      "Remembers what you put in your basket.",
    ]);
  });

  it("the essential group names sign-in, which the register's essential rows include", () => {
    expect(EN.get("consent.essentialLocked")).toBe(
      "These keep the site working: your language, your basket, your sign-in and the security of your order. They cannot be switched off, and we use them whether or not you accept anything else.",
    );
  });
});
