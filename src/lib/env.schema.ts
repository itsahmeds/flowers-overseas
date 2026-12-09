/**
 * Environment contract (spec 001 §5.2, AC-10 / AC-11, TASK-005).
 *
 * One place defines the keys, their zod shapes and their per-environment requiredness:
 *  - `clientEnvSchema` — `NEXT_PUBLIC_*` only. Inlined into the browser bundle by Next.
 *  - `serverEnvSchema` — everything else. Never reaches the browser (see `env.server.ts`).
 *
 * `assertEnv()` is called from `next.config.ts` so `pnpm build` fails before compiling anything
 * when a variable is missing or malformed. Error messages name the offending keys and **never**
 * echo a value (AC-10, spec 001 §8 "Logs / PII").
 *
 * `scripts/env-check.ts` compares `ENV_KEYS` below with `.env.example` in both directions
 * (AC-11), so a new key cannot be added to one without the other.
 *
 * This module must stay free of `server-only` and of any Next runtime import: `next.config.ts`
 * loads it in plain Node.
 */
import { z } from "zod";

// `.ts` extension: `pnpm railway:check` loads this module under plain `node` through
// `src/lib/railway.ts`, whose ESM resolver does not guess extensions.
import { BUILD_DATABASE_URL_KEY } from "./build-login.ts";
import { airwallexEnvIssues } from "./env.airwallex.ts";
import { privateBucketEnvIssues } from "./env.private-bucket.ts";
import { providerEnvIssues } from "./env.providers.ts";

/**
 * Deployment environment (spec 040 §5.2, AC-1; TASK-097). `APP_ENV` is the single signal, set by
 * whichever platform runs the app; `VERCEL_ENV` survives only as a compatibility fallback while
 * the Vercel project stays linked as a cold rollback (ADR-0018, spec 040 §13 Q5).
 *
 * `staging` is spec 040's new value: it exists on Railway, it is the florist demo environment of
 * `plan/08` §9, and it is production-like in configuration while remaining permanently `noindex`.
 */
export const deploymentEnvironments = [
  "development",
  "test",
  "preview",
  "staging",
  "production",
] as const;
export type DeploymentEnvironment = (typeof deploymentEnvironments)[number];

/** The zod shape of a `DeploymentEnvironment`, reused by both schemas and by `appEnvironment()`. */
const deploymentEnvironmentSchema = z.enum(deploymentEnvironments);

/**
 * The environments that are *deployed*: real values required, https origin required, and — for
 * the two production-like ones — the development flags refused (spec 040 AC-5).
 */
const DEPLOYED_ENVIRONMENTS: readonly DeploymentEnvironment[] = [
  "preview",
  "staging",
  "production",
];

/**
 * The environments shown to people who are not the founder, where a development affordance is a
 * defect rather than a convenience: `production` (buyers) and `staging` (the florist demos).
 */
const PRODUCTION_LIKE_ENVIRONMENTS: readonly DeploymentEnvironment[] = [
  "production",
  "staging",
];

/** The one key that decides the environment (spec 040 §5.2). */
export const APP_ENV_KEY = "APP_ENV" as const;

/** Its browser mirror, so client code can read the same value (spec 040 AC-3). */
export const NEXT_PUBLIC_APP_ENV_KEY = "NEXT_PUBLIC_APP_ENV" as const;

/**
 * What a present-but-unparseable `APP_ENV` reports. It lists the accepted values — which are
 * constants of this file — and never the received one (spec 040 AC-1, spec 001 AC-10).
 */
export const UNPARSEABLE_APP_ENV_MESSAGE = `must be one of ${deploymentEnvironments.join(" | ")}; the received value is not printed`;

/** Where the app is running. Derived, never configured; see `hostPlatform()`. */
export type HostPlatform = "vercel" | "railway" | "local";

/**
 * Values `.env.example` ships (spec 001 §13 Q10: syntactically valid dummies so a clean clone
 * builds). Accepted in `development`/`test`, rejected in `preview`/`production` — that is the
 * "per-environment requiredness" of §5.
 */
export const PLACEHOLDER_VALUES = [
  "http://localhost:3000",
  "postgres://user:pass@localhost:5432/fo",
  "postgres://user:pass@localhost:5432/fo_direct",
  "placeholder-cron-secret",
  "00000000000000000000000000000000",
  "placeholder-bucket",
  "placeholder-backups-bucket",
  "https://00000000000000000000000000000000.eu.r2.cloudflarestorage.com",
  "https://placeholder.r2.dev",
  "placeholder-r2-access-key-id",
  "placeholder-r2-secret-access-key",
] as const;

const placeholders: ReadonlySet<string> = new Set(PLACEHOLDER_VALUES);

/** Treat `KEY=` (present but empty) as absent, so optional keys can ship blank in `.env.example`. */
const emptyToUndefined = (value: unknown): unknown =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const optionalText = z.preprocess(
  emptyToUndefined,
  z.string().min(1).optional(),
);
const optionalUrl = z.preprocess(emptyToUndefined, z.url().optional());
const requiredUrl = z.url();
const requiredSecret = z.string().min(1);

/** A Postgres connection string. Shape only: no host, user or database name is prescribed. */
const postgresUrl = z
  .string()
  .min(1)
  .refine((value) => /^postgres(ql)?:\/\//.test(value), {
    message: "must be a postgres:// connection string",
  });

/** An `https://` URL. `http` is refused everywhere, not only in deployed environments. */
const httpsUrl = z.url().refine((value) => value.startsWith("https://"), {
  message: "must use https",
});

/** Base64 (standard or url-safe, padded or not) of at least 32 bytes (spec 034 AC-28). */
const base64Secret = z
  .string()
  .regex(/^[A-Za-z0-9+/_-]+={0,2}$/u, "must be base64")
  .refine(
    (value) =>
      Buffer.from(value.replace(/-/gu, "+").replace(/_/gu, "/"), "base64")
        .length >= 32,
    { message: "must decode to at least 32 bytes (`openssl rand -base64 32`)" },
  );

/** Base64 (standard or url-safe, padded or not) of exactly 32 bytes (spec 021 AC-31). */
const base64Key32 = z
  .string()
  .regex(/^[A-Za-z0-9+/_-]+={0,2}$/u, "must be base64")
  .refine(
    (value) =>
      Buffer.from(value.replace(/-/gu, "+").replace(/_/gu, "/"), "base64")
        .length === 32,
    { message: "must decode to exactly 32 bytes (`openssl rand -base64 32`)" },
  );

/** An RFC 5322 mailbox: `Name <address>` or a bare address (spec 034 §5.2, AC-28). */
const mailbox = z
  .string()
  .max(320)
  .refine(
    (value) => {
      const match = /^(?:[^<>\r\n]*<([^<>\s]+)>|([^<>\s]+))$/u.exec(
        value.trim(),
      );
      const address = match?.[1] ?? match?.[2];
      return address !== undefined && z.email().safeParse(address).success;
    },
    { message: "must be a mailbox: Name <address> or address" },
  );

/** A Pushover application token or user key: 30 characters, letters and digits (spec 025 AC-35). */
const pushoverToken = z
  .string()
  .regex(/^[A-Za-z0-9]{30}$/u, "must be a 30-character Pushover token");

/** An S3/R2 bucket name: lowercase letters, digits and dashes, 3–63 characters. */
const bucketName = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/,
    "must be a bucket name: 3-63 lowercase letters, digits or dashes",
  );

const logLevels = ["fatal", "error", "warn", "info", "debug", "trace"] as const;
export type LogLevel = (typeof logLevels)[number];

/** The two `Mailer` implementations `MAILER` may name (spec 012 §2.2; TASK-217). */
export const mailerKinds = ["resend", "capture"] as const;
export type MailerKind = (typeof mailerKinds)[number];

export const clientEnvSchema = z.object({
  /** Absolute origin of the site. Used for canonicals and absolute URLs from spec 007. */
  NEXT_PUBLIC_SITE_URL: requiredUrl,
  /**
   * Browser mirror of `APP_ENV` (spec 040 §5.2, AC-3; TASK-097). Optional: unset locally, and a
   * server bundle reads `APP_ENV` directly. `src/lib/sentry.ts` is the only reader, and only as
   * the second half of `APP_ENV ?? NEXT_PUBLIC_APP_ENV`.
   */
  NEXT_PUBLIC_APP_ENV: z.preprocess(
    emptyToUndefined,
    deploymentEnvironmentSchema.optional(),
  ),
  /**
   * Mirror of `VERCEL_ENV`. **Optional and unread by application code** since spec 040 (§5.2):
   * it stays in the contract only until the Vercel unlink of §13 Q5 deletes it, and
   * `pnpm check:no-vercel-env` is what keeps it unread.
   */
  NEXT_PUBLIC_VERCEL_ENV: z.preprocess(
    emptyToUndefined,
    deploymentEnvironmentSchema.optional(),
  ),
  /** Browser Sentry DSN. Unset ⇒ the browser SDK is a no-op (spec 001 §5, AC-13). */
  NEXT_PUBLIC_SENTRY_DSN: optionalUrl,
  /**
   * GA4 measurement id (spec 004 §2, §5.2, AC-21; TASK-050). **Optional, and unset everywhere in
   * Phase 0** — CI, local and preview — which is what makes "no third-party script loads at all"
   * a testable fact rather than a claim: with no id there is no tag element, so no request to
   * `googletagmanager.com` can be made.
   *
   * Setting it is a **RoPA-affecting act**: Google becomes an active processor
   * (`docs/compliance/ropa.md` row 4) and the privacy policy must already name it. The shape is
   * pinned so a container id (`GTM-…`) or a Universal Analytics property (`UA-…`) cannot be
   * pasted in by mistake — either would load a tag that ignores Consent Mode v2's defaults in a
   * way we have not tested.
   */
  NEXT_PUBLIC_GA4_MEASUREMENT_ID: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .regex(
        /^G-[A-Z0-9]{6,16}$/,
        "must be a GA4 measurement id, `G-XXXXXXXXXX`",
      )
      .optional(),
  ),
  /**
   * Commit SHA, readable from the browser bundle: the Sentry release for client events
   * (TASK-007). `VERCEL_GIT_COMMIT_SHA` is server-side only, so without this mirror browser
   * events would have no release. Optional: absent locally.
   */
  NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA: optionalText,
});

