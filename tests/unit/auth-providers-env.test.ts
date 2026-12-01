/**
 * T-67 (spec 018 §14 A-founder-2026-10-25a S.2, AC-67; TASK-413): `appleClientSecret()` on an
 * injected clock, and `validateEnv` over the Google and Apple groups.
 */
import {
  createPublicKey,
  generateKeyPairSync,
  verify,
  type KeyObject,
} from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  APPLE_AUDIENCE,
  appleClientSecret,
  signAppleClientSecret,
} from "../../src/lib/auth/providers/apple-secret";
import {
  appleProviderConfig,
  googleProviderConfig,
} from "../../src/lib/env.auth";
import { isPkcs8P256PrivateKey } from "../../src/lib/env.providers";
import { validateEnv } from "../../src/lib/env.schema";

function pem(key: KeyObject): string {
  return key.export({ type: "pkcs8", format: "pem" }).toString();
}

const p256 = generateKeyPairSync("ec", { namedCurve: "P-256" });
const p384 = generateKeyPairSync("ec", { namedCurve: "P-384" });
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });

const APPLE = {
  clientId: "com.flowersoverseas.web",
  teamId: "TEAM123456",
  keyId: "KEY1234567",
  privateKey: pem(p256.privateKey),
};

function decode(part: string | undefined): Record<string, unknown> {
  return JSON.parse(
    Buffer.from(part ?? "", "base64url").toString("utf8"),
  ) as Record<string, unknown>;
}

describe("appleClientSecret (AC-67)", () => {
  it("signs an ES256 JWT that verifies with the key's public half, with exactly Apple's header and claims", () => {
    const token = signAppleClientSecret(APPLE, 1_800_000_000);
    const [header, claims, signature] = token.split(".");
    expect(decode(header)).toEqual({
      alg: "ES256",
      kid: "KEY1234567",
      typ: "JWT",
    });
    expect(decode(claims)).toEqual({
      iss: "TEAM123456",
      sub: "com.flowersoverseas.web",
      aud: APPLE_AUDIENCE,
      iat: 1_800_000_000,
      exp: 1_800_003_600,
    });
    expect(APPLE_AUDIENCE).toBe("https://appleid.apple.com");
    const valid = verify(
      "sha256",
      Buffer.from(`${header ?? ""}.${claims ?? ""}`),
      {
        key: createPublicKey(p256.privateKey),
        dsaEncoding: "ieee-p1363",
      },
      Buffer.from(signature ?? "", "base64url"),
    );
    expect(valid).toBe(true);
  });

  it("returns the cached string within its life and a new one within five minutes of exp", () => {
    const start = 1_900_000_000_000;
    let now = start;
    const clock = (): Date => new Date(now);
    const first = appleClientSecret(APPLE, clock);
    now = start + 10_000;
    expect(appleClientSecret(APPLE, clock)).toBe(first);
    // 55 minutes and one second in: 4 min 59 s left, inside the renewal window.
    now = start + (55 * 60 + 1) * 1000;
    const renewed = appleClientSecret(APPLE, clock);
    expect(renewed).not.toBe(first);
    expect(decode(renewed.split(".")[1]).iat).toBe(start / 1000 + 55 * 60 + 1);
  });

  it("keeps the cached string at exactly five minutes and one second before exp", () => {
    const start = 1_950_000_000_000;
    let now = start;
    const clock = (): Date => new Date(now);
    const first = appleClientSecret(APPLE, clock);
    now = start + (54 * 60 + 59) * 1000;
    expect(appleClientSecret(APPLE, clock)).toBe(first);
  });
});

