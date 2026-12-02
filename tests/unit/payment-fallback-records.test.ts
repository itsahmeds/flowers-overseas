/**
 * Spec 014 AC-28 (T-28; TASK-502): the records the PR that finishes the spec carries. File and
 * section presence for each document, the two RoPA rows, the flag registry's two high-risk
 * entries, the four `.env.example` names with no values, and the proposed ADR superseding
 * ADR-0005's fallback half.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { FEATURE_FLAGS } from "../../src/config/feature-flags.ts";

const read = (path: string): string =>
  readFileSync(resolve(process.cwd(), path), "utf8");

describe("spec 014's records (AC-28)", () => {
  it("the runbook covers every case §9 AC-28 lists", () => {
    const runbook = read("docs/runbooks/payment-fallback.md");
    for (const section of [
      "## When to switch a destination to Airwallex",
      "## How to switch",
      "## How to switch back",
      "## What stays on each processor",
      "## Stripe closed the account with Stripe orders still to refund",
      "## An Airwallex outage",
      "## `payment.provider_unavailable`",
      "## `payment.ledger_mismatch`",
      "## A missed Airwallex dispute",
      "## Onboarding and the sandbox proof (founder steps)",
      "Hosted page axe",
    ]) {
      expect(runbook, section).toContain(section);
    }
    expect(runbook).not.toMatch(/[–—]/u);
  });

  it("the RoPA has the live and sandbox rows and the DPA line", () => {
    const ropa = read("docs/compliance/ropa.md");
    expect(ropa).toMatch(
      /^\| 38 \| \*\*Payment fallback: Airwallex, live\*\*/mu,
    );
    expect(ropa).toMatch(
      /^\| 39 \| \*\*Payment fallback: Airwallex sandbox\*\*/mu,
    );
    expect(ropa).toMatch(/^\| Airwallex \(rows 38, 39\) \|/mu);
  });

  it("the cookie register says what is known about Airwallex", () => {
    expect(read("docs/compliance/cookie-register.md")).toContain(
      "## Airwallex (spec 014, the payment fallback)",
    );
  });

  it("both flags are registered high-risk, the kill switch global and the fallback by country", () => {
    const flag = (key: string) =>
      FEATURE_FLAGS.find((entry) => entry.key === key);
    expect(flag("payments.airwallex")?.risk).toBe("high");
    expect(flag("payments.airwallex")?.scopeKinds).toEqual(["global"]);
    expect(flag("payments.fallback")?.risk).toBe("high");
    expect(flag("payments.fallback")?.scopeKinds).toEqual(["country"]);
  });

  it(".env.example lists the four keys with no values", () => {
    const example = read(".env.example");
    for (const name of [
      "AIRWALLEX_ENV",
      "AIRWALLEX_CLIENT_ID",
      "AIRWALLEX_API_KEY",
      "AIRWALLEX_WEBHOOK_SECRET",
    ]) {
      expect(example).toMatch(new RegExp(`^${name}=$`, "mu"));
    }
  });

  it("the proposed ADR supersedes ADR-0005's fallback half", () => {
    const adr = read("docs/adr/ADR-0024-airwallex-payment-fallback.md");
    expect(adr).toMatch(/\| Status \| proposed \|/u);
    expect(adr).toMatch(/\| Supersedes \| ADR-0005, its fallback half only/u);
  });
});