/** `PUBLISH_TARGET`'s values (spec 012b §5.2 "env"); `src/lib/publish.ts` parses the same set. */
export const PUBLISH_TARGET_KINDS = ["railway", "fake", "none"] as const;

export const serverEnvSchema = z.object({
  /**
   * Pooled Postgres connection string — Neon, Frankfurt `aws-eu-central-1`, PgBouncer transaction
   * mode (spec 002 §2, AC-1, ADR-0015). Every web request uses this one; `src/lib/db.ts` (spec 002,
   * TASK-014) is the only module allowed to construct a client from it.
   */
  DATABASE_URL: postgresUrl,
  /**
   * Direct (unpooled) Postgres connection string for the same database — migrations, `db:check`,
   * pg-boss and the nightly backup workflow, none of which may run through a transaction-mode
   * pooler (spec 002 §2, AC-1). Separate key rather than a derived string: Neon's pooled and
   * direct hostnames differ, and deriving one from the other silently breaks on a provider change.
   */
  DATABASE_URL_UNPOOLED: postgresUrl,
  /**
   * Cloudflare account id that owns the R2 buckets — the 32-hex prefix of the S3 endpoint
   * (spec 002 §2 "Jobs, storage seam, probes", ADR-0015). Shape-checked so a token, a bucket name
   * or a full URL pasted here fails the build instead of producing 401s at runtime.
   */
  R2_ACCOUNT_ID: z
    .string()
    .regex(
      /^[0-9a-f]{32}$/,
      "must be the 32-character hex Cloudflare account id",
    ),
  /** Public media bucket (EU jurisdiction). Images and their variants; no database bytes. */
  R2_BUCKET: bucketName,
  /**
   * Private bucket for the nightly `pg_dump` artefacts, 30-day lifecycle rule (spec 002 AC-25).
   * Never public: the dump contains personal data once real orders exist.
   */
  R2_BACKUPS_BUCKET: bucketName,
  /** S3-compatible endpoint of the account, `https://<account>.eu.r2.cloudflarestorage.com`. */
  R2_S3_ENDPOINT: httpsUrl,
  /** R2 access key id of the scoped `flowersoverseas-app` token (object read/write). SECRET. */
  R2_ACCESS_KEY_ID: requiredSecret,
  /** R2 secret access key of the same token. SECRET — never logged, never in an error message. */
  R2_SECRET_ACCESS_KEY: requiredSecret,
  /** Public base URL media is served from (the r2.dev dev URL until a CDN hostname exists). */
  R2_PUBLIC_BASE_URL: httpsUrl,
  /**
   * Neon API key for the daily compute/storage usage probe (spec 002 AC-24). **Optional**: with it
   * unset the job logs one `info` line and succeeds, so no environment is blocked on it.
   */
  NEON_API_KEY: optionalText,
  /** Neon project id, read by the same probe and by the runbooks. Optional. */
  NEON_PROJECT_ID: optionalText,
  /** Neon branch the URLs above point at (`production`). Documentation for operators. Optional. */
  NEON_BRANCH: optionalText,
  /** Server/edge Sentry DSN. Unset ⇒ no-op (spec 001 §5, AC-13). */
  SENTRY_DSN: optionalUrl,
  /** Source-map upload token. CI only, never needed for a local or preview build. */
  SENTRY_AUTH_TOKEN: optionalText,
  /**
   * Shared secret for the internal cron routes (spec 002 §5.2, AC-23; TASK-024): the caller sends
   * it in the `x-internal-cron-secret` header to `GET /api/internal/db-health` and
   * `POST /api/internal/jobs/tick`, compared in constant time (`src/jobs/internal.ts`). SECRET.
   */
  INTERNAL_CRON_SECRET: requiredSecret,
  /**
   * The HMAC key spec 005's signed price quotes are signed with (spec 005 §13 Q5, spec 010 §2
   * "Money", §8 "Security"; TASK-200). SECRET — never logged, never in an error message, never in
   * a URL. At least 32 characters (`openssl rand -hex 32` gives 64).
   *
   * **Optional at server start, required at use.** Absent in `development` and `test`, quotes are
   * signed with a clearly-named development key; absent in a deployed environment, the first quote
   * throws naming this key (`quoteSigningSecret()` below). It is not a boot requirement because
   * no request issues a quote until spec 010's start route (TASK-203): making it one now would
   * fail every deployment's healthcheck before the key has a reader.
   */
  QUOTE_SIGNING_SECRET: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .min(32, "must be at least 32 characters (`openssl rand -hex 32`)")
      .optional(),
  ),
  /**
   * The secret the shared sign-in core (spec 012 §2.2, §5.2; TASK-217) hashes sign-in tokens with
   * and Auth.js signs its CSRF token with. SECRET — never logged, never in a URL. At least 32
   * characters (`openssl rand -hex 32`).
   *
   * **Optional at server start, required at use**, for `QUOTE_SIGNING_SECRET`'s reason: absent in
   * `development` and `test`, a clearly-named development secret is used; absent in a deployed
   * environment, the first sign-in throws naming this key (`authSecret()` below). Required at boot
   * once the founder has set it on Railway (spec 012 §12 founder action 3; TASK-223).
   */
  AUTH_SECRET: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .min(32, "must be at least 32 characters (`openssl rand -hex 32`)")
      .optional(),
  ),
  /**
   * The HMAC key of the buyer's signed links (spec 018 §5.2 `src/lib/signed-link.ts`, §12 founder
   * action 1; TASK-337): tracking, invoice download, privacy and export links. SECRET: never
   * logged, never in a URL. At least 32 characters (`openssl rand -hex 32`). Distinct from
   * spec 016's florist links and spec 011's sign-in tokens, which have their own secrets.
   *
   * **Optional at server start, required at use**, for `AUTH_SECRET`'s reason: absent in
   * `development` and `test`, a clearly-named development secret signs; absent in a deployed
   * environment, the first signed link throws naming this key (`signedLinkSecret()`).
   */
  SIGNED_LINK_SECRET: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .min(32, "must be at least 32 characters (`openssl rand -hex 32`)")
      .optional(),
  ),
  /**
   * Resend API key for the sign-in mail of both surfaces (spec 012 §2.2, ADR-0013; TASK-217).
   * SECRET. Read only by `resendMailer` through `mailerConfig()`; required at use where the mailer
   * is `resend` (staging and production by default).
   */
  RESEND_API_KEY: optionalText,
  /**
   * "Continue with Google" (spec 018 §14 A-founder-2026-10-25a S.2; TASK-413): this environment's
   * OAuth client id and secret (SECRET). Both or neither; a button renders only with both, and
   * PR environments carry neither. Checked as a group by `providerEnvIssues()`.
   */
  AUTH_GOOGLE_ID: optionalText,
  AUTH_GOOGLE_SECRET: optionalText,
  /**
   * "Continue with Apple" (S.2): the Services ID, the team id, the key id and the `.p8` PEM
   * (SECRET, newlines as `\n`). All four or none; the key must be a PKCS#8 P-256 private key.
   */
  AUTH_APPLE_ID: optionalText,
  AUTH_APPLE_TEAM_ID: optionalText,
  AUTH_APPLE_KEY_ID: optionalText,
  AUTH_APPLE_PRIVATE_KEY: optionalText,
  /**
   * Stripe secret key (test `sk_test_` or production's restricted `rk_live_`; spec 013 §5.2
   * "Keys and environments"; TASK-260). SECRET. Optional until the founder opens the Stripe
   * account (spec 013 §12 action 1); required at use: without it the webhook endpoint answers 503
   * and stores nothing. A live prefix outside production is refused (AC-10).
   */
  STRIPE_SECRET_KEY: optionalText,
  /**
   * The signing secret of the environment's one Stripe webhook endpoint (`whsec_…`; spec 013
   * §5.2 "Webhook inbox"; TASK-260). SECRET: never logged, never in an error. Required at use, as
   * `STRIPE_SECRET_KEY`.
   */
  STRIPE_WEBHOOK_SECRET: optionalText,
  /**
   * Stripe publishable key (`pk_test_` outside production, `pk_live_` there; spec 013 §5.2
   * "Payment step"; TASK-262). Not secret: step 3 hands it to the Payment Element. Optional until
   * the Stripe account exists; without it no Stripe payment step registers, so the checkout stays
   * `demo` or `closed`. A live prefix outside production is refused (AC-10).
   */
  STRIPE_PUBLISHABLE_KEY: optionalText,
  /**
   * The Airwallex fallback processor (spec 014 §5.2 "Environment variables", AC-10; TASK-500):
   * `AIRWALLEX_ENV` (`demo` | `prod`), the client id, the API key (SECRET) and the webhook secret
   * (SECRET). All four or none, checked as a group by `airwallexEnvIssues()`; `prod` only in
   * production, `demo` never there. With none set no Airwallex step registers.
   */
  AIRWALLEX_ENV: optionalText,
  AIRWALLEX_CLIENT_ID: optionalText,
  AIRWALLEX_API_KEY: optionalText,
  AIRWALLEX_WEBHOOK_SECRET: optionalText,
  /**
   * The signing secret of the environment's Resend webhook (`whsec_…`, Svix's scheme; spec 016
   * §5.2 "Resend webhooks", §12 "Env contract"; TASK-335). SECRET: never logged, never in an
   * error. Optional at boot, required at use: without it `POST /api/webhooks/resend` answers 503
   * and stores nothing.
   */
  RESEND_WEBHOOK_SECRET: optionalText,
  /**
   * The sender of the sign-in mail, `Name <address>` or a bare address on the domain verified in
   * Resend (spec 012 §2.2; TASK-217). Not secret. Required at use where the mailer is `resend`.
   */
  EMAIL_FROM: optionalText,
  /**
   * Which `Mailer` sends (spec 012 §2.2; TASK-217): `resend` or `capture`. **Absent means the
   * environment's default**: `resend` in `staging` and `production`, `capture` in `development`,
   * `test` and `preview`. `capture` is refused in `staging` and `production` at boot, so a
   * configuration mistake cannot swallow every sign-in link there.
   */
  MAILER: z.preprocess(emptyToUndefined, z.enum(mailerKinds).optional()),
  /**
   * The HMAC key of the review link (spec 022a §5.2 "The review link", AC-33; TASK-368): the
   * token is `HMAC-SHA256(REVIEW_TOKEN_SECRET, inviteId)`, base64url, and only its SHA-256 is
   * stored. SECRET: never logged, never in an error message. At least 32 characters
   * (`openssl rand -hex 32`).
   *
   * **Optional at server start, required at use**, for `AUTH_SECRET`'s reason: absent in
   * `development` and `test`, a clearly-named development key is used; absent in a deployed
   * environment, the first review link throws naming this key (`reviewTokenSecret()`); the
   * development key itself is refused at boot in a deployed environment. A boot requirement would
   * fail every deployment's healthcheck before the invitation (TASK-370) has a reader.
   */
  REVIEW_TOKEN_SECRET: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .min(32, "must be at least 32 characters (`openssl rand -hex 32`)")
      .optional(),
  ),
  /**
   * Trustpilot's automatic feedback (AFS) address for this business (spec 022a §13 Q2, AC-10,
   * AC-33; TASK-368): with the `reviews.trustpilot` flag on, B9 is BCC'd to it. Optional: unset,
   * no B9 carries a BCC. Not secret, but configuration only, never a literal in code.
   */
  TRUSTPILOT_AFS_ADDRESS: z.preprocess(emptyToUndefined, z.email().optional()),
  /**
   * The founder's address for order alerts and WhatsApp-ready copies (spec 016 §5.2 A1 and W, §12
   * "Env contract"; TASK-331). Not secret, but configuration only, never a literal in code.
   * **Optional at server start, required at use**: absent in `development` and `test`, a
   * `.invalid` placeholder is used (the capturing mailer never sends); absent in a deployed
   * environment, the first ops message throws naming this key (`opsAlertEmail()`), and the
   * dispatcher retries it.
   */
  OPS_ALERT_EMAIL: z.preprocess(emptyToUndefined, z.email().optional()),
  /**
   * The founder alert push channel (spec 025 §2 "Env", §5.6, AC-12, AC-35; TASK-488): the
   * Pushover application token and the founder's user key, both 30-character Pushover tokens.
   * SECRET: sent only in the POST body to `api.pushover.net`, never logged, never in Sentry, never
   * in an error message. **Optional**: with either unset every push is recorded `skipped`
   * (`not_configured`), one `warn` per process says so, and the alert email is still sent. The
   * founder sets them in Railway (§12 step 8); no agent handles them.
   */
  PUSHOVER_APP_TOKEN: z.preprocess(emptyToUndefined, pushoverToken.optional()),
  PUSHOVER_USER_KEY: z.preprocess(emptyToUndefined, pushoverToken.optional()),
  /** Spec 025 §5.5 "Escalation": a second person's Pushover key, paged 15 minutes into an unacknowledged P1. Optional (§13 Q3). SECRET. */
  PUSHOVER_BACKUP_USER_KEY: z.preprocess(
    emptyToUndefined,
    pushoverToken.optional(),
  ),
  /**
   * Spec 025 §2 "Dead man's switch", AC-27: the healthchecks.io ping URL the minute tick GETs
   * after a tick that reached the database with `alerts.monitor` fresh. An `https` URL. SECRET in
   * effect (anyone with it can ping), so never logged. Optional: unset, no heartbeat is sent and
   * one `info` line per process says so.
   */
  ALERT_HEARTBEAT_URL: z.preprocess(emptyToUndefined, httpsUrl.optional()),
  /** Spec 025 AC-28: pinged once after each daily summary is sent. Optional; `https`; never logged. */
  ALERT_SUMMARY_HEARTBEAT_URL: z.preprocess(
    emptyToUndefined,
    httpsUrl.optional(),
  ),
  /**
   * The key of `contactHmac` (spec 034 §5.2 "Env", AC-28; TASK-449): base64 of at least 32
   * random bytes (`openssl rand -base64 32`). The basket reminder's consent proof, suppression and
   * per-address gap know an email only as HMAC-SHA256 under this key. SECRET: never logged. Never
   * rotated except on compromise (`docs/runbooks/basket-reminders.md`). **Optional at boot, read
   * at use**: absent in `development` and `test`, a fixed test secret is used; absent in a
   * deployed environment, the box is not shown and the scan refuses (`basket_reminder.scan_refused
   * {reason: 'env'}`).
   */
  CONTACT_HMAC_SECRET: z.preprocess(emptyToUndefined, base64Secret.optional()),
  /**
   * The key of the fraud pre-checks' identity hashes (spec 021 §5.2 "Normalisation and hashing",
   * AC-31; TASK-493): base64 of exactly 32 random bytes (`openssl rand -base64 32`), different per
   * environment. An email, card fingerprint or address reaches the risk tables only as
   * HMAC-SHA-256 under this key. SECRET: never logged. Rotating it forgets every hash
   * (`docs/runbooks/fraud-review.md`). **Optional at boot, read at use** (`riskHashKey()`): absent
   * in `development` and `test`, a fixed test key is used; absent in a deployed environment, the
   * identity checks are skipped and logged (`risk.hash_key_missing`) while the pause still applies.
   */
  RISK_HASH_KEY: z.preprocess(emptyToUndefined, base64Key32.optional()),
  /**
   * The company's US Employer Identification Number (spec 041 §14 A-founder-2026-10-23 clause 6,
   * AC-37, AC-40; ADR-0021): `NN-NNNNNNN`, optional, absent until the IRS issues it. Kept out of
   * the public repository and out of `CompanySchema`, so no page, view model, JSON-LD node or log
   * line can reach it; nothing but this schema reads it today. Not secret, but never displayed.
   */
  COMPANY_US_EIN: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .regex(/^\d{2}-\d{7}$/u, "must be an EIN such as `12-3456789`")
      .optional(),
  ),
  /**
   * The key of the card fingerprint HMAC (spec 050 §5.1 `payment.card_fingerprint_hmac`, AC-47;
   * TASK-484): at least 32 bytes (`openssl rand -hex 32`), different per environment. The
   * provider's card fingerprint reaches the database only as HMAC-SHA-256 under this key, for the
   * referral self-referral and repeat-card checks. SECRET: never logged. **Optional at boot, read
   * at use** (`fingerprintHmacKey()`): absent in `development` and `test`, a fixed test key is
   * used; absent in a deployed environment, no fingerprint is stored and the card checks are
   * skipped (the email and phone checks still apply).
   */
  FINGERPRINT_HMAC_KEY: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .refine(
        (value) => Buffer.byteLength(value, "utf8") >= 32,
        "must be at least 32 bytes (`openssl rand -hex 32`)",
      )
      .optional(),
  ),
  /**
   * The sender of the basket reminder (spec 034 §5.2 "Mailer", §13 Q7, AC-14; TASK-450): a
   * mailbox (`Name <address>` or a bare address) on the marketing subdomain verified in Resend.
   * Not secret. Optional at boot, read at use, with `CONTACT_HMAC_SECRET`'s rule.
   */
  MARKETING_MAIL_FROM: z.preprocess(emptyToUndefined, mailbox.optional()),
  /**
   * Where each stored florist application is emailed (spec 011 §2 "The founder alert", §12, §13
   * Q8; TASK-213). Not secret. Optional at boot, resolved at use by
   * `floristApplicationsNotifyEmail()`: unset in `production` with the form on, the alert fails
   * as a Sentry warning and the application is still stored; unset elsewhere, no alert is sent.
   */
  FLORIST_APPLICATIONS_NOTIFY_EMAIL: z.preprocess(
    emptyToUndefined,
    z.email().max(254).optional(),
  ),
  /**
   * Where each stored business enquiry is emailed (spec 048 §2 "The founder alert", §13 Q7;
   * TASK-479). Not secret. Optional at boot and resolved at use by
   * `businessEnquiriesNotifyEmail()`, the florist alert's rule: a malformed value is refused
   * everywhere; unset in `production` the alert fails as a Sentry warning and the enquiry is still
   * stored; unset elsewhere, no alert is sent.
   */
  BUSINESS_ENQUIRIES_NOTIFY_EMAIL: z.preprocess(
    emptyToUndefined,
    z.email().max(254).optional(),
  ),
  /**
   * GA4 Measurement Protocol API secret (spec 023 §5.2 "Environment", AC-27; TASK-491). SECRET:
   * server only, never logged, never in a URL that leaves the process unscrubbed (the logger and
   * Sentry redact `api_secret`). **Optional**, and accepted only beside
   * `NEXT_PUBLIC_GA4_MEASUREMENT_ID` (`validateRuntimeEnv` below); unset, the `analytics.ga4`
   * handler records every delivery as skipped `not_configured`. Created and pasted into Railway
   * by the founder (§12 step 9); no agent handles it. Read at use by `src/lib/env.analytics.ts`.
   */
  GA4_API_SECRET: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .regex(/^[A-Za-z0-9_-]{8,128}$/u, "must be a GA4 API secret")
      .optional(),
  ),
  /**
   * Validate each Measurement Protocol body at `/debug/mp/collect` before sending it (spec 023
   * §5.2 "Validation on staging", AC-26; TASK-491). Optional; only `"true"` turns it on, and
   * `validateRuntimeEnv` refuses `"true"` in production.
   */
  GA4_MP_VALIDATE: z.preprocess(
    emptyToUndefined,
    z.enum(["true", "false"]).optional(),
  ),
  /**
   * The environment's publish target (spec 012b §2.3, §5.2 "env", AC-29; TASK-295 reads it,
   * TASK-301 declares it): `railway` in `staging` and `production` once the founder has created
   * the environment's project token (§12 founder action 5), `none` on every PR environment and
   * wherever Publish must be absent, `fake` in tests only (refused in `production` and `staging`
   * below). **Optional, absent means `none`**: Publish is then absent with the reason shown, and
   * structural catalogue changes wait for the next release. Not secret.
   */
  PUBLISH_TARGET: z.preprocess(
    emptyToUndefined,
    z.enum(PUBLISH_TARGET_KINDS).optional(),
  ),
  /**
   * Railway's environment-scoped **project token** (spec 012b §2.3, §8 "Security", AC-29): sent
   * in the `Project-Access-Token` header to deploy the environment's tracked branch head, and able
   * to deploy only its own environment. SECRET: kept in the Railway variable store, never logged,
   * never in the client bundle, never a build argument. **Optional**; accepted as configured only
   * beside `PUBLISH_TARGET=railway` (`publishTargetIssues` below refuses `railway` without it in a
   * deployed environment). Read at use by `selectPublishTarget()` in `src/lib/publish.ts`.
   */
  RAILWAY_PUBLISH_TOKEN: optionalText,
  /** Logger threshold (`src/lib/logger.ts`). */
  LOG_LEVEL: z.enum(logLevels).default("info"),
  /**
   * The environment this deployment *is* (spec 040 §5.2, AC-1; TASK-097): set by Railway, by the
   * Vercel env store and by CI, read by `appEnvironment()` and by nothing else. Optional, because
   * unset must mean `development` — and therefore `noindex` — rather than a build failure on a
   * clean clone. A value that is present and does **not** parse is a build failure, which is the
   * point: a typo like `prod` must not quietly produce a `development` build that then passes the
   * placeholder guard it was supposed to fail.
   */
  APP_ENV: z.preprocess(
    emptyToUndefined,
    deploymentEnvironmentSchema.optional(),
  ),
  /**
   * Injected by Vercel; read-through only, and since spec 040 only as `appEnvironment()`'s
   * compatibility fallback while the Vercel project stays linked (§13 Q5). Absent on Railway.
   */
  VERCEL_ENV: z.preprocess(
    emptyToUndefined,
    deploymentEnvironmentSchema.optional(),
  ),
  /** Injected by Vercel; the Sentry release. Absent locally. */
  VERCEL_GIT_COMMIT_SHA: optionalText,
  /**
   * Add the `en-XA` / `ar-XB` pseudo-locales to the routing table (spec 003 §2 "Pseudo-locales",
   * §8 "Security", §13 Q6, AC-29; TASK-042). `"true"` on a preview — that is where Playwright's
   * visual and a11y suites run — and locally; **refused in `production`** by `validateEnv()`
   * below, so a pseudo-locale route cannot reach a buyer through a configuration mistake.
   * Absent counts as `"false"`, so production needs no value at all.
   */
  ENABLE_PSEUDO_LOCALES: z.preprocess(
    emptyToUndefined,
    z.enum(["true", "false"]).optional(),
  ),
  /**
   * Whether the Content-Security-Policy stays report-only (spec 004 §5.2 and §14 A2, AC-23,
   * ADR-0016; TASK-046, TASK-058).
   *
   * **Absent means `true`**, so report-only is what a forgotten variable gets: the policy is
   * collected as evidence at `/api/csp-report` first and enforced once the reports are clean. Only
   * the exact string `"false"` enforces, so a typo cannot half-enable enforcement.
   *
   * Since TASK-058 it is a **run-time** key: the static `Content-Security-Policy-Report-Only`
   * header is always sent and does not read it; `src/lib/csp-cache-handler.ts` reads it at server
   * start and, on `"false"`, adds an enforcing `Content-Security-Policy` to every cached HTML
   * document — the static policy plus the hashes of that document's flight blocks. So it is not a build
   * argument, the flip needs a restart and no rebuild, and `docs/runbooks/csp-enforce.md` is the
   * procedure. `cspEnforced()` in `src/lib/csp-response.ts` is its run-time mirror, pinned
   * against `cspReportOnly()` below by `tests/unit/csp-response.test.ts`.
   */
  CSP_REPORT_ONLY: z.preprocess(
    emptyToUndefined,
    z.enum(["true", "false"]).optional(),
  ),
  /**
   * Serve the component gallery at `/dev/components` (spec 004 §2 "Component gallery", §12
   * "Environments", AC-28; TASK-045). `"true"` locally and on previews — the gallery is the
   * cheapest visual-regression and axe surface, and it is where the founder's florist demos see
   * the components in every state — and **refused in `production`** by `validateEnv()` below, so
   * a development affordance cannot reach a buyer through a configuration mistake. Absent counts
   * as `"false"`, so production needs no value at all; the route itself answers 404 when it is
   * off (`src/app/(dev)/dev/components/page.tsx`).
   */
  ENABLE_DEV_UI: z.preprocess(
    emptyToUndefined,
    z.enum(["true", "false"]).optional(),
  ),
});

