/**
 * The card fingerprint HMAC key's resolver (spec 050 §5.1 `payment.card_fingerprint_hmac`, §8
 * "Data flows", AC-47; TASK-484): `FINGERPRINT_HMAC_KEY`, at least 32 bytes, **optional at boot
 * and read at use**, never at import, so a deployment without it boots and builds.
 *
 * In `development` and `test` (never under `NODE_ENV=production`) an unset key falls back to a
 * fixed test key. Anywhere else an unset or short key answers `configured: false` with the key's
 * **name** (never a value); a short key is also refused by `validateEnv` at boot.
 */
import { type EnvSource, appEnvironment, serverEnvSchema } from "./env.schema";

export const FINGERPRINT_HMAC_KEY_KEY = "FINGERPRINT_HMAC_KEY" as const;

/** The fixed key used in `development` and `test` when the key is unset. Not a secret. */
const TEST_FINGERPRINT_HMAC_KEY = "test-only-card-fingerprint-hmac-key-0001";

export type FingerprintHmacKey =
  | { readonly configured: true; readonly key: string }
  | {
      readonly configured: false;
      readonly missing: typeof FINGERPRINT_HMAC_KEY_KEY;
    };

function fallbackAllowed(source: EnvSource): boolean {
  try {
    const environment = appEnvironment(source);
    return (
      (environment === "development" || environment === "test") &&
      source["NODE_ENV"] !== "production"
    );
  } catch {
    return false;
  }
}

/** The key, resolved at use (the file header). */
export function fingerprintHmacKey(source: EnvSource): FingerprintHmacKey {
  const raw = source[FINGERPRINT_HMAC_KEY_KEY];
  const parsed = serverEnvSchema.shape.FINGERPRINT_HMAC_KEY.safeParse(raw);
  if (parsed.success && parsed.data !== undefined) {
    return { configured: true, key: parsed.data };
  }
  if ((raw ?? "").trim() === "" && fallbackAllowed(source)) {
    return { configured: true, key: TEST_FINGERPRINT_HMAC_KEY };
  }
  return { configured: false, missing: FINGERPRINT_HMAC_KEY_KEY };
}
