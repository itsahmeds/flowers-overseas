/**
 * Sentry options and the PII scrubber (spec 001 §5, §8 item 1, AC-13, TASK-005).
 *
 * Exported separately from the `sentry.*.config.ts` entrypoints so `beforeSend` is unit-testable
 * without initialising the SDK (T-14).
 *
 * Facts encoded here:
 * - Sentry is a **no-op when the DSN is unset**: `sentryOptions()` returns `undefined` and the
 *   entrypoints skip `Sentry.init`, so `Sentry.getClient()` stays `undefined` and `pnpm build`
 *   needs neither network nor auth token.
 * - `sendDefaultPii: false`, release = the commit SHA of whichever platform built the image
 *   (`RAILWAY_GIT_COMMIT_SHA`, else `VERCEL_GIT_COMMIT_SHA`, else its `NEXT_PUBLIC_` mirror,
 *   which is the only one a browser bundle can read), environment = `APP_ENV` (spec 001 §11,
 *   spec 040 §5.2 / AC-32; TASK-097).
 * - **Server and edge only.** TASK-043 deleted `instrumentation-client.ts` and
 *   `sentry.client.config.ts`: the browser SDK, plus the copy of zod it pulled in through this
 *   module's `./logger` import, measured 72 KB gzipped of the 297 KB `/` shipped, against a
 *   120 KB client-JS budget (spec 004 §13 Q8, accepted; recorded in `docs/architecture.md` §4 and
 *   spec 003 §14 A12). Nothing in this file changed for it — `sentryOptions()`, the `NEXT_PUBLIC_` release
 *   mirror and `beforeSend` are runtime-agnostic on purpose, so spec 013 re-adds a client
 *   entrypoint scoped to the checkout routes without touching the scrubber. `setLocaleTag` is
 *   called from a Server Component (`src/app/[locale]/layout.tsx`), so importing this module
 *   there adds nothing to the client bundle.
 * - Every string value `redact()` reaches, and `request.url`, passes the logger's email/phone
 *   scan (`scrubText`, spec 001 §14 A20, AC-54): a match becomes `[REDACTED:email]` or
 *   `[REDACTED:phone]`. The key list is unchanged.
 * - `beforeSend` drops request cookies, request bodies and IPs, and redacts every key on the
 *   logger's PII list — the same list, imported, never re-typed (spec 001 §8) — **at any depth**
 *   in `extra`, `tags`, `user`, `contexts`, `breadcrumbs[].data` and the request headers
 *   (hardening from the review of PR #5, TASK-007).
 * - Free-text fields that can quote user input (`message`, `breadcrumbs[].message`,
 *   `exception.values[].value`) are replaced wholesale with `"[REDACTED]"`. That is the same rule
 *   `redact()` already applies to `Error.message` in the logger, and §8's key list spells
 *   `message` (the gift message) explicitly. The cost is that a captured event groups by
 *   exception `type` and stack rather than by text; the alternative is shipping an untested
 *   pattern matcher and hoping. Spec 025 revisits this when alerts exist.
 * - **Tokens** (spec 018 AC-14; TASK-339): the tracking link's path token and a signed link's
 *   `?t=` are replaced by `:token` (`scrubUrlTokens`, `./url-tokens.ts`) in `request.url`, the
 *   transaction name and every string of the breadcrumbs (a navigation's `from`/`to`, a fetch's
 *   `url`). The query string is dropped whole, as before.
 * - **Search words** (spec 045 §2.8, AC-23; TASK-403): a `q` value becomes `:q`
 *   (`scrubSearchTerms`, `./url-tokens.ts`) in every string of the same places and of `extra`,
 *   `tags` and `contexts` (a span's `url.full` or `url.query`), in `beforeSend` and, for the SDK's
 *   own buffer, in `beforeBreadcrumb`.
 * - Org region: EU (`de.sentry.io`), spec 001 §13 Q6. The region lives in the DSN the founder
 *   pastes into the Vercel env store; no code depends on it.
 */
import { captureMessage, getCurrentScope } from "@sentry/nextjs";
import type { Breadcrumb, ErrorEvent, EventHint } from "@sentry/nextjs";

