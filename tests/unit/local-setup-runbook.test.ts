/**
 * QA-31 of `docs/audits/qa-2026-12-08.md` (TASK-536): following `docs/runbooks/local-setup.md`
 * (`cp .env.example .env.local`) and running the production server, admin sign-in threw
 * `EnvValidationError` (blank `AUTH_SECRET`), the checkout refused `quote_signing_unavailable`, and
 * a hex `RISK_HASH_KEY` failed (it must be base64). The runbook did not say which secrets
 * `pnpm start` needs.
 *
 * The resolvers' rule is pinned here (no development key under `NODE_ENV=production`, even with
 * `APP_ENV` blank), and the runbook's §4.1 must name every key it applies to.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { authSecret } from "../../src/lib/env.auth.ts";
import { riskHashKey } from "../../src/lib/env.risk.ts";
import { quoteSigningSecret } from "../../src/lib/env.schema.ts";
import { signedLinkSecret } from "../../src/lib/env.signed-link.ts";

const read = (path: string): string =>
  readFileSync(resolve(process.cwd(), path), "utf8");

/** The secrets whose development key `pnpm start` refuses, and the two settings beside them. */
const START_KEYS = [
  "AUTH_SECRET",
  "QUOTE_SIGNING_SECRET",
  "SIGNED_LINK_SECRET",
  "REVIEW_TOKEN_SECRET",
  "CONTACT_HMAC_SECRET",
  "FINGERPRINT_HMAC_KEY",
  "RISK_HASH_KEY",
  "OPS_ALERT_EMAIL",
  "MAILER",
] as const;

describe("QA-31: the production server's secrets on a laptop", () => {
  it("a blank secret has a development key under `pnpm dev`, none under `pnpm start`", () => {
    const dev = { NODE_ENV: "development" };
    const start = { NODE_ENV: "production" };
    for (const resolver of [authSecret, quoteSigningSecret, signedLinkSecret]) {
      expect(resolver(dev)).not.toBe("");
      expect(() => resolver(start)).toThrow();
    }
    expect(riskHashKey(dev).configured).toBe(true);
    expect(riskHashKey(start).configured).toBe(false);
  });

  it("RISK_HASH_KEY takes base64 of 32 bytes, not hex", () => {
    const bytes = randomBytes(32);
    const start = { NODE_ENV: "production" };
    expect(
      riskHashKey({ ...start, RISK_HASH_KEY: bytes.toString("base64") })
        .configured,
    ).toBe(true);
    expect(
      riskHashKey({ ...start, RISK_HASH_KEY: bytes.toString("hex") })
        .configured,
    ).toBe(false);
  });

  it("the runbook's §4.1 names every key, and `.env.example` points at it", () => {
    const runbook = read("docs/runbooks/local-setup.md");
    const section = runbook.slice(
      runbook.indexOf("### 4.1 "),
      runbook.indexOf("## 5. "),
    );
    expect(section).toContain("pnpm start");
    for (const key of START_KEYS) {
      expect(section, key).toContain(`\`${key}\``);
    }
    expect(section).toContain("openssl rand -base64 32");
    expect(read(".env.example")).toContain(
      "`docs/runbooks/local-setup.md` §4.1",
    );
  });
});
