/**
 * Spec 012 T-23 (AC-20), TASK-223: admin v0's records and declarations. The runbook exists, covers
 * §2.7's eight topics and is indexed; the RoPA carries §8's four flows; the cookie register (the
 * machine registry and its prose) lists the admin instance's three cookies with path `/admin`;
 * `.env.example`, the env schema and the Railway variable contract carry `AUTH_SECRET`,
 * `RESEND_API_KEY`, `EMAIL_FROM` and `MAILER`. The live `pnpm railway:check` needs Railway
 * credentials; its comparison is asserted here on the declared contract, as spec 012b's T-29 does.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { checkEnvFile } from "../../scripts/env-check.ts";
import { COOKIE_REGISTRY } from "../../src/config/cookies";
import { ENV_KEYS } from "../../src/lib/env.schema.ts";
import {
  REQUIRED_SWITCH_KEYS,
  REQUIRED_VARIABLE_KEYS,
  compareVariableKeys,
} from "../../src/lib/railway.ts";

const repoRoot = resolve(import.meta.dirname, "../..");
const read = (path: string): string =>
  readFileSync(resolve(repoRoot, path), "utf8");

const KEYS_012 = ["AUTH_SECRET", "EMAIL_FROM", "MAILER", "RESEND_API_KEY"];

describe("T-23: spec 012 records (AC-20)", () => {
  it("has docs/runbooks/admin.md with §2.7's eight topics, indexed in the runbook README", () => {
    const runbook = read("docs/runbooks/admin.md");
    const headings = runbook
      .split("\n")
      .filter((line) => line.startsWith("## "));
    // §2.7's eight topics, then spec 020a AC-33's order-action sections (TASK-362; their bodies are
    // checked in `admin-order-actions-records.test.ts`), then the records.
    expect(headings).toEqual([
      "## Sign in",
      "## Grant a role",
      "## Deactivate a user",
      "## Onboard and activate a florist (partner)",
      "## Read and answer applications",
      "## Toggle the checkout flags",
      "## Read the audit log",
      "## What to do when a toggle did not show",
      "## Order actions: what every one has in common",
      "## Reroute an order",
      "## Cancel an order",
      "## Refund an order",
      "## Resend an email",
      "## Records",
    ]);
    expect(runbook).toContain("pnpm admin:grant");
    expect(read("docs/runbooks/README.md")).toContain("| [admin](admin.md) |");
  });

  it("carries §8's four flows in the RoPA, each with its basis and retention", () => {
    const ropa = read("docs/compliance/ropa.md");
    const row = (n: number): string =>
      ropa.split("\n").find((line) => line.startsWith(`| ${String(n)} |`)) ??
      "";
    expect(row(41)).toContain("**Admin users** (spec 012 §8 (1)");
    expect(row(41)).toContain("send log: 7 days");
    expect(row(42)).toContain(
      "**Sign-in email through Resend** (spec 012 §8 (2)",
    );
    expect(row(42)).toContain("**Resend** (processor), EU region");
    expect(row(43)).toContain(
      "**Florist and applicant contact data** (spec 012 §8 (3)",
    );
    expect(row(43)).toContain("deleted 12 months after their last change");
    expect(row(44)).toContain("**Admin audit log** (spec 012 §8 (4)");
    expect(row(44)).toContain("3 years after the row was written");
    expect(row(44)).toContain("Art. 6(1)(f); Art. 5(2) and 32");
  });

  it("lists the admin instance's three cookies with path /admin, in the registry and its prose", () => {
    const admin = COOKIE_REGISTRY.filter((entry) =>
      entry.name.startsWith("__Secure-fo-admin."),
    ).map((entry) => [entry.name, entry.scope]);
    const scope = "Path=/admin; SameSite=Lax; HttpOnly; Secure";
    expect(admin).toEqual([
      ["__Secure-fo-admin.session-token", scope],
      ["__Secure-fo-admin.csrf-token", scope],
      ["__Secure-fo-admin.callback-url", scope],
    ]);
    const prose = read("docs/compliance/cookie-register.md")
      .split("\n")
      .find((line) =>
        line.startsWith(
          "| `__Secure-fo-admin.session-token`, `__Secure-fo-admin.csrf-token`, `__Secure-fo-admin.callback-url` |",
        ),
      );
    expect(prose).toContain("`Path=/admin`");
  });

  it("declares the four keys in .env.example and the env schema, in agreement (env:check)", () => {
    const report = checkEnvFile(resolve(repoRoot, ".env.example"));
    expect(report.missingKeys).toEqual([]);
    expect(report.unknownKeys).toEqual([]);
    const example = read(".env.example");
    for (const key of KEYS_012) {
      expect(ENV_KEYS, key).toContain(key);
      expect(example, key).toMatch(new RegExp(`^${key}=$`, "mu"));
    }
  });

  it.each(["production", "staging"] as const)(
    "asks Railway %s for the four keys (railway:check's variable contract)",
    (environment) => {
      for (const key of KEYS_012)
        expect(REQUIRED_VARIABLE_KEYS, key).toContain(key);
      // The contract plus the florist inbox's private bucket (TASK-567).
      const carried = [
        ...REQUIRED_VARIABLE_KEYS,
        ...REQUIRED_SWITCH_KEYS[environment],
      ];
      const without = carried.filter((key) => !KEYS_012.includes(key));
      expect(compareVariableKeys(without, environment).missing).toEqual(
        KEYS_012,
      );
      expect(compareVariableKeys(carried, environment).ok).toBe(true);
    },
  );
});