import { REDACTED, isRedactedLogKey, redact, scrubText } from "./logger";
import { scrubSearchTerms, scrubUrlTokens } from "./url-tokens.ts";

/**
 * Tags that may be attached to an event, with the reason each is not PII (spec 003 §11).
 * `locale` is one of a handful of language codes taken from the URL path — it identifies a
 * language, not a person, and it is already a first-class logger field (spec 001 §5.2). It
 * survives `beforeSend` because it is absent from the PII key list, which is asserted rather than
 * assumed (`tests/unit/sentry-before-send.test.ts`).
 *
 * `signal` is the second, added by spec 005 §11 (TASK-069): the name of a business condition
 * (`catalog.fx_stale`, …) taken from a **closed set of constants in the source**, never from
 * input. It has to be a tag rather than the event message because `beforeSend` replaces free text
 * wholesale with `"[REDACTED]"` — a deliberate rule (the gift message is free text too), so the
 * only way a signal stays groupable in Sentry is a key nobody can put a person's data into.
 *
 * `alert` and `order_id` are spec 013 §11's (TASK-254): the name of an alert raised at the point of
 * failure (`captureAlert`, a constant at every call site, for the reason `signal` is a tag), and
 * the order it concerns, a UUID that identifies an order, not a person.
 */
export const NON_PII_TAGS = ["locale", "signal", "alert", "order_id"] as const;

/**
 * Tag the current Sentry scope with the resolved locale so error volumes can be read per locale
 * (spec 003 §11). A no-op when no client is initialised, which is the Phase 0 default (no DSN).
 * Nothing else about the request is tagged: no country, no user agent, no header value.
 */
export function setLocaleTag(locale: string): void {
  getCurrentScope().setTag("locale", locale);
}

/**
 * Report a condition that is not an error but silently produces a wrong result if nobody looks
 * (spec 005 §11's three pricing signals are the first three: a stale FX snapshot, a missing price
 * row, an ambiguous one).
 *
 * A no-op when no client is initialised, which is the Phase 0 default (no DSN) — the SDK's
 * `captureMessage` returns an event id and sends nothing. The caller logs the same fields through
 * `src/lib/logger.ts` regardless, so the signal is never *only* in Sentry.
 *
 * `signal` is a **constant** at every call site and is carried as the `signal` tag as well as the
 * message: `beforeSend` replaces free text wholesale with `"[REDACTED]"` (the gift message is free
 * text too, so the rule is right), and the tag is what survives it and keeps the three conditions
 * apart in Sentry. `fields` are attached as `extra` and pass the same key-based scrubber as any
 * other event data; callers pass a bounded field set of their own (spec 005's is
 * `CATALOG_LOG_FIELDS`).
 */
export function captureWarning(
  signal: string,
  fields: Readonly<Record<string, unknown>> = {},
): void {
  captureMessage(signal, {
    level: "warning",
    tags: { signal },
    extra: { ...fields },
  });
}

/**
 * Report one of the two database guards of spec 012 §2.3 (`AUDIT_ACTION_MISSING`,
 * `STATUS_FLIP_OUTSIDE_ADMIN`) at level `error` (§11: either means a bug or a bypass attempt).
 * The same shape as `captureWarning`: `signal` is a constant from `src/lib/db.ts`, carried as the
 * tag that survives `beforeSend`; `fields` hold the request id and the role, never a value.
 */
export function captureGuardError(
  signal: string,
  fields: Readonly<Record<string, unknown>> = {},
): void {
  captureMessage(signal, {
    level: "error",
    tags: { signal },
    extra: { ...fields },
  });
}

/**
 * Raise an **alert** at the point of failure (spec 013 §11): an error-level event whose `alert`
 * tag is the alert's name, plus `order_id` where one exists; Sentry's alert rule forwards it to
 * email and WhatsApp (`plan/08`). Both tags are on `NON_PII_TAGS`: the name is a constant at
 * every call site (`outbox.dead`, `payment.amount_mismatch`, …), and an order id is a UUID, not
 * personal data (spec 013 §11). `fields` go to `extra` and pass the same key-based scrubber as any
 * other event data. A no-op when no client is initialised (no DSN); the caller logs the same
 * fields through `src/lib/logger.ts` regardless.
 *
 * `options.fingerprint` (spec 013 AC-39, TASK-264): a monitor that raises the same alert on every
 * minute tick passes `[alert, order_id]`, so every tick for one order groups into one Sentry issue
 * rather than the default grouping by message and stack. Without it, Sentry's default applies.
 */
