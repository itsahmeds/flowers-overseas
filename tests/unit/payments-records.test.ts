/**
 * Spec 013 AC-36 (T-36; TASK-265): the records the PR that finishes the spec carries.
 *
 *  - the RoPA holds §8's two Stripe rows (live, test mode), row 48 points at the live row, and the
 *    DPA table names Stripe;
 *  - `src/config/cookies.ts` and the cookies page list `__stripe_mid` and `__stripe_sid` as set;
 *  - `payments.md` has every part AC-36 names, its webhook list is exactly the endpoint's
 *    subscribed types, and its Radar rules are byte-equal to spec 021's block in `fraud-review.md`;
 *  - `payment-webhook-down.md` runs the real replay command and answers `webhook.silent_24h`;
 *  - `.env.example` lists the three Stripe keys with no value.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { COOKIE_REGISTRY } from "../../src/config/cookies.ts";
import { legalDocumentView } from "../../src/modules/content/legal.ts";
import { SUBSCRIBED_STRIPE_EVENT_TYPES } from "../../src/modules/payments/stripe/events.ts";

const read = (path: string): string =>
  readFileSync(resolve(process.cwd(), path), "utf8");

/** The text between `<!-- {name}:start -->` and `<!-- {name}:end -->`, or null. */
function block(text: string, name: string): string | null {
  const match = new RegExp(
    `<!-- ${name}:start -->\\n([\\s\\S]*?)\\n<!-- ${name}:end -->`,
    "u",
  ).exec(text);
  return match?.[1] ?? null;
}

/** One RoPA row by its number. */
function ropaRow(ropa: string, n: number): string {
  return (
    ropa.split("\n").find((line) => line.startsWith(`| ${String(n)} | `)) ?? ""
  );
}

const STRIPE_COOKIES = ["__stripe_mid", "__stripe_sid"] as const;

describe("spec 013 RoPA rows (AC-36)", () => {
  const ropa = read("docs/compliance/ropa.md");

  it("row 49 is the live Stripe flow, with no recipient data sent", () => {
    const row = ropaRow(ropa, 49);
    expect(row).toContain("**Stripe, live: taking the payment**");
    expect(row).toContain(
      "**Not sent: recipient name, address or phone, the card message or any free text**",
    );
    expect(row).toContain("Art. 6(1)(f) and Recital 47 for fraud prevention");
    expect(row).toContain("`webhook_inbox.raw` 12 months");
  });

  it("row 50 is Stripe's test mode, on test keys only", () => {
    const row = ropaRow(ropa, 50);
    expect(row).toContain("**Stripe, test mode**");
    expect(row).toContain("Stripe's test cards only");
  });

  it("row 48 (express and Link) is folded into row 49, and Stripe's DPA is listed as owed", () => {
    expect(ropaRow(ropa, 48)).toContain("Part of row 49's Stripe flow");
    expect(ropaRow(ropa, 48)).not.toContain("once that row is written");
    expect(ropa).toMatch(/^\| Stripe \(rows 11, 24, 48, 49, 50\) \|/mu);
  });
});

describe("the Stripe cookies are set (AC-36)", () => {
  it.each(STRIPE_COOKIES)("%s is `set` in the register", (name) => {
    expect(COOKIE_REGISTRY.find((entry) => entry.name === name)?.status).toBe(
      "set",
    );
  });

  it("the cookies page lists both as set", () => {
    const register = legalDocumentView("cookies", "en")?.register ?? [];
    expect(
      register
        .filter((row) =>
          (STRIPE_COOKIES as readonly string[]).includes(row.name),
        )
        .map((row) => `${row.name}:${row.status}`),
    ).toEqual(["__stripe_mid:set", "__stripe_sid:set"]);
  });
});

describe("docs/runbooks/payments.md (AC-36)", () => {
  const runbook = read("docs/runbooks/payments.md");

  it.each([
    "### Keys and permissions",
    "### Webhook endpoints and types",
    "### Radar rules",
    "### Apple Pay domain",
    "### Charge recovery",
    "### Refund recovery",
    "### Dispute recovery",
    "### A dispute outside set C: stopping routing by hand",
    "### `payment.unexpected_hold`",
    "### `payment.captured_after_close`",
    "### `PAYMENT_NOT_CAPTURED`",
    "### `payment.paid_not_routed`",
  ])("has %s", (heading) => {
    expect(runbook).toContain(`\n${heading}\n`);
  });

  it("names the restricted key's four spec 013 permissions", () => {
    for (const row of [
      "| PaymentIntents | Write |",
      "| Refunds | Write |",
      "| Events | Read |",
      "| Disputes | Read |",
    ]) {
      expect(runbook).toContain(row);
    }
  });

  it("lists exactly the endpoint's subscribed webhook types", () => {
    const listed = (block(runbook, "webhook-types") ?? "")
      .split("\n")
      .map((line) => /^- `([^`]+)`$/u.exec(line)?.[1]);
    expect(listed).toEqual([...SUBSCRIBED_STRIPE_EVENT_TYPES]);
  });

  it("carries spec 021's Radar rules verbatim", () => {
    const owned = block(read("docs/runbooks/fraud-review.md"), "radar-rules");
    expect(owned).not.toBeNull();
    expect(block(runbook, "radar-rules-copy")).toBe(owned);
  });

  it("holds no en or em dash", () => {
    expect(runbook).not.toMatch(/[–—]/u);
  });
});

describe("docs/runbooks/payment-webhook-down.md (AC-36)", () => {
  const runbook = read("docs/runbooks/payment-webhook-down.md");

  it("uses the replay command's real flags", () => {
    for (const flag of ["--since", "--dry-run", "--base-url", "--inbox-id"]) {
      expect(runbook).toContain(flag);
    }
    expect(runbook).toContain("INTERNAL_CRON_SECRET");
  });

  it("answers webhook.silent_24h", () => {
    expect(runbook).toContain('<a id="webhook-silent-24h-response"></a>');
  });
});

describe(".env.example (AC-36)", () => {
  it.each([
    "STRIPE_SECRET_KEY",
    "STRIPE_WEBHOOK_SECRET",
    "STRIPE_PUBLISHABLE_KEY",
  ])("lists %s with no value", (name) => {
    expect(read(".env.example")).toMatch(new RegExp(`^${name}=$`, "mu"));
  });
});
