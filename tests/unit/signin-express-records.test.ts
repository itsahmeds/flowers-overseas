/**
 * TASK-423 (spec 018 §14 A-founder-2026-10-25a S.8, S.11, S.12; spec 013 §14 A-founder-2026-10-25a
 * X.7, X.9; no AC id): the records for sign-in with Google and Apple and for express checkout.
 * The four RoPA rows with their controllers and bases, the Resend relay paragraph, the privacy
 * notice's three founder slots (marked in the frontmatter, so nothing placeholder-like renders),
 * and the two runbooks, indexed.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";

const repoRoot = resolve(import.meta.dirname, "../..");
const read = (path: string): string =>
  readFileSync(resolve(repoRoot, path), "utf8");

const ropa = read("docs/compliance/ropa.md");
const row = (n: number): string =>
  ropa.split("\n").find((line) => line.startsWith(`| ${String(n)} |`)) ?? "";

describe("RoPA: sign-in providers and express checkout (S.8, X.9)", () => {
  it("records Google and Apple as independent controllers, basis Art. 6(1)(b)", () => {
    expect(row(45)).toContain("**Sign in with Google**");
    expect(row(45)).toContain(
      "**Google Ireland Limited**, an **independent controller**",
    );
    expect(row(45)).toContain("`hd`");
    expect(row(46)).toContain("**Sign in with Apple**");
    expect(row(46)).toContain(
      "**Apple Distribution International Ltd**, an **independent controller**",
    );
    expect(row(46)).toContain("`is_private_email`");
    for (const n of [45, 46, 47, 48]) {
      expect(row(n), String(n)).toContain("| Art. 6(1)(b) |");
    }
  });

  it("records added emails and the express path with Link, and no recipient data to Stripe", () => {
    expect(row(47)).toContain("**Added emails on a buyer account**");
    expect(row(48)).toContain(
      "**we keep name, email, phone and country only**",
    );
    expect(row(48)).toContain("**independent controller of Link accounts**");
    expect(row(48)).toContain(
      "**No recipient data, card message or delivery address is sent to Stripe**",
    );
  });

  it("says Resend gains delivery to Apple relay addresses", () => {
    expect(ropa).toContain(
      "**Resend gains\ndelivery to Apple private relay addresses**",
    );
  });
});

const SLOTS = [
  "privacy.signIn.providers",
  "privacy.signIn.addedEmails",
  "privacy.payments.wallets",
];

describe.each(["en", "en-gb"])(
  "the privacy notice's founder slots (%s)",
  (locale) => {
    const source = read(`content/legal/${locale}/privacy.md`);
    const [, frontmatter = "", body = ""] =
      /^---\n([\s\S]*?)\n---\n([\s\S]*)$/u.exec(source) ?? [];

    it("marks each of the three slots in the frontmatter", () => {
      for (const slot of SLOTS) {
        expect(frontmatter, slot).toContain(`# [slot] ${slot}:`);
      }
    });

    it("prints no slot and drafts no text in the body, and the frontmatter still parses", () => {
      expect(body).not.toContain("[slot]");
      expect(body).not.toMatch(/Sign in with|Apple Pay|Google Pay/u);
      expect(parseYaml(frontmatter)).toMatchObject({ inForce: true });
    });
  },
);

describe("runbooks (S.11, S.12, X.7)", () => {
  it("indexes both runbooks", () => {
    const index = read("docs/runbooks/README.md");
    expect(index).toContain("| [buyer-sign-in](buyer-sign-in.md) |");
    expect(index).toContain("| [express-checkout](express-checkout.md) |");
  });

  it("gives S.11's nine founder steps, key replacement and the callback rule", () => {
    const runbook = read("docs/runbooks/buyer-sign-in.md");
    const steps = runbook
      .slice(runbook.indexOf("## Founder steps"))
      .split("\n## ")[0]
      ?.match(/^\d+\. /gmu);
    expect(steps).toEqual([
      "1. ",
      "2. ",
      "3. ",
      "4. ",
      "5. ",
      "6. ",
      "7. ",
      "8. ",
      "9. ",
    ]);
    expect(runbook).toContain("## Replacing a leaked Apple key");
    expect(runbook).toContain(
      '`starts_with(http.request.uri.path, "/api/") and not (http.request.uri.path in {"/api/auth/buyer/callback/google" "/api/auth/buyer/callback/apple"})`',
    );
  });

  it("gives the Stripe steps, the lawyer gate per locale and the off switch", () => {
    const runbook = read("docs/runbooks/express-checkout.md");
    expect(runbook).toContain(
      "add `flowersoverseas.com` and\n   `staging.flowersoverseas.com`",
    );
    expect(runbook).toContain(
      "that locale's row\n  of `checkout.express_checkout` stays **off** in production",
    );
    expect(runbook).toContain("## Switching it off");
  });
});
