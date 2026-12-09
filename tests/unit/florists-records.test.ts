/**
 * Spec 011 T-36 (AC-36), TASK-216: the florist side's records and declarations; spec 026a T-14
 * (AC-14), TASK-356: the live site's records.
 *
 *  - `docs/runbooks/florists.md` exists with its nine topics (spec 026a adds §7 to §9: access on
 *    the live site, pause, offboard or move, the first-order check) and is indexed in the runbook
 *    README.
 *  - Spec 026a: RoPA rows 58 and 59 carry §8's production updates; specs 011 and 012 §14 carry
 *    §12's pointer amendments. The cookie clause of AC-14 is the florist-cookie case below.
 *  - The RoPA carries §8's four flows (rows 57 to 60) and the application alert on spec 012's
 *    Resend row (row 42, ruling R10).
 *  - The cookie registry lists the florist instance's three cookies, scoped to the florist base
 *    path, so a move of `FLORIST_BASE_PATH` without the cookies fails here.
 *  - `FLORIST_APPLICATIONS_NOTIFY_EMAIL` is in `.env.example`, the env schema and Railway's
 *    variable contract; `R2_PRIVATE_BUCKET` is the absent-means-off switch that `.env.example`
 *    documents, `src/lib/storage-r2.ts` reads and the Railway contract allows on `staging` and
 *    `production` (`config/railway.json` holds no variables: its contract is `src/lib/railway.ts`).
 *    The live `pnpm railway:check` needs Railway credentials; the comparison is asserted on the
 *    declared contract, as spec 012's T-23 does.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { checkEnvFile } from "../../scripts/env-check.ts";
import { COOKIE_REGISTRY } from "../../src/config/cookies";
import { FLORIST_BASE_PATH } from "../../src/config/florists";
import { ENV_KEYS } from "../../src/lib/env.schema.ts";
import {
  compareVariableKeys,
  OPTIONAL_VARIABLE_KEYS,
  REQUIRED_VARIABLE_KEYS,
} from "../../src/lib/railway.ts";
import { R2_PRIVATE_BUCKET_KEY } from "../../src/lib/storage-r2.ts";

const repoRoot = resolve(import.meta.dirname, "../..");
const read = (path: string): string =>
  readFileSync(resolve(repoRoot, path), "utf8");

function ropaRow(n: number): string {
  return (
    read("docs/compliance/ropa.md")
      .split("\n")
      .find((line) => line.startsWith(`| ${String(n)} | `)) ?? ""
  );
}

const NOTIFY = "FLORIST_APPLICATIONS_NOTIFY_EMAIL";

describe("T-36: spec 011 records (AC-36)", () => {
  it("has docs/runbooks/florists.md with its nine topics, indexed in the runbook README", () => {
    const headings = read("docs/runbooks/florists.md")
      .split("\n")
      .filter((line) => line.startsWith("## "));
    expect(headings).toEqual([
      "## 1. Demo members",
      "## 2. A demo call",
      "## 3. Applications",
      "## 4. What is kept, and for how long",
      "## 5. Founder action: a Cloudflare rate limit on the application form",
      "## 6. Moving the inbox's address",
      "## 7. Give a florist access on the live site",
      "## 8. Pause, offboard or move access",
      "## 9. First-order check",
    ]);
    expect(read("docs/runbooks/README.md")).toContain(
      "| [florists](florists.md) |",
    );
  });

  it("carries §8's four flows in the RoPA, each with its basis and retention", () => {
    expect(ropaRow(57)).toContain(
      "| 57 | **Florist applications** (spec 011 §8",
    );
    expect(ropaRow(57)).toContain(
      "12 months after the last change unless converted",
    );
    expect(ropaRow(58)).toContain("| 58 | **Florist sign-in** (spec 011 §8");
    expect(ropaRow(58)).toContain("one day after they expire");
    expect(ropaRow(59)).toContain(
      "| 59 | **Recipient data shown to a florist** (spec 011 §8",
    );
    expect(ropaRow(59)).toContain(
      "**only from acceptance until the delivery photo**",
    );
    expect(ropaRow(60)).toContain("| 60 | **Delivery photos** (spec 011 §8");
    expect(ropaRow(60)).toContain("2 years after upload");
  });

  it("adds the application alert to spec 012's Resend row (ruling R10)", () => {
    expect(ropaRow(42)).toContain("**(b) Application alert:**");
    expect(ropaRow(42)).toContain("`florist_application_alert`");
    expect(ropaRow(42)).toContain(`\`${NOTIFY}\``);
  });

  it("lists the florist instance's three cookies, scoped to the florist base path", () => {
    const scope = `Path=${FLORIST_BASE_PATH}; SameSite=Lax; HttpOnly; Secure`;
    expect(
      COOKIE_REGISTRY.filter((entry) =>
        entry.name.startsWith("__Secure-fo-florist."),
      ).map((entry) => [entry.name, entry.scope, entry.category]),
    ).toEqual([
      ["__Secure-fo-florist.session-token", scope, "essential"],
      ["__Secure-fo-florist.csrf-token", scope, "essential"],
      ["__Secure-fo-florist.callback-url", scope, "essential"],
    ]);
  });

  it(`declares ${NOTIFY} in .env.example and the env schema, in agreement (env:check)`, () => {
    const report = checkEnvFile(resolve(repoRoot, ".env.example"));
    expect(report.missingKeys).toEqual([]);
    expect(report.unknownKeys).toEqual([]);
    expect(ENV_KEYS).toContain(NOTIFY);
    expect(read(".env.example")).toMatch(new RegExp(`^${NOTIFY}=$`, "mu"));
  });

  it.each(["production", "staging"] as const)(
    `asks Railway %s for ${NOTIFY} and allows ${R2_PRIVATE_BUCKET_KEY} (railway:check)`,
    (environment) => {
      expect(REQUIRED_VARIABLE_KEYS).toContain(NOTIFY);
      const without = REQUIRED_VARIABLE_KEYS.filter((key) => key !== NOTIFY);
      expect(compareVariableKeys(without, environment).missing).toEqual([
        NOTIFY,
      ]);
      expect(OPTIONAL_VARIABLE_KEYS[environment]).toContain(
        R2_PRIVATE_BUCKET_KEY,
      );
      expect(
        compareVariableKeys(
          [...REQUIRED_VARIABLE_KEYS, R2_PRIVATE_BUCKET_KEY],
          environment,
        ).ok,
      ).toBe(true);
    },
  );

  it(`documents ${R2_PRIVATE_BUCKET_KEY} in .env.example as an absent-means-off switch`, () => {
    expect(read(".env.example")).toMatch(
      new RegExp(`^# ${R2_PRIVATE_BUCKET_KEY}=`, "mu"),
    );
  });
});

describe("spec 026a T-14: the live site's records (AC-14)", () => {
  it("carries §8's production updates on RoPA rows 58 and 59", () => {
    expect(ropaRow(58)).toContain(
      "**Source of the address on production** (spec 026a §2, §8; TASK-355): the partner's contact email, entered by the founder in admin",
    );
    expect(ropaRow(58)).toContain(
      "| 011 (TASK-212, TASK-216); 026a (TASK-354, TASK-355, TASK-356) |",
    );
    expect(ropaRow(59)).toContain(
      "real recipient data reaches a florist only on production (since spec 026a, TASK-354), for a live order an `active` shop accepted",
    );
    expect(ropaRow(59)).toContain(
      "| The assigned florist's one signed-in member, the partner's contact email (row 58),",
    );
  });

  it.each([
    ["specs/011-for-florists-vendor-inbox.md", "built by TASK-354"],
    ["specs/012-admin-v0.md", "built by TASK-355"],
  ])("%s §14 carries the spec 026a §12 pointer", (path, builtBy) => {
    const amendments = read(path).split("## 14. Amendments")[1] ?? "";
    expect(amendments).toContain(
      `**Pointer: spec 026a §12 "Requests on other specs" (approved 2026-10-22; ${builtBy}, recorded by TASK-356; no new AC or T id here).**`,
    );
  });
});