/**
 * The build's one credential (spec 012b §2.0 item 2, §5.2 "env", AC-4, AC-29): `next build` reads
 * the database through `DATABASE_BUILD_URL`, a login of the read-only `app_build` role. It is a
 * Railway **build** variable of `web` in `staging` and `production` (§12 founder action 4) and the
 * `Dockerfile`'s one credential `ARG`, so it is neither a public build key (`BUILD_ENV_KEYS`: it
 * must never be inlined) nor a runtime key (`RUNTIME_ENV_KEYS`: the server never connects with
 * it; `src/lib/db.ts` is the only module that does, and only while the build runs). Optional:
 * unset, a deployment builds and serves the repository files (TASK-294's fallback). SECRET.
 */
export const buildCredentialEnvSchema = z.object({
  [BUILD_DATABASE_URL_KEY]: z.preprocess(
    emptyToUndefined,
    postgresUrl.optional(),
  ),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** Every key the schemas know, sorted. The contract `scripts/env-check.ts` enforces (AC-11). */
export const ENV_KEYS: readonly string[] = [
  ...Object.keys(clientEnvSchema.shape),
  ...Object.keys(serverEnvSchema.shape),
  ...Object.keys(buildCredentialEnvSchema.shape),
].sort();

/**
 * The build's credential keys (above): graded by `validateBuildEnv()` for shape, declared in the
 * `Dockerfile`'s build stage as an `ARG` (never an `ENV`), and in neither `BUILD_ENV_KEYS` nor
 * `RUNTIME_ENV_KEYS` (`tests/unit/container.test.ts` pins the three-way partition).
 */
export const BUILD_CREDENTIAL_ENV_KEYS: readonly string[] = Object.keys(
  buildCredentialEnvSchema.shape,
).sort();

/**
 * The keys a **build** consumes, and therefore the only keys `next build` may demand (spec 001
 * §14 A17, spec 040 §14 A1; TASK-135).
 *
 * `APP_ENV` (the per-environment headers `next.config.ts` bakes in) plus the `NEXT_PUBLIC_*` set
 * (inlined into the browser bundle by Next). Nothing else is readable from a compiled artefact,
 * so nothing else has any business being present while the artefact is produced — which is what
 * makes `docker build` credential-free: the `Dockerfile` declares an `ARG` for exactly this set
 * and for no secret, because a build argument survives in the build stage's layer history.
 *
 * `tests/unit/container.test.ts` pins this list against the `Dockerfile`'s `ARG` set **and**
 * against `RUNTIME_ENV_KEYS`, so a key added to `serverEnvSchema` cannot re-enter the build gate
 * without the pin failing.
 */
export const BUILD_ENV_KEYS: readonly string[] = [
  APP_ENV_KEY,
  ...Object.keys(clientEnvSchema.shape),
].sort();

/**
 * Everything else: the server-only keys — credentials among them — asserted at **server start**
 * instead of at build (spec 001 §14 A17). A miss there fails `/api/health`, and therefore the
 * Railway healthcheck, so the deployment never takes traffic: fail-closed, one step later than
 * the build, and without a credential ever entering an image layer.
 */
export const RUNTIME_ENV_KEYS: readonly string[] = Object.keys(
  serverEnvSchema.shape,
)
  .filter((key) => key !== APP_ENV_KEY)
  .sort();

/**
 * Keys that must carry a real value once deployed (not a `.env.example` placeholder), split the
 * same way as the gate: the origin is inlined into the bundle and is judged at build time, the
 * credentials are judged at server start.
 */
const BUILD_REAL_VALUE_REQUIRED = ["NEXT_PUBLIC_SITE_URL"] as const;

const RUNTIME_REAL_VALUE_REQUIRED = [
  "DATABASE_URL",
  "DATABASE_URL_UNPOOLED",
  "INTERNAL_CRON_SECRET",
  "R2_ACCOUNT_ID",
  "R2_BUCKET",
  "R2_BACKUPS_BUCKET",
  "R2_S3_ENDPOINT",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_PUBLIC_BASE_URL",
] as const;

/** Both halves, in the order the report has always printed them. */
export const REAL_VALUE_REQUIRED: readonly string[] = [
  ...BUILD_REAL_VALUE_REQUIRED,
  ...RUNTIME_REAL_VALUE_REQUIRED,
];

export type EnvSource = Readonly<Record<string, string | undefined>>;

/**
 * The environment, resolved without throwing. `unparseable` is `true` when `APP_ENV` is present
 * and is not one of the five values — the case `appEnvironment()` turns into a build failure and
 * `validateEnv()` turns into an issue naming the key.
 *
 * Kept separate so `validateEnv()` can keep its contract ("pure: no throw, no value in the
 * output") while `appEnvironment()` keeps AC-1's.
 */
function resolveEnvironment(source: EnvSource): {
  environment: DeploymentEnvironment;
  unparseable: boolean;
} {
  // 1. `APP_ENV`, when it parses. Blank counts as absent, like every other optional key.
  const raw = source[APP_ENV_KEY];
  if (raw !== undefined && raw.trim() !== "") {
    const parsed = deploymentEnvironmentSchema.safeParse(raw.trim());
    if (parsed.success) return { environment: parsed.data, unparseable: false };
    return { environment: "development", unparseable: true };
  }
  // 2. `VERCEL_ENV`, `preview`/`production` only — the compatibility path for the cold Vercel
  //    fallback (spec 040 §13 Q5) and the **only** remaining read of that key in the codebase,
  //    which `pnpm check:no-vercel-env` enforces.
  const vercelEnv = source["VERCEL_ENV"];
  if (vercelEnv === "preview" || vercelEnv === "production") {
    return { environment: vercelEnv, unparseable: false };
  }
  // 3./4. `NODE_ENV === "test"`, else `development` — which is `noindex`, i.e. fail-closed.
  return {
    environment: source["NODE_ENV"] === "test" ? "test" : "development",
    unparseable: false,
  };
}

/**
 * The deployment environment (spec 040 §5.2, AC-1; TASK-097). **The one reader** of the
 * environment signal; every call site that used to branch on `VERCEL_ENV` goes through here.
 *
 * Resolution order, fail-closed at every step:
 *
 *  1. `APP_ENV`, when it parses as one of the five values.
 *  2. `VERCEL_ENV`, when `APP_ENV` is absent and it parses as `preview` or `production`.
 *  3. `NODE_ENV === "test"` ⇒ `test`.
 *  4. Otherwise `development` — which is `noindex` (`src/lib/robots-headers.ts`), so an unset
 *     `APP_ENV` on a new host is safe in the only direction that matters.
 *
 * A present-but-unparseable `APP_ENV` **throws** `EnvValidationError` naming the key and printing
 * no value: a typo like `prod` must not quietly produce a `development` build that then passes
 * the placeholder guard it was supposed to fail (spec 040 §5.2, AC-1).
 */
export function appEnvironment(source: EnvSource): DeploymentEnvironment {
  const { environment, unparseable } = resolveEnvironment(source);
  if (unparseable) {
    throw new EnvValidationError(
      [{ key: APP_ENV_KEY, message: UNPARSEABLE_APP_ENV_MESSAGE }],
      "development",
    );
  }
  return environment;
}

/**
 * @deprecated Spec 040 §5.2 renamed this to `appEnvironment()`. Kept as a re-export for one PR —
 * PR #62's env contract and spec 007's `isIndexingEnvironment()` land in the same window — and
 * deleted by the Vercel unlink of §13 Q5.
 */
export const deploymentEnvironment = appEnvironment;

/**
 * Where the app is running (spec 040 §5.2). Derived from what the platform injects: Vercel sets
 * `VERCEL=1`, Railway sets `RAILWAY_ENVIRONMENT_NAME`, a laptop sets neither.
 *
 * It exists for exactly three callers — the `vercel.live` row of the CSP (`allowsPreviewFeedback`),
 * the build-output shape in `next.config.ts` (standalone everywhere but Vercel, whose own tracer
 * reads `.next/next-server.js.nft.json`; spec 040 §14 A2, TASK-135)
 * and the CI preview-URL discovery of spec 040 §5.5. **Nothing else in the application may branch
 * on it**: the environment is `appEnvironment()`, and a second axis of behaviour keyed on the
 * host is how a codebase becomes host-specific again.
 */
export function hostPlatform(source: EnvSource): HostPlatform {
  if (source["VERCEL"] === "1") return "vercel";
  const railway = source["RAILWAY_ENVIRONMENT_NAME"];
  if (railway !== undefined && railway.trim() !== "") return "railway";
  return "local";
}

/**
 * The commit this deployment was built from, or `undefined` (spec 040 §5.2). Railway first, then
 * the Vercel server variable, then its `NEXT_PUBLIC_` mirror — the only one a browser bundle can
 * read. Reading the platform SHAs **here**, in one of the two modules the grep gate exempts, is
 * what lets `src/app/api/health/route.ts` and `src/lib/sentry.ts` stay host-agnostic.
 */
export function commitSha(source: EnvSource): string | undefined {
  const values = [
    source["RAILWAY_GIT_COMMIT_SHA"],
    source["VERCEL_GIT_COMMIT_SHA"],
    source["NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA"],
  ];
  return values.find((value) => value !== undefined && value.trim() !== "");
}

/**
 * The region this replica runs in, or `undefined` off a platform that names one (spec 040 §5.3,
 * AC-31; TASK-098). Railway injects `RAILWAY_REPLICA_REGION` (`europe-west4` for Amsterdam);
 * Vercel injects `VERCEL_REGION`. Both reads live here, in one of the two modules
 * `pnpm check:no-vercel-env` exempts, so `/api/health` stays host-agnostic — and so the region in
 * the health body is an observed fact about the running replica, never the declared one from
 * `config/railway.json`, which is the whole point of reporting it.
 */
export function deploymentRegion(source: EnvSource): string | undefined {
  const values = [source["RAILWAY_REPLICA_REGION"], source["VERCEL_REGION"]];
  return values.find((value) => value !== undefined && value.trim() !== "");
}

/** The key that switches the pseudo-locales on, and its only enabling value. */
export const PSEUDO_LOCALES_KEY = "ENABLE_PSEUDO_LOCALES" as const;

/** The key that decides whether the CSP is enforced or only reported (ADR-0016, TASK-046). */
export const CSP_REPORT_ONLY_KEY = "CSP_REPORT_ONLY" as const;

/** The key that turns the GA4 tag on by carrying a measurement id (spec 004 AC-21, TASK-050). */
export const GA4_MEASUREMENT_ID_KEY = "NEXT_PUBLIC_GA4_MEASUREMENT_ID" as const;

/**
 * The configured GA4 measurement id, or `undefined` (spec 004 AC-21, TASK-050).
 *
 * Pure: the caller passes the environment. A value that is not a well-formed GA4 id is treated as
 * **absent** rather than passed through, so a typo, a `GTM-…` container id or a stray quote leaves
 * the site in its Phase 0 state — no tag, no third-party origin in the CSP — instead of loading
 * something that answers 404 and putting `googletagmanager.com` in the policy for nothing.
 * `clientEnvSchema` rejects the same values at build time; this function is what `next.config.ts`
 * and the loader read, and it must not throw on a malformed value in a deployed environment where
 * the build has already succeeded.
 */
export function ga4MeasurementId(source: EnvSource): string | undefined {
  const raw = source[GA4_MEASUREMENT_ID_KEY]?.trim();
  if (raw === undefined || raw === "") return undefined;
  return /^G-[A-Z0-9]{6,16}$/.test(raw) ? raw : undefined;
}

/**
 * Whether the CSP stays report-only (spec 004 AC-23, ADR-0016). The server reads the same key
 * through `cspEnforced()` in `src/lib/csp-response.ts`, which a cache handler loaded outside the
 * bundle can import; the two are pinned to the same answer by `tests/unit/csp-response.test.ts`
 * (TASK-058).
 *
 * Pure: the caller passes the environment. **Only the exact string `"false"` enforces**; anything
 * else — absent, blank, `"true"`, a typo — reports. That asymmetry is deliberate: a
 * misconfiguration must not silently start blocking scripts on a live shop, and a Report-Only
 * header that should have been enforcing is visible in the `/api/csp-report` evidence.
 */
export function cspReportOnly(source: EnvSource): boolean {
  return source[CSP_REPORT_ONLY_KEY] !== "false";
}

/** The key that switches the component gallery on. */
export const DEV_UI_KEY = "ENABLE_DEV_UI" as const;

/**
 * Whether the `en-XA` / `ar-XB` pseudo-locales are part of the locale registry
 * (`src/config/locales.ts`). Pure: the caller passes the environment, nothing is read here.
 * Anything other than the exact string `"true"` is off, so a typo cannot half-enable them, and
 * `validateEnv()` refuses `"true"` in production regardless.
 */
export function pseudoLocalesEnabled(source: EnvSource): boolean {
  return source[PSEUDO_LOCALES_KEY] === "true";
}

/**
 * Whether `/dev/components` exists (spec 004 AC-28). Pure: the caller passes the environment.
 * Anything other than the exact string `"true"` is off, so a typo cannot half-enable the gallery,
 * and `validateEnv()` refuses `"true"` in production regardless.
 */
export function devUiEnabled(source: EnvSource): boolean {
  return source[DEV_UI_KEY] === "true";
}

/** A validation problem. `key` is safe to print; values are never captured. */
export interface EnvIssue {
  readonly key: string;
  readonly message: string;
}

export interface EnvValidationResult {
  readonly issues: readonly EnvIssue[];
  readonly client: ClientEnv | undefined;
  readonly server: ServerEnv | undefined;
}

/**
 * Defence in depth for AC-10: zod messages describe the shape ("expected string, received
 * undefined", "Invalid URL") and never the received value, but a custom `refine` message or a
 * future zod release could. Any substring equal to an actual environment value is replaced, so no
 * value can reach stdout even if a message is changed later.
 */
export function scrubValues(message: string, source: EnvSource): string {
  let scrubbed = message;
  for (const value of Object.values(source)) {
    if (typeof value !== "string" || value.length < 4) continue;
    while (scrubbed.includes(value))
      scrubbed = scrubbed.replace(value, "[redacted]");
  }
  return scrubbed;
}

function collect(error: z.ZodError, source: EnvSource): EnvIssue[] {
  return error.issues.map((issue) => ({
    key: issue.path.map(String).join(".") || "(unknown)",
    message: scrubValues(issue.message, source),
  }));
}

/**
 * The build half of the contract: `APP_ENV` and the `NEXT_PUBLIC_*` set — the keys the compiled
 * artefact actually carries (spec 001 §14 A17, spec 040 §14 A1; TASK-135).
 *
 * Pure: no `process.env` read, no throw, no value in the output. This is what `next.config.ts`
 * runs, so a container build needs `BUILD_ENV_KEYS` and nothing else.
 */
export function validateBuildEnv(source: EnvSource): {
  readonly issues: readonly EnvIssue[];
  readonly client: ClientEnv | undefined;
} {
  const { environment, unparseable } = resolveEnvironment(source);
  const issues: EnvIssue[] = [];

  // A typo in `APP_ENV` is reported here as well as by the schema, because this is the function
  // `assertBuildEnv()` calls: the build must fail naming the key (spec 040 AC-1). `APP_ENV` is a
  // build key because `next.config.ts` bakes the per-environment headers from it (§5.2).
  if (unparseable) {
    issues.push({ key: APP_ENV_KEY, message: UNPARSEABLE_APP_ENV_MESSAGE });
  }

  const clientResult = clientEnvSchema.safeParse(source);
  if (!clientResult.success)
    issues.push(...collect(clientResult.error, source));

  // Spec 012b AC-4, AC-29: the build's database login, shape only (a `postgres://` string). The
  // connection itself is `src/lib/db.ts`'s, which also refuses a malformed value at first read.
  const credentialResult = buildCredentialEnvSchema.safeParse(source);
  if (!credentialResult.success)
    issues.push(...collect(credentialResult.error, source));

  if (DEPLOYED_ENVIRONMENTS.includes(environment)) {
    // The origin is inlined into every canonical and every absolute URL in the bundle, so a
    // placeholder or an http origin is baked in at build time and must fail *the build*.
    for (const key of BUILD_REAL_VALUE_REQUIRED) {
      const value = source[key];
      if (value !== undefined && placeholders.has(value)) {
        issues.push({
          key,
          message: `must be a real value in ${environment}, not the .env.example placeholder`,
        });
      }
    }
    const siteUrl = source["NEXT_PUBLIC_SITE_URL"];
    if (siteUrl !== undefined && !siteUrl.startsWith("https://")) {
      issues.push({
        key: "NEXT_PUBLIC_SITE_URL",
        message: `must use https in ${environment}`,
      });
    }
  }

  return {
    issues,
    client: clientResult.success ? clientResult.data : undefined,
  };
}

/**
 * The runtime half: every server-only key (`RUNTIME_ENV_KEYS`) and the two development flags that
 * are refused in production-like environments. Asserted at **server start**, not at build — the
 * image must build without a credential (spec 001 §14 A17, spec 040 §14 A1; TASK-135).
 *
 * Pure: no `process.env` read, no throw, no value in the output.
 */
export function validateRuntimeEnv(source: EnvSource): {
  readonly issues: readonly EnvIssue[];
  readonly server: ServerEnv | undefined;
} {
  const { environment } = resolveEnvironment(source);
  const issues: EnvIssue[] = [];

  const serverResult = serverEnvSchema.safeParse(source);
  if (!serverResult.success) {
    // `serverEnvSchema` also rejects a bad `APP_ENV`, but that key is graded by the build half
    // above — once, with the message that lists the accepted values and prints no received one.
    // One key, one line, and never in two reports.
    issues.push(
      ...collect(serverResult.error, source).filter(
        (issue) => issue.key !== APP_ENV_KEY,
      ),
    );
  }

  // §8 "Security" / AC-29: pseudo-locales are a *development* affordance. Refusing them in the
  // boot assertion is what makes "a pseudo-locale route cannot be exposed to buyers by
  // configuration mistake" fail-closed: the flag is a *runtime* variable on Railway (it is not a
  // build argument, so it never reaches `docker build`), and a deployment that carries it never
  // answers `/api/health` and therefore never takes traffic. Checked against the production-like
  // environments only: a preview is password-protected and `noindex`, and is where the visual and
  // a11y suites run (§13 Q6).
  if (
    PRODUCTION_LIKE_ENVIRONMENTS.includes(environment) &&
    pseudoLocalesEnabled(source)
  ) {
    issues.push({
      key: PSEUDO_LOCALES_KEY,
      message: `must not be \`true\` in ${environment}: the en-XA/ar-XB pseudo-locales are refused there (spec 003 §2, §8; spec 040 AC-5 adds staging, which is shown to florists). Unset it or set it to \`false\`.`,
    });
  }

  // AC-28, the same reasoning as the pseudo-locales above and the same enforcement point: the
  // gallery is a development surface, and refusing the flag at boot makes "the gallery cannot be
  // served in production" a failed healthcheck rather than a code review. Previews are
  // password-protected and `noindex` (§12).
  if (
    PRODUCTION_LIKE_ENVIRONMENTS.includes(environment) &&
    devUiEnabled(source)
  ) {
    issues.push({
      key: DEV_UI_KEY,
      message: `must not be \`true\` in ${environment}: the /dev/components gallery is refused there (spec 004 §2, AC-28; spec 040 AC-5 adds staging, which is shown to florists). Unset it or set it to \`false\`.`,
    });
  }

  // `/break 201` hole 5, at boot: the committed development quote key is refused as a configured
  // value wherever `quoteSigningSecret()` would refuse it. An absent key stays a use-time error
  // (`/review 201` ruling: optional at boot until TASK-203 issues the first quote).
  if (
    source[QUOTE_SIGNING_SECRET_KEY] === DEVELOPMENT_QUOTE_SIGNING_SECRET &&
    (DEPLOYED_ENVIRONMENTS.includes(environment) ||
      source["NODE_ENV"] === "production")
  ) {
    issues.push({
      key: QUOTE_SIGNING_SECRET_KEY,
      message: `must not be the committed development key in ${environment}; generate one with \`openssl rand -hex 32\``,
    });
  }

  // Spec 012 §2.2 (TASK-217): the capturing mailer keeps every sign-in link in memory and serves
  // it to the e2e suite, so it is refused where real people sign in; and the committed
  // development auth secret is refused wherever `authSecret()` would refuse it.
  if (
    PRODUCTION_LIKE_ENVIRONMENTS.includes(environment) &&
    source[MAILER_KEY]?.trim() === "capture"
  ) {
    issues.push({
      key: MAILER_KEY,
      message: `must not be \`capture\` in ${environment}: sign-in mail goes through Resend there (spec 012 §2.2). Unset it or set it to \`resend\`.`,
    });
  }
  if (
    source[AUTH_SECRET_KEY] === DEVELOPMENT_AUTH_SECRET &&
    (DEPLOYED_ENVIRONMENTS.includes(environment) ||
      source["NODE_ENV"] === "production")
  ) {
    issues.push({
      key: AUTH_SECRET_KEY,
      message: `must not be the committed development secret in ${environment}; generate one with \`openssl rand -hex 32\``,
    });
  }

  if (
    source[SIGNED_LINK_SECRET_KEY] === DEVELOPMENT_SIGNED_LINK_SECRET &&
    (DEPLOYED_ENVIRONMENTS.includes(environment) ||
      source["NODE_ENV"] === "production")
  ) {
    issues.push({
      key: SIGNED_LINK_SECRET_KEY,
      message: `must not be the committed development secret in ${environment}; generate one with \`openssl rand -hex 32\``,
    });
  }

  // Spec 022a AC-33 (TASK-368): the committed development review key is refused as a configured
  // value wherever `reviewTokenSecret()` would refuse it. An absent key stays a use-time error.
  if (
    source[REVIEW_TOKEN_SECRET_KEY] === DEVELOPMENT_REVIEW_TOKEN_SECRET &&
    (DEPLOYED_ENVIRONMENTS.includes(environment) ||
      source["NODE_ENV"] === "production")
  ) {
    issues.push({
      key: REVIEW_TOKEN_SECRET_KEY,
      message: `must not be the committed development key in ${environment}; generate one with \`openssl rand -hex 32\``,
    });
  }

  // Spec 018 S.2, AC-67 (TASK-413): a partial Google or Apple group, or an Apple key that is not
  // a PKCS#8 P-256 private key, fails where real buyers sign in. No group at all passes.
  if (PRODUCTION_LIKE_ENVIRONMENTS.includes(environment)) {
    issues.push(...providerEnvIssues(source));
  }

  issues.push(...liveStripeKeyIssues(source, environment));
  issues.push(...airwallexEnvIssues(source, environment));
  issues.push(...ga4ServerKeyIssues(source, environment));
  issues.push(...publishTargetIssues(source, environment));
  // Spec 011 §12 (TASK-567): where the florist inbox is on, its photos need the private bucket.
  issues.push(...privateBucketEnvIssues(source, environment));

  if (DEPLOYED_ENVIRONMENTS.includes(environment)) {
    // Spec 002 AC-2: there is no escape hatch any more. The opt-out spec 001 carried existed only
    // because no database existed to point at; with Neon and R2 provisioned, a deployed
    // environment carrying a `.env.example` placeholder is a misconfiguration and fails — at the
    // boot assertion since TASK-135, naming the offending keys and no value.
    for (const key of RUNTIME_REAL_VALUE_REQUIRED) {
      const value = source[key];
      if (value !== undefined && placeholders.has(value)) {
        issues.push({
          key,
          message: `must be a real value in ${environment}, not the .env.example placeholder`,
        });
      }
    }
  }

  return {
    issues,
    server: serverResult.success ? serverResult.data : undefined,
  };
}

/** The publish target (spec 012b §5.2 "env"). */
export const PUBLISH_TARGET_KEY = "PUBLISH_TARGET" as const;

/** The environment-scoped Railway project token (spec 012b §5.2 "env"). Server only. */
export const RAILWAY_PUBLISH_TOKEN_KEY = "RAILWAY_PUBLISH_TOKEN" as const;

/**
 * Spec 012b §2.3, §8 "Security", AC-29 (TASK-301): `fake` never builds, so a Publish against it
 * would wait out its 30 minutes and time out; it is a test target and is refused where florists
 * and buyers are (`production`, `staging`). `railway` without its project token could only fail,
 * so a deployed environment carrying it is refused at boot (the old deployment keeps serving).
 * Every issue names the key, never the value.
 */
function publishTargetIssues(
  source: EnvSource,
  environment: DeploymentEnvironment,
): EnvIssue[] {
  const issues: EnvIssue[] = [];
  const target = source[PUBLISH_TARGET_KEY]?.trim();
  if (target === "fake" && PRODUCTION_LIKE_ENVIRONMENTS.includes(environment)) {
    issues.push({
      key: PUBLISH_TARGET_KEY,
      message: `must not be \`fake\` in ${environment}: the fake target builds nothing (spec 012b §2.3). Set \`railway\` with its project token, or \`none\`.`,
    });
  }
  const token = source[RAILWAY_PUBLISH_TOKEN_KEY];
  if (
    target === "railway" &&
    DEPLOYED_ENVIRONMENTS.includes(environment) &&
    (token === undefined || token.trim() === "")
  ) {
    issues.push({
      key: RAILWAY_PUBLISH_TOKEN_KEY,
      message: `is required in ${environment} while ${PUBLISH_TARGET_KEY} is \`railway\`: create the environment's project token in Railway (spec 012b §12 founder action 5), or set ${PUBLISH_TARGET_KEY} to \`none\`.`,
    });
  }
  return issues;
}

/** The GA4 Measurement Protocol secret (spec 023 AC-27). Server only. */
export const GA4_API_SECRET_KEY = "GA4_API_SECRET" as const;

/** The staging validation switch (spec 023 AC-26). */
export const GA4_MP_VALIDATE_KEY = "GA4_MP_VALIDATE" as const;

/** A browser-inlined copy of the secret: refused whatever its value (spec 023 AC-27). */
export const GA4_PUBLIC_SECRET_KEY = "NEXT_PUBLIC_GA4_API_SECRET" as const;

/**
 * Spec 023 §5.2 "Environment", AC-26, AC-27 (TASK-491): the secret only with a measurement id; no
 * `NEXT_PUBLIC_` copy of it (Next would inline it into the browser bundle); no validation calls
 * in production. Every issue names the key, never the value.
 */
function ga4ServerKeyIssues(
  source: EnvSource,
  environment: DeploymentEnvironment,
): EnvIssue[] {
  const issues: EnvIssue[] = [];
  const present = (key: string): boolean => {
    const value = source[key];
    return typeof value === "string" && value.trim() !== "";
  };
  if (present(GA4_API_SECRET_KEY) && ga4MeasurementId(source) === undefined) {
    issues.push({
      key: GA4_API_SECRET_KEY,
      message: `is accepted only with ${GA4_MEASUREMENT_ID_KEY} set (spec 023 §5.2); set the measurement id beside it or unset the secret`,
    });
  }
  if (
    GA4_PUBLIC_SECRET_KEY in source &&
    source[GA4_PUBLIC_SECRET_KEY] !== undefined
  ) {
    issues.push({
      key: GA4_PUBLIC_SECRET_KEY,
      message: `must not exist: a NEXT_PUBLIC_ variable is inlined into the browser bundle; the secret is ${GA4_API_SECRET_KEY}, server only (spec 023 AC-27)`,
    });
  }
  if (
    environment === "production" &&
    source[GA4_MP_VALIDATE_KEY]?.trim() === "true"
  ) {
    issues.push({
      key: GA4_MP_VALIDATE_KEY,
      message:
        "must not be `true` in production: validation calls are for staging (spec 023 AC-26). Unset it.",
    });
  }
  return issues;
}

/**
 * The prefixes of Stripe's **live** credentials (spec 010 AC-2, spec 013 AC-10; TASK-255): the
 * secret key, the restricted key production holds (spec 013 §5.2, "Keys and environments") and
 * the publishable key. A live key moves real money, so only `production` may carry one.
 */
export const LIVE_STRIPE_KEY_PREFIXES = [
  "sk_live_",
  "rk_live_",
  "pk_live_",
] as const;

/**
 * A live Stripe key anywhere in the environment outside `production` is refused (spec 013 AC-10,
 * T-10; spec 010 AC-2). Every value is scanned, not a named key: a live key pasted into the wrong
 * variable, or into a variable the contract does not declare yet, is refused all the same. The
 * issue names the key and the prefix, never the value.
 */
function liveStripeKeyIssues(
  source: EnvSource,
  environment: DeploymentEnvironment,
): EnvIssue[] {
  if (environment === "production") return [];
  const issues: EnvIssue[] = [];
  for (const [key, value] of Object.entries(source)) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    const prefix = LIVE_STRIPE_KEY_PREFIXES.find((live) =>
      trimmed.startsWith(live),
    );
    if (prefix === undefined) continue;
    issues.push({
      key,
      message: `must not hold a live Stripe key (\`${prefix}…\`) in ${environment}: live keys belong to production only (spec 013 AC-10). Use a test key here.`,
    });
  }
  return issues;
}

/**
 * Validate a raw environment, both halves at once. Pure: no `process.env` read, no throw, no value
 * in the output. This is the whole 29-key contract — what `pnpm env:check`, `envReport()` and the
 * module-load parse of `env.server.ts` use; the *build* uses `validateBuildEnv()` alone.
 */
export function validateEnv(source: EnvSource): EnvValidationResult {
  const build = validateBuildEnv(source);
  const runtime = validateRuntimeEnv(source);
  return {
    issues: [...build.issues, ...runtime.issues],
    client: build.client,
    server: runtime.server,
  };
}

/**
 * The server-start half of the gate (spec 001 §14 A17, spec 040 §14 A1; TASK-135). Throws
 * `EnvValidationError` naming the offending server-only keys and printing no value.
 *
 * It lives in this module — not in `env.assert.ts` — because `instrumentation.ts` calls it and is
 * bundled for the edge runtime as well as for Node, where `env.assert.ts`'s `@next/env` loader
 * (`process.cwd()`) is not available. No loader is needed at server start: Next has already read
 * the `.env*` files by the time instrumentation runs, and a container has none to read.
 *
 * The caller passes the source, so this file keeps its "no `process.env` read" rule.
 */
export function assertRuntimeEnv(source: EnvSource): void {
  const { issues } = validateRuntimeEnv(source);
  if (issues.length > 0) {
    const { environment } = resolveEnvironment(source);
    throw new EnvValidationError(issues, environment);
  }
}

/** The quote-signing key's name (spec 005 §13 Q5, spec 010 §8; TASK-200). */
export const QUOTE_SIGNING_SECRET_KEY = "QUOTE_SIGNING_SECRET" as const;

/**
 * The key quotes are signed with where no real one is configured: `development` and `test` only.
 * **Not a secret, and named so it cannot be mistaken for one.** A quote signed with it authorises
 * nothing outside a laptop or a test run, and `quoteSigningSecret()` refuses it everywhere else.
 */
export const DEVELOPMENT_QUOTE_SIGNING_SECRET =
  "phase-0-development-quote-secret-not-a-production-key";

/**
 * The key spec 005's `quote()` and `verifyQuote()` sign with (spec 005 §13 Q5, spec 010 §2
 * "Money", §8 "Security"; TASK-200). Pure apart from the throw: the caller passes the source.
 *
 *  - `QUOTE_SIGNING_SECRET` set and well-formed: that value, in every environment.
 *  - set but malformed (shorter than 32 characters): throws `EnvValidationError` naming the key.
 *  - unset in `development` or `test`, with `NODE_ENV` not `production` and `APP_ENV` absent or
 *    parseable: `DEVELOPMENT_QUOTE_SIGNING_SECRET`.
 *  - unset, or set to the development key, anywhere else (a deployed environment, a production
 *    Node process whose `APP_ENV` is missing, an unparseable `APP_ENV`): throws
 *    `EnvValidationError` naming the key. A server never signs a price with a key that is
 *    committed to the repository.
 *
 * No value is ever printed: the errors name the key and the environment only.
 */
export function quoteSigningSecret(source: EnvSource): string {
  const { environment, unparseable } = resolveEnvironment(source);
  const parsed = serverEnvSchema.shape.QUOTE_SIGNING_SECRET.safeParse(
    source[QUOTE_SIGNING_SECRET_KEY],
  );
  if (!parsed.success) {
    throw new EnvValidationError(
      collect(parsed.error, source).map((issue) => ({
        key: QUOTE_SIGNING_SECRET_KEY,
        message: issue.message,
      })),
      environment,
    );
  }
  // The development key is allowed only where the environment is *positively* a laptop or a test
  // run (`/break 201` hole 5). `resolveEnvironment()` falls back to `development` when `APP_ENV`
  // is missing, which is safe for indexing (`noindex`) and unsafe for signing: a production
  // server whose `APP_ENV` did not reach the runtime would sign with a key committed to the
  // repository. So a production Node build (`NODE_ENV=production`, which `next build` and
  // `next start` always set) and an unparseable `APP_ENV` never get it.
  const developmentKeyAllowed =
    (environment === "development" || environment === "test") &&
    source["NODE_ENV"] !== "production" &&
    !unparseable;
  if (
    parsed.data !== undefined &&
    (developmentKeyAllowed || parsed.data !== DEVELOPMENT_QUOTE_SIGNING_SECRET)
  ) {
    return parsed.data;
  }
  if (parsed.data === undefined && developmentKeyAllowed) {
    return DEVELOPMENT_QUOTE_SIGNING_SECRET;
  }
  throw new EnvValidationError(
    [
      {
        key: QUOTE_SIGNING_SECRET_KEY,
        message: `must be set to a real secret before a price quote is signed outside development and test (\`openssl rand -hex 32\`; spec 005 §13 Q5, spec 010 §8)`,
      },
    ],
    environment,
  );
}

/** Human-readable, value-free report (AC-10). */
export function formatEnvIssues(
  issues: readonly EnvIssue[],
  environment: DeploymentEnvironment,
): string {
  const lines = [
    `Invalid environment (${environment}). ${String(issues.length)} problem(s); values are never printed:`,
    ...issues.map((issue) => `  - ${issue.key}: ${issue.message}`),
    "Fix .env.local (see .env.example) or the platform env store, then rebuild.",
  ];
  return lines.join("\n");
}

export class EnvValidationError extends Error {
  readonly keys: readonly string[];

  constructor(issues: readonly EnvIssue[], environment: DeploymentEnvironment) {
    super(formatEnvIssues(issues, environment));
    this.name = "EnvValidationError";
    this.keys = issues.map((issue) => issue.key);
  }
}

/**
 * Throw `EnvValidationError` unless `source` satisfies both schemas. Used by `assertEnv()` and by
 * the module-load parse in `env.server.ts` / `env.client.ts`.
 */
export function parseEnv(source: EnvSource): {
  client: ClientEnv;
  server: ServerEnv;
  environment: DeploymentEnvironment;
} {
  const { environment } = resolveEnvironment(source);
  const result = validateEnv(source);
  if (result.issues.length > 0 || !result.client || !result.server) {
    throw new EnvValidationError(result.issues, environment);
  }
  return { client: result.client, server: result.server, environment };
}

/** The sign-in core's secret's name (spec 012 §2.2; TASK-217). */
export const AUTH_SECRET_KEY = "AUTH_SECRET" as const;
/** The signed-link secret's name (spec 018 §5.2; TASK-337). */
export const SIGNED_LINK_SECRET_KEY = "SIGNED_LINK_SECRET" as const;
/**
 * The key buyer links are signed with where no real one is configured: `development` and `test`
 * only. **Not a secret**, named so it cannot be mistaken for one; `signedLinkSecret()` refuses it
 * everywhere else, and `validateEnv()` refuses it in every deployed environment.
 */
export const DEVELOPMENT_SIGNED_LINK_SECRET =
  "phase-0-development-signed-link-secret-not-a-production-key";
/** The mailer switch's name (spec 012 §2.2; TASK-217). */
export const MAILER_KEY = "MAILER" as const;
/** The founder's alert address's name (spec 016 §12; TASK-331). */
export const OPS_ALERT_EMAIL_KEY = "OPS_ALERT_EMAIL" as const;

/** Where ops messages go in `development` and `test` when `OPS_ALERT_EMAIL` is unset. */
export const DEVELOPMENT_OPS_ALERT_EMAIL = "ops-alerts@localhost.invalid";

/** The review link's key's name (spec 022a §5.2, AC-33; TASK-368). */
export const REVIEW_TOKEN_SECRET_KEY = "REVIEW_TOKEN_SECRET" as const;

/**
 * The key review links are signed with where no real one is configured: `development` and `test`
 * only. **Not a secret**, named so it cannot be mistaken for one; `reviewTokenSecret()` refuses it
 * everywhere else, and so does the boot check in a deployed environment.
 */
export const DEVELOPMENT_REVIEW_TOKEN_SECRET =
  "phase-1-development-review-token-key-not-for-production";

/**
 * The secret sign-in tokens are hashed with where no real one is configured: `development` and
 * `test` only. **Not a secret**, named so it cannot be mistaken for one; `authSecret()` refuses
 * it everywhere else.
 */
export const DEVELOPMENT_AUTH_SECRET =
  "phase-0-development-auth-secret-not-a-production-key";