export function captureAlert(
  alert: string,
  fields: Readonly<Record<string, unknown>> & {
    readonly order_id?: string;
  } = {},
  options: { readonly fingerprint?: readonly string[] } = {},
): void {
  captureMessage(alert, {
    level: "error",
    ...(options.fingerprint === undefined
      ? {}
      : { fingerprint: [...options.fingerprint] }),
    tags: {
      alert,
      ...(fields.order_id === undefined ? {} : { order_id: fields.order_id }),
    },
    extra: { ...fields },
  });
}

/**
 * A webhook refused for its signature or timestamp (spec 016 §5.2 "Resend webhooks", §11;
 * TASK-335): a warning fingerprinted `webhook-signature:{provider}`, so every refusal of one
 * provider groups into one issue and Sentry's rule (`webhook-signature:*`, 3 events in 15 minutes)
 * can count them. The fingerprint is also the `signal` tag, a constant built from a closed provider
 * name, never from input. No header, body or secret is attached.
 */
export function captureWebhookSignatureRejected(
  provider: "resend" | "stripe" | "mollie",
  fields: Readonly<Record<string, unknown>> = {},
): void {
  const fingerprint = `webhook-signature:${provider}`;
  captureMessage(fingerprint, {
    level: "warning",
    fingerprint: [fingerprint],
    tags: { signal: fingerprint },
    extra: { ...fields },
  });
}

/** The subset of a Sentry event this module touches. Structural, so no SDK types are needed. */
export interface ScrubbableEvent {
  request?: {
    cookies?: unknown;
    data?: unknown;
    headers?: Record<string, unknown>;
    query_string?: unknown;
    url?: string;
    method?: string;
  };
  user?: { ip_address?: string | null; [key: string]: unknown };
  extra?: Record<string, unknown>;
  tags?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  breadcrumbs?: unknown;
  exception?: { values?: unknown };
  message?: unknown;
  [key: string]: unknown;
}

/** Copy without the named keys. Avoids unused destructuring bindings. */
function omit(value: object, keys: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {
    ...(value as Record<string, unknown>),
  };
  for (const key of keys) delete out[key];
  return out;
}

/**
 * Deep key-based scrub of a record: every PII key becomes `"[REDACTED]"` at any depth, using the
 * logger's list and its cycle handling (`redact()`), not a second implementation.
 */
function scrubRecord(record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    out[scrubText(key)] = isRedactedLogKey(key) ? REDACTED : redact(value);
  }
  return out;
}

/** `breadcrumbs[]`: deep-scrub `data` and drop the free-text `message` (see the module note). */
function scrubBreadcrumbs(breadcrumbs: unknown): unknown {
  if (!Array.isArray(breadcrumbs)) return redact(breadcrumbs);
  return breadcrumbs.map((crumb) => {
    if (crumb === null || typeof crumb !== "object") return redact(crumb);
    const record = crumb as Record<string, unknown>;
    return {
      ...scrubRecord(record),
      ...("message" in record ? { message: REDACTED } : {}),
    };
  });
}

/** `exception.values[]`: keep `type` and `stacktrace`, drop the free-text `value`. */
function scrubException(exception: { values?: unknown }): {
  values?: unknown;
} {
  const { values } = exception;
  if (!Array.isArray(values)) return { ...exception, values: redact(values) };
  return {
    ...exception,
    values: values.map((value) => {
      if (value === null || typeof value !== "object") return redact(value);
      const record = value as Record<string, unknown>;
      return {
        ...scrubRecord(record),
        ...("value" in record ? { value: REDACTED } : {}),
      };
    }),
  };
}

/** A URL (or any string) with its tokens and its search words replaced. */
function scrubUrl(text: string): string {
  return scrubSearchTerms(scrubUrlTokens(text));
}

