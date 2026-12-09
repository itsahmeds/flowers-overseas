/**
 * Env barrel (spec 001 §5.2, TASK-005).
 *
 * Server code imports `@/lib/env`:
 *   import { env } from "@/lib/env";        // server + NEXT_PUBLIC_* variables
 * Client components import `@/lib/env.client` instead:
 *   import { clientEnv } from "@/lib/env.client";
 *
 * This module re-exports `env.server`, which is marked `server-only`; importing it from a client
 * bundle is therefore a build error rather than a leak. Schemas and pure helpers live in
 * `env.schema.ts` (no Next, no `server-only`) so `next.config.ts` and `scripts/env-check.ts` can
 * use them.
 *
 * The Cloudflare purge switches (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`; spec 040 §5.4,
 * §12, TASK-102) are validated by `parseCloudflarePurgeConfig()`, re-exported here. They are not
 * schema keys, for `STAGING_BASIC_AUTH`'s reason: absent means off, so no environment may be
 * *required* to carry them, and AC-11's contract stays the 29 keys of `ENV_KEYS`.
 */
export { clientEnv } from "./env.client";
export { env, environment, serverEnv } from "./env.server";
export { assertBuildEnv, assertEnv, envReport } from "./env.assert";
export {
  type AppleProviderConfig,
  type GoogleProviderConfig,
  type MailerConfig,
  appleProviderConfig,
  authSecret,
  googleProviderConfig,
  mailerConfig,
} from "./env.auth";
export { signedLinkSecret } from "./env.signed-link";
export {
  AIRWALLEX_KEYS,
  type AirwallexEnvConfig,
  airwallexConfig,
  airwallexEnvIssues,
} from "./env.airwallex";
export { reviewTokenSecret, trustpilotAfsAddress } from "./env.reviews";
export { opsAlertEmail } from "./env.notifications";
export {
  RISK_HASH_KEY_KEY,
  type RiskHashKey,
  TEST_RISK_HASH_KEY,
  riskHashKey,
} from "./env.risk";
export {
  FINGERPRINT_HMAC_KEY_KEY,
  type FingerprintHmacKey,
  fingerprintHmacKey,
} from "./env.referrals";
export {
  BUSINESS_ENQUIRIES_NOTIFY_EMAIL_KEY,
  FLORIST_APPLICATIONS_NOTIFY_EMAIL_KEY,
  businessEnquiriesNotifyEmail,
  floristApplicationsNotifyEmail,
} from "./env.florists";
export {
  FLORIST_INBOX_ENVIRONMENTS,
  R2_PRIVATE_BUCKET_KEY,
  floristInboxOn,
} from "./env.private-bucket";
export {
  APP_ENV_KEY,
  BUILD_ENV_KEYS,
  ENV_KEYS,
  RUNTIME_ENV_KEYS,
  EnvValidationError,
  NEXT_PUBLIC_APP_ENV_KEY,
  type ClientEnv,
  type DeploymentEnvironment,
  type EnvIssue,
  type HostPlatform,
  type LogLevel,
  type ServerEnv,
  appEnvironment,
  assertRuntimeEnv,
  clientEnvSchema,
  commitSha,
  deploymentEnvironment,
  deploymentRegion,
  formatEnvIssues,
  hostPlatform,
  serverEnvSchema,
  validateBuildEnv,
  validateEnv,
  validateRuntimeEnv,
} from "./env.schema";
export {
  CLOUDFLARE_API_TOKEN_KEY,
  CLOUDFLARE_ZONE_ID_KEY,
  type CloudflarePurgeConfig,
  parseCloudflarePurgeConfig,
} from "./cache-cloudflare";
