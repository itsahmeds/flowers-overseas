/**
 * The Google and Apple sign-in configuration groups (spec 018 §14 A-founder-2026-10-25a S.2
 * "Environment", AC-67; TASK-413). Pure, with no `node:` import, so `validateRuntimeEnv()` can
 * run it at server start on every runtime; the resolvers that hand a configuration to the sign-in
 * code are `googleProviderConfig()` and `appleProviderConfig()` in `env.auth.ts`.
 *
 * Each group is all or none: a partial group is a misconfiguration (a button that would fail at
 * the provider), and so is an Apple key that is not a PKCS#8 P-256 private key. Every issue names
 * the key and never a value.
 */

/** Google's two keys (S.2). */
export const GOOGLE_PROVIDER_KEYS = [
  "AUTH_GOOGLE_ID",
  "AUTH_GOOGLE_SECRET",
] as const;

/** Apple's four keys: the Services ID, the team, the key's id and the `.p8` PEM (S.2). */
export const APPLE_PROVIDER_KEYS = [
  "AUTH_APPLE_ID",
  "AUTH_APPLE_TEAM_ID",
  "AUTH_APPLE_KEY_ID",
  "AUTH_APPLE_PRIVATE_KEY",
] as const;

export type ProviderEnvSource = Readonly<Record<string, string | undefined>>;

export interface ProviderEnvIssue {
  readonly key: string;
  readonly message: string;
}

/** A key's value, trimmed, or undefined when it is absent or blank. */
export function providerValue(
  source: ProviderEnvSource,
  key: string,
): string | undefined {
  const value = source[key]?.trim();
  return value === undefined || value === "" ? undefined : value;
}

/** The PEM with `\n` escapes turned into newlines (Railway stores one line). */
export function pemText(value: string): string {
  return value.replace(/\\n/gu, "\n");
}

/** One DER element: its tag, its contents and where the next element starts. */
interface DerElement {
  readonly tag: number;
  readonly body: Uint8Array;
  readonly end: number;
}

function readDer(bytes: Uint8Array, at: number): DerElement | null {
  const tag = bytes[at];
  const first = bytes[at + 1];
  if (tag === undefined || first === undefined) return null;
  let length = first;
  let start = at + 2;
  if (first & 0x80) {
    const count = first & 0x7f;
    if (count === 0 || count > 2) return null;
    length = 0;
    for (let index = 0; index < count; index += 1) {
      const next = bytes[start + index];
      if (next === undefined) return null;
      length = length * 256 + next;
    }
    start += count;
  }
  const end = start + length;
  if (end > bytes.length) return null;
  return { tag, body: bytes.subarray(start, end), end };
}

const SEQUENCE = 0x30;
const INTEGER = 0x02;
const OCTET_STRING = 0x04;
const OID = 0x06;

/** `id-ecPublicKey` (1.2.840.10045.2.1) and `prime256v1` (1.2.840.10045.3.1.7), DER bodies. */
const EC_PUBLIC_KEY = [0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01];
const PRIME_256_V1 = [0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07];

const sameBytes = (left: Uint8Array, right: readonly number[]): boolean =>
  left.length === right.length &&
  right.every((byte, index) => left[index] === byte);

function base64Bytes(text: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * Whether `value` is a PEM `PRIVATE KEY` (PKCS#8) holding an EC key on P-256 with a 32-byte
 * secret: the shape of Apple's `.p8` file. Structural only; `appleClientSecret()` signs with it.
 */
export function isPkcs8P256PrivateKey(value: string): boolean {
  const match =
    /^-----BEGIN PRIVATE KEY-----\s+([A-Za-z0-9+/=\s]+?)\s*-----END PRIVATE KEY-----\s*$/u.exec(
      pemText(value).trim(),
    );
  if (match === null) return false;
  const bytes = base64Bytes((match[1] ?? "").replace(/\s+/gu, ""));
  if (bytes === null) return false;
  const outer = readDer(bytes, 0);
  if (outer?.tag !== SEQUENCE || outer.end !== bytes.length) return false;
  const version = readDer(outer.body, 0);
  if (version?.tag !== INTEGER || !sameBytes(version.body, [0])) return false;
  const algorithm = readDer(outer.body, version.end);
  if (algorithm?.tag !== SEQUENCE) return false;
  const kind = readDer(algorithm.body, 0);
  const curve = kind === null ? null : readDer(algorithm.body, kind.end);
  if (
    kind?.tag !== OID ||
    !sameBytes(kind.body, EC_PUBLIC_KEY) ||
    curve?.tag !== OID ||
    !sameBytes(curve.body, PRIME_256_V1)
  ) {
    return false;
  }
  const wrapped = readDer(outer.body, algorithm.end);
  if (wrapped?.tag !== OCTET_STRING) return false;
  const ecKey = readDer(wrapped.body, 0);
  if (ecKey?.tag !== SEQUENCE) return false;
  const ecVersion = readDer(ecKey.body, 0);
  const secret = ecVersion === null ? null : readDer(ecKey.body, ecVersion.end);
  return (
    ecVersion?.tag === INTEGER &&
    sameBytes(ecVersion.body, [1]) &&
    secret?.tag === OCTET_STRING &&
    secret.body.length === 32
  );
}

/** The issues of one group: none when every key or no key is set; else each missing key. */
function groupIssues(
  source: ProviderEnvSource,
  keys: readonly string[],
  provider: string,
): ProviderEnvIssue[] {
  const missing = keys.filter(
    (key) => providerValue(source, key) === undefined,
  );
  if (missing.length === 0 || missing.length === keys.length) return [];
  return missing.map((key) => ({
    key,
    message: `must be set with the rest of the ${provider} sign-in keys, or none of them (spec 018 S.2)`,
  }));
}

/**
 * The provider issues of a source (AC-67): a partial Google or Apple group names its missing
 * keys; an Apple key that is not a PKCS#8 P-256 private key names `AUTH_APPLE_PRIVATE_KEY`.
 */
export function providerEnvIssues(
  source: ProviderEnvSource,
): ProviderEnvIssue[] {
  const issues = [
    ...groupIssues(source, GOOGLE_PROVIDER_KEYS, "Google"),
    ...groupIssues(source, APPLE_PROVIDER_KEYS, "Apple"),
  ];
  const key = providerValue(source, "AUTH_APPLE_PRIVATE_KEY");
  if (key !== undefined && !isPkcs8P256PrivateKey(key)) {
    issues.push({
      key: "AUTH_APPLE_PRIVATE_KEY",
      message:
        "must be the whole `.p8` file from Apple: a PKCS#8 P-256 private key in PEM, newlines as `\\n` (spec 018 S.2)",
    });
  }
  return issues;
}
