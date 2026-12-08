/**
 * Apple's client secret, generated at runtime (spec 018 §14 A-founder-2026-10-25a S.2, AC-67;
 * TASK-413): an ES256 JWT signed with the `.p8` key, header `kid` = `AUTH_APPLE_KEY_ID`, claims
 * `iss` = `AUTH_APPLE_TEAM_ID`, `sub` = `AUTH_APPLE_ID`, `aud` = `https://appleid.apple.com`,
 * `iat` now and `exp` one hour later. Cached in memory and minted again five minutes before `exp`,
 * so no secret is stored and nothing expires every six months; the key itself does not expire.
 *
 * Signed with `node:crypto` (no JOSE dependency): the signature is the raw `r || s` pair JOSE asks
 * for (`dsaEncoding: 'ieee-p1363'`).
 */
import { createPrivateKey, sign } from "node:crypto";

import type { AppleProviderConfig } from "../../env.auth";

/** The `aud` Apple requires. */
export const APPLE_AUDIENCE = "https://appleid.apple.com";

/** `exp - iat`: one hour. */
export const APPLE_SECRET_LIFETIME_SECONDS = 60 * 60;

/** A cached secret is minted again this long before its `exp`. */
export const APPLE_SECRET_RENEW_BEFORE_SECONDS = 5 * 60;

const base64url = (value: string | Buffer): string =>
  Buffer.from(value).toString("base64url");

/** One freshly signed secret for `config` at `issuedAt` (seconds since the epoch). */
export function signAppleClientSecret(
  config: AppleProviderConfig,
  issuedAt: number,
): string {
  const header = base64url(
    JSON.stringify({ alg: "ES256", kid: config.keyId, typ: "JWT" }),
  );
  const claims = base64url(
    JSON.stringify({
      iss: config.teamId,
      iat: issuedAt,
      exp: issuedAt + APPLE_SECRET_LIFETIME_SECONDS,
      aud: APPLE_AUDIENCE,
      sub: config.clientId,
    }),
  );
  const input = `${header}.${claims}`;
  const signature = sign("sha256", Buffer.from(input), {
    key: createPrivateKey(config.privateKey),
    dsaEncoding: "ieee-p1363",
  });
  return `${input}.${base64url(signature)}`;
}

interface Cached {
  readonly owner: string;
  readonly value: string;
  readonly expiresAt: number;
}

let cached: Cached | undefined;

/**
 * The current secret for `config`: the cached one while it has more than five minutes left and was
 * minted for the same client, team and key; otherwise a new one.
 */
export function appleClientSecret(
  config: AppleProviderConfig,
  now: () => Date = () => new Date(),
): string {
  const at = Math.floor(now().getTime() / 1000);
  const owner = `${config.clientId}|${config.teamId}|${config.keyId}`;
  if (
    cached !== undefined &&
    cached.owner === owner &&
    cached.expiresAt - at > APPLE_SECRET_RENEW_BEFORE_SECONDS
  ) {
    return cached.value;
  }
  const value = signAppleClientSecret(config, at);
  cached = {
    owner,
    value,
    expiresAt: at + APPLE_SECRET_LIFETIME_SECONDS,
  };
  return value;
}