/** Every string at any depth passed through `fn` (arrays and plain records walked). */
function mapStringsDeep(
  value: unknown,
  fn: (text: string) => string,
  seen = new WeakSet<object>(),
): unknown {
  if (typeof value === "string") return fn(value);
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return value;
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => mapStringsDeep(item, fn, seen));
  }
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    out[key] = mapStringsDeep(item, fn, seen);
  }
  return out;
}

/** Every string at any depth with its URL tokens and search words replaced. */
function scrubTokensDeep(value: unknown): unknown {
  return mapStringsDeep(value, scrubUrl);
}

/** Remove PII from an event before it leaves the process. Returns a scrubbed copy. */
export function beforeSend<T extends ScrubbableEvent>(event: T): T {
  const scrubbed: T = { ...event };

  if (scrubbed.request) {
    const { headers, url } = scrubbed.request;
    // Cookies, bodies and query strings can carry anything; drop rather than parse. The URL is
    // kept for diagnosis, through the email/phone scan (spec 001 §14 A20, AC-54).
    scrubbed.request = {
      ...omit(scrubbed.request, ["cookies", "data", "query_string", "headers"]),
      ...(headers === undefined ? {} : { headers: scrubRecord(headers) }),
      ...(typeof url === "string" ? { url: scrubUrl(scrubText(url)) } : {}),
    };
  }

  if (scrubbed.user) {
    scrubbed.user = scrubRecord(omit(scrubbed.user, ["ip_address"]));
  }

  // A span's `url.full`, `url.query` or `http.query` can sit in any of these (spec 045 AC-23).
  if (scrubbed.extra) {
    scrubbed.extra = scrubTokensDeep(scrubRecord(scrubbed.extra)) as Record<
      string,
      unknown
    >;
  }
  if (scrubbed.tags) {
    scrubbed.tags = scrubTokensDeep(scrubRecord(scrubbed.tags)) as Record<
      string,
      unknown
    >;
  }
  if (scrubbed.contexts) {
    scrubbed.contexts = scrubTokensDeep(
      scrubRecord(scrubbed.contexts),
    ) as Record<string, unknown>;
  }
  if (scrubbed.breadcrumbs !== undefined) {
    scrubbed.breadcrumbs = scrubTokensDeep(
      scrubBreadcrumbs(scrubbed.breadcrumbs),
    );
  }
  if (typeof scrubbed["transaction"] === "string") {
    (scrubbed as Record<string, unknown>)["transaction"] = scrubUrl(
      scrubbed["transaction"],
    );
  }
  if (scrubbed.exception) {
    scrubbed.exception = scrubException(scrubbed.exception);
  }
  if (scrubbed.message !== undefined) scrubbed.message = REDACTED;

  return scrubbed;
}

