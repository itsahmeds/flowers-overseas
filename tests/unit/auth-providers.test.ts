/**
 * Spec 018 §14 A-founder-2026-10-25a S.2, S.3 item 2, S.8 (AC-65 trust half, AC-73 redaction;
 * TASK-413, TASK-414): the trust rule, Apple's name, the core extension's admission rule and
 * the logger's new redaction keys.
 */
import { describe, expect, it } from "vitest";

import { BUYER_SURFACE } from "../../src/lib/auth/buyer";
import { isTrustedEmail } from "../../src/lib/auth/providers/claims";
import { appleName } from "../../src/lib/auth/providers/config";
import { AuthSurfaceSchema } from "../../src/lib/auth/schema";
import { isRedactedLogKey } from "../../src/lib/logger";

describe("isTrustedEmail (S.3 item 2)", () => {
  it.each([
    ["google", { email: "a@gmail.com", email_verified: true }, true],
    ["google", { email: "a@googlemail.com", email_verified: true }, true],
    [
      "google",
      { email: "a@Shop.Example", email_verified: true, hd: "shop.example" },
      true,
    ],
    ["google", { email: "a@shop.example", email_verified: true }, false],
    [
      "google",
      { email: "a@shop.example", email_verified: true, hd: "other.example" },
      false,
    ],
    ["google", { email: "a@gmail.com", email_verified: false }, false],
    ["google", { email: "a@gmail.com", email_verified: "true" }, false],
    ["google", { email_verified: true }, false],
    [
      "apple",
      { email: "a@privaterelay.appleid.com", email_verified: "true" },
      true,
    ],
    ["apple", { email: "a@icloud.com", email_verified: true }, true],
    ["apple", { email: "a@icloud.com", email_verified: "false" }, false],
    ["apple", { email: "a@icloud.com" }, false],
  ] as const)("%s %j is trusted: %s", (provider, claims, trusted) => {
    expect(isTrustedEmail(provider, { sub: "s", ...claims })).toBe(trusted);
  });
});

describe("appleName (S.2: the first authorisation's user field)", () => {
  it("joins the two parts, and answers null for anything else", () => {
    expect(appleName({ name: { firstName: " Gil ", lastName: "Ode" } })).toBe(
      "Gil Ode",
    );
    expect(appleName({ name: { firstName: "Gil" } })).toBe("Gil");
    expect(appleName({ name: {} })).toBeNull();
    expect(appleName(undefined)).toBeNull();
    expect(appleName("Gil Ode")).toBeNull();
  });
});

describe("the core extension (S.2)", () => {
  it("admits oauthProviders on the buyer surface only", () => {
    expect(AuthSurfaceSchema.parse(BUYER_SURFACE).oauthProviders).toEqual([
      "google",
      "apple",
    ]);
    expect(
      AuthSurfaceSchema.safeParse({ ...BUYER_SURFACE, name: "admin" }).success,
    ).toBe(false);
  });
});

describe("the logger's redaction (S.8)", () => {
  it.each([
    "id_token",
    "access_token",
    "code_verifier",
    "providerAccountId",
    "provider_account_id",
  ])("redacts %s", (key) => {
    expect(isRedactedLogKey(key)).toBe(true);
  });

  it("keeps provider and outcome readable", () => {
    expect(isRedactedLogKey("provider")).toBe(false);
    expect(isRedactedLogKey("outcome")).toBe(false);
    expect(isRedactedLogKey("method")).toBe(false);
  });
});