describe("the provider groups in validateEnv (AC-67)", () => {
  const staging: Record<string, string> = {
    NEXT_PUBLIC_SITE_URL: "https://staging.flowersoverseas.com",
    DATABASE_URL: "postgresql://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/fo",
    DATABASE_URL_UNPOOLED:
      "postgresql://u:p@ep-x.eu-central-1.aws.neon.tech/fo",
    INTERNAL_CRON_SECRET: "real-cron",
    R2_ACCOUNT_ID: "15460f39387572e5939ed70691a49040",
    R2_BUCKET: "flowersoverseas-media",
    R2_BACKUPS_BUCKET: "flowersoverseas-backups",
    R2_S3_ENDPOINT:
      "https://15460f39387572e5939ed70691a49040.eu.r2.cloudflarestorage.com",
    R2_ACCESS_KEY_ID: "real-access-key-id",
    R2_SECRET_ACCESS_KEY: "real-secret-access-key",
    R2_PUBLIC_BASE_URL: "https://media.flowersoverseas.com",
    LOG_LEVEL: "info",
    APP_ENV: "staging",
  };
  const google = {
    AUTH_GOOGLE_ID: "google-client-id-sentinel",
    AUTH_GOOGLE_SECRET: "google-secret-sentinel",
  };
  const apple = {
    AUTH_APPLE_ID: APPLE.clientId,
    AUTH_APPLE_TEAM_ID: APPLE.teamId,
    AUTH_APPLE_KEY_ID: APPLE.keyId,
    AUTH_APPLE_PRIVATE_KEY: APPLE.privateKey.replace(/\n/gu, "\\n"),
  };
  const providerIssues = (source: Record<string, string>) =>
    validateEnv(source).issues.filter((issue) => issue.key.startsWith("AUTH_"));

  it("passes with no group, and both resolvers answer null (no button renders)", () => {
    expect(providerIssues(staging)).toEqual([]);
    expect(googleProviderConfig(staging)).toBeNull();
    expect(appleProviderConfig(staging)).toBeNull();
  });

  it("passes with both groups complete, and resolves Apple's key with its newlines restored", () => {
    expect(providerIssues({ ...staging, ...google, ...apple })).toEqual([]);
    expect(googleProviderConfig({ ...staging, ...google })).toEqual({
      clientId: "google-client-id-sentinel",
      clientSecret: "google-secret-sentinel",
    });
    expect(appleProviderConfig({ ...staging, ...apple })?.privateKey).toBe(
      APPLE.privateKey.trim(),
    );
  });

  it("fails a partial Google group in staging, naming the missing key and no value", () => {
    const issues = providerIssues({
      ...staging,
      AUTH_GOOGLE_ID: google.AUTH_GOOGLE_ID,
    });
    expect(issues.map((issue) => issue.key)).toEqual(["AUTH_GOOGLE_SECRET"]);
    expect(JSON.stringify(issues)).not.toContain("sentinel");
  });

  it("fails a partial Apple group in production, naming each missing key", () => {
    const issues = validateEnv({
      ...staging,
      APP_ENV: "production",
      NEXT_PUBLIC_SITE_URL: "https://flowersoverseas.com",
      AUTH_APPLE_ID: apple.AUTH_APPLE_ID,
      AUTH_APPLE_KEY_ID: apple.AUTH_APPLE_KEY_ID,
    }).issues.filter((issue) => issue.key.startsWith("AUTH_"));
    expect(issues.map((issue) => issue.key)).toEqual([
      "AUTH_APPLE_TEAM_ID",
      "AUTH_APPLE_PRIVATE_KEY",
    ]);
  });

  it.each([
    ["a P-384 key", pem(p384.privateKey)],
    ["an RSA key", pem(rsa.privateKey)],
    [
      "a public key",
      p256.publicKey.export({ type: "spki", format: "pem" }).toString(),
    ],
    ["text that is no PEM", "not-a-key-sentinel"],
  ])("fails %s as AUTH_APPLE_PRIVATE_KEY, printing no value", (_, key) => {
    const issues = providerIssues({
      ...staging,
      ...apple,
      AUTH_APPLE_PRIVATE_KEY: key,
    });
    expect(issues.map((issue) => issue.key)).toEqual([
      "AUTH_APPLE_PRIVATE_KEY",
    ]);
    expect(JSON.stringify(issues)).not.toContain("sentinel");
    expect(JSON.stringify(issues)).not.toContain("BEGIN");
    expect(
      appleProviderConfig({
        ...staging,
        ...apple,
        AUTH_APPLE_PRIVATE_KEY: key,
      }),
    ).toBeNull();
  });

  it("does not grade the groups in development (PR environments and laptops carry none)", () => {
    expect(
      providerIssues({
        ...staging,
        APP_ENV: "development",
        AUTH_GOOGLE_ID: "x",
      }),
    ).toEqual([]);
  });

  it("accepts the key in a SEC1-free PKCS#8 without the optional public key", () => {
    expect(isPkcs8P256PrivateKey(APPLE.privateKey)).toBe(true);
    expect(isPkcs8P256PrivateKey(APPLE.privateKey.replace(/\n/gu, "\\n"))).toBe(
      true,
    );
  });
});