/** A URL's query string and fragment, wherever a URL or a path sits in a string. */
const URL_QUERY =
  /((?:https?:\/\/[^\s/?#"'<>]+)?\/[^\s?#"'<>]*)[?#][^\s"'<>]*/gu;

/** What a breadcrumb's `data` may keep on step 3: where a request or a navigation went. */
const STEP_THREE_CRUMB_DATA = ["url", "from", "to", "method", "status_code"];

function stepThreeCrumb(crumb: unknown): unknown {
  if (crumb === null || typeof crumb !== "object" || !("data" in crumb)) {
    return crumb;
  }
  const { data } = crumb as { data: unknown };
  if (data === null || typeof data !== "object") return crumb;
  return {
    ...crumb,
    data: Object.fromEntries(
      Object.entries(data).filter(([key]) =>
        STEP_THREE_CRUMB_DATA.includes(key),
      ),
    ),
  };
}

/**
 * Step 3's browser `beforeSend` (spec 013 §8 "Logs and PII", AC-32; TASK-265): `beforeSend`
 * (bodies, cookies, the query string field and the PII keys go), then every URL's query string
 * and fragment removed wherever a string holds one (Stripe's return URL carries the client secret
 * there), and each breadcrumb's `data` kept only where it says where a request went, so no form
 * value travels. The browser client that installs it is not built: spec 013 names no ingest
 * origin for step 3's policy (`docs/tasks/TASK-262.md`).
 */
export function checkoutBeforeSend<T extends ScrubbableEvent>(event: T): T {
  const scrubbed = beforeSend(event);
  const withCrumbs = Array.isArray(scrubbed.breadcrumbs)
    ? { ...scrubbed, breadcrumbs: scrubbed.breadcrumbs.map(stepThreeCrumb) }
    : scrubbed;
  return mapStringsDeep(withCrumbs, (text) =>
    text.replace(URL_QUERY, "$1"),
  ) as T;
}

/**
 * `beforeBreadcrumb` (spec 045 §2.8, AC-23; TASK-403): the same breadcrumb scrub `beforeSend`
 * applies, at the moment the SDK records the crumb, so a navigation's or a fetch's URL never holds
 * the search words or a token even in the SDK's buffer. Returns a scrubbed copy.
 */
export function beforeBreadcrumb<T extends object>(crumb: T): T {
  const [scrubbed] = scrubTokensDeep(scrubBreadcrumbs([crumb])) as T[];
  return scrubbed ?? crumb;
}

/**
 * `beforeSend` in the shape `Sentry.init` expects. The generic `beforeSend` above stays free of
 * SDK types so T-14 can assert on plain objects.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  return beforeSend(
    event as unknown as ScrubbableEvent,
  ) as unknown as ErrorEvent;
}

export interface SentryOptions {
  readonly dsn: string;
  readonly environment: string;
  readonly release: string | undefined;
  readonly sendDefaultPii: false;
  readonly tracesSampleRate: number;
  readonly beforeSend: (event: ErrorEvent, hint: EventHint) => ErrorEvent;
  readonly beforeBreadcrumb: (breadcrumb: Breadcrumb) => Breadcrumb;
}

/**
 * Options for `Sentry.init`, or `undefined` when no DSN is configured (the Phase 0 default). The
 * DSN is passed in rather than read here because it differs per runtime: `SENTRY_DSN` on the
 * server and the edge, and `NEXT_PUBLIC_SENTRY_DSN` for a browser bundle — which is why the
 * public key stays in the env schema even with no client entrypoint (`next.config.ts` also reads
 * it to decide whether to run the source-map plugin).
 */
/** Blank env values behave as unset, so a release is either a real SHA or `undefined`. */
function nonEmpty(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === "" ? undefined : value;
}

/**
 * Release = commit SHA (spec 001 §11, spec 040 §5.2). Railway injects `RAILWAY_GIT_COMMIT_SHA`,
 * Vercel `VERCEL_GIT_COMMIT_SHA`; both are server-only, so the browser bundle falls back to
 * `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA`, which Next inlines, and client events get a release too
 * (TASK-007). This module and `src/lib/env.schema.ts` are the only two `pnpm check:no-vercel-env`
 * exempts, which is what makes the eventual Vercel unlink (§13 Q5) a two-file diff.
 */
function release(): string | undefined {
  return (
    nonEmpty(process.env.RAILWAY_GIT_COMMIT_SHA) ??
    nonEmpty(process.env.VERCEL_GIT_COMMIT_SHA) ??
    nonEmpty(process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA)
  );
}

export function sentryOptions(
  dsn: string | undefined,
): SentryOptions | undefined {
  if (dsn === undefined || dsn.trim() === "") return undefined;
  return {
    dsn,
    // Spec 040 §5.2 / AC-32: the environment tag is `APP_ENV`, mirrored to the browser as
    // `NEXT_PUBLIC_APP_ENV`. Unset ⇒ `development`, the same fail-closed default
    // `appEnvironment()` uses; the literal member expressions are what Next inlines.
    environment:
      nonEmpty(process.env.APP_ENV) ??
      nonEmpty(process.env.NEXT_PUBLIC_APP_ENV) ??
      "development",
    release: release(),
    sendDefaultPii: false,
    // No performance data in Phase 0; spec 025 sets a real rate when alerts exist.
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: (breadcrumb: Breadcrumb) => beforeBreadcrumb(breadcrumb),
  };
}
