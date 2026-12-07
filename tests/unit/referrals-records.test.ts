/**
 * T-47 (spec 050 §8, §12 AC-47; TASK-484): the referral programme's records. The RoPA row, both
 * cookies in the machine register and its prose, `FINGERPRINT_HMAC_KEY` in `.env.example` and
 * refused below 32 bytes in production, and the runbook's four headings.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { COOKIE_REGISTRY } from "../../src/config/cookies";
import { fingerprintHmacKey } from "../../src/lib/env.referrals";
import { formatEnvIssues, validateEnv } from "../../src/lib/env.schema";

const repoRoot = resolve(import.meta.dirname, "../..");
const read = (path: string): string =>
  readFileSync(resolve(repoRoot, path), "utf8");

const SHORT_KEY = "short-key-31-bytes-long-0000000";
const KEY_32 = "k".repeat(32);

function keyIssues(key: string): string[] {
  return validateEnv({
    APP_ENV: "production",
    NEXT_PUBLIC_APP_ENV: "production",
    FINGERPRINT_HMAC_KEY: key,
  })
    .issues.filter((issue) => issue.key === "FINGERPRINT_HMAC_KEY")
    .map((issue) => issue.key);
}

describe("referral records (AC-47, T-47)", () => {
  it("has the RoPA row with both bases and both retention periods", () => {
    const row = read("docs/compliance/ropa.md")
      .split("\n")
      .find((line) => line.includes("**Referral programme**"));
    expect(row).toContain("Art. 6(1)(b)");
    expect(row).toContain("Art. 6(1)(f)");
    expect(row).toContain("`referral_chain`, 1095 days");
    expect(row).toContain("`card_fingerprint_hmac`, 395 days");
    expect(row).toContain("050 (TASK-484, TASK-485)");
  });

  it("registers fo_ref and fo_ref_n as essential, first-party, 30 days, and writes them up", () => {
    const rows = COOKIE_REGISTRY.filter((entry) =>
      ["fo_ref", "fo_ref_n"].includes(entry.name),
    ).map((entry) => ({
      name: entry.name,
      category: entry.category,
      consentRequired: entry.consentRequired,
      party: entry.party,
      lifetime: entry.lifetime,
      httpOnly: entry.scope.includes("HttpOnly"),
    }));
    const lifetime = { kind: "maxAge", seconds: 2_592_000 };
    expect(rows).toEqual([
      {
        name: "fo_ref",
        category: "essential",
        consentRequired: false,
        party: "first",
        lifetime,
        httpOnly: true,
      },
      {
        name: "fo_ref_n",
        category: "essential",
        consentRequired: false,
        party: "first",
        lifetime,
        httpOnly: false,
      },
    ]);
    const prose = read("docs/compliance/cookie-register.md")
      .split("\n")
      .find((line) => line.startsWith("| `fo_ref`, `fo_ref_n` |"));
    expect(prose).toContain("spec 050");
  });

  it("documents FINGERPRINT_HMAC_KEY in .env.example", () => {
    expect(read(".env.example")).toMatch(/^FINGERPRINT_HMAC_KEY=$/mu);
  });

  it("refuses a key shorter than 32 bytes in production, by name and without echoing it", () => {
    expect(keyIssues(SHORT_KEY)).toEqual(["FINGERPRINT_HMAC_KEY"]);
    expect(keyIssues(KEY_32)).toEqual([]);
    const message = formatEnvIssues(
      validateEnv({ APP_ENV: "production", FINGERPRINT_HMAC_KEY: SHORT_KEY })
        .issues,
      "production",
    );
    expect(message).not.toContain(SHORT_KEY);
  });

  it("resolves the key at use: no test fallback in production, a short key unconfigured", () => {
    expect(fingerprintHmacKey({ APP_ENV: "production" })).toEqual({
      configured: false,
      missing: "FINGERPRINT_HMAC_KEY",
    });
    expect(
      fingerprintHmacKey({
        APP_ENV: "production",
        FINGERPRINT_HMAC_KEY: SHORT_KEY,
      }),
    ).toEqual({ configured: false, missing: "FINGERPRINT_HMAC_KEY" });
    expect(
      fingerprintHmacKey({
        APP_ENV: "production",
        FINGERPRINT_HMAC_KEY: KEY_32,
      }),
    ).toEqual({ configured: true, key: KEY_32 });
  });

  it("has the runbook with its headings, indexed", () => {
    const headings = read("docs/runbooks/referrals.md")
      .split("\n")
      .filter((line) => line.startsWith("## "));
    expect(headings).toEqual([
      "## Switch the programme on",
      "## Void a suspicious referral",
      "## Read the referral figures",
      // TASK-487: the edge rule for invite links.
      "## Invite links at the edge (Cloudflare)",
      "## Monthly Search Console check for invite URLs",
    ]);
    expect(read("docs/runbooks/README.md")).toContain(
      "| [referrals](referrals.md) |",
    );
  });
});
