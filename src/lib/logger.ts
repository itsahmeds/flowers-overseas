/**
 * JSON logger with PII redaction (spec 001 §5.2, §8 "Logs / PII", AC-12, TASK-005).
 *
 * ## Why not pino
 * Spec 001 §5 asks for "pino or equivalent". This is the equivalent, and the reason is
 * the edge runtime: edge routes (and, before Next 16's `proxy` moved it to Node, `src/proxy.ts`)
 * have neither pino's Node transports nor `worker_threads`, so pino would mean two logger
 * implementations (node + browser shim) and therefore two copies of the redaction list — the one
 * thing spec 001 §8 says must be mechanical. pino's `redact` also only accepts explicit paths,
 * while §8's `address*` / `card*` require redacting keys we have not seen yet, at any depth.
 * ~120 lines of dependency-free code gives identical output on node and edge, one redaction list,
 * and no bytes in the edge bundle. Note: with `proxy` on Node the repo has no edge runtime code at
 * all today, so this rationale is kept for future edge routes rather than for anything shipping.
 * Revisit if log volume ever needs pino's transports (Phase 1 log drain, plan/08 §7).
 *
 * ## Contract
 * - one JSON object per line on stdout: `{ level, time, msg, ...fields }`
 * - `request_id`, `order_id`, `locale`, `partner_id` are first-class context fields (§5.2)
 * - every string value, the message and an error's stack pass the email/phone scan (`scrubText`,
 *   spec 001 §14 A20, AC-54): a match becomes `[REDACTED:email]` or `[REDACTED:phone]`
 * - every key on the redaction list becomes `"[REDACTED]"`, at any depth, in objects and arrays
 *   (spec 001 §8 plus the spec 002 §8 widening: `*name`, `card_message`, `phone_e164`,
 *   `postal_code`, `session_token`, `public_token`, `object_key`)
 * - pretty (indented) output only when the environment is `development`
 * - `no-console` (ESLint) makes this module the only writer of log lines in `src/`
 */
import { z } from "zod";

import { type LogLevel } from "./env.schema";

/** Context carried by every line of a request (spec 001 §5.2). */
export const LogContext = z.object({
  request_id: z.uuid(),
  order_id: z.string().optional(),
  locale: z.string().optional(),
  partner_id: z.string().optional(),
});
export type LogContext = z.infer<typeof LogContext>;

export type LogFields = Readonly<Record<string, unknown>>;

export const REDACTED = "[REDACTED]" as const;

/**
 * PII key list of spec 001 §5.2 / §8, widened by spec 002 §8 (AC-2, TASK-013; the `/review 5`
 * carry-forward). Exact keys, plus the `address*` / `card*` prefixes — `address_line1`,
 * `addressCountry`, `card_number`, `card_message`, `cardLast4` — plus the `*name` **suffix**.
 * Comparison is on the key with `_`, `-` and spaces removed and lower-cased, so snake, camel and
 * kebab all match, at any depth.
 */
export const REDACTED_KEYS: readonly string[] = [
  "email",
  "phone",
  // Spec 002 §8: the recipient's phone is stored in E.164, and `phone_e164` is not caught by the
  // exact `phone` above.
  "phonee164",
  "message",
  "ip",
  // The Sentry field name for the same datum (`user.ip_address`), so a captured event and a log
  // line agree (spec 001 §8).
  "ipaddress",
  "authorization",
  "cookie",
  // Spec 002 §8: a postcode is personal data in combination with a delivery date; the two tokens
  // are bearer credentials (`order.public_token`, the Auth.js session token) and an R2 object key
  // identifies a delivery photo of a named recipient.
  "postalcode",
  "sessiontoken",
  "publictoken",
  "objectkey",
  // Spec 012 §8 (TASK-217): Auth.js's metadata names the sign-in address `identifier`; the admin
  // profile's name is `display_name`. `identifier_hash`, the send log's SHA-256, stays readable.
  // The sign-in link's `token` is a credential, not personal data: it is redacted by
  // `REDACTED_CREDENTIAL_KEYS` below and, inside any string, by `TOKEN_IN_URL_PATTERN`.
  "identifier",
  "displayname",
  // Spec 010 §8 (TASK-203): the card's signature and the recipient's delivery note are typed by a
  // buyer and may name anyone. `email` and `token` are already covered (the latter as a
  // credential, below), and `*_snapshot` is the suffix rule in `isRedactedKey`.
  "signas",
  "deliverynote",
  // Spec 011 §8 (TASK-213): the florist application's contact columns. `email`, `identifier`,
  // `token` (a credential, below), `card_message` and `address_lines` (the prefixes) are already
  // covered, and `*name` covers `business_name` and `contact_name`.
  "contactemail",
  "contactphone",
  // Spec 048 §8 (TASK-479): the business enquiry's company name (`message`, `email`, `phone` and
  // the `*name` suffix already cover the rest; this is listed so the rule never rests on a suffix).
  "companyname",
  // Spec 047 §8 (TASK-447): a discount code is treated as a secret in logs. Logs carry the code's
  // id (`discount_code_id`, which stays readable) and its reason, never the text. The bare `code`
  // is not listed: it is this codebase's error-code field in every log line.
  "discountcode",
  "promo",
  "promocode",
  "coupon",
  "couponcode",
];

/**
 * Spec 010 §8 (TASK-203): an order's `buyer_snapshot` and `recipient_snapshot` (and any later
 * `*_snapshot`) hold what a buyer typed, so the whole value is redacted, at any depth.
 */
export const REDACTED_KEY_SUFFIXES: readonly string[] = ["snapshot"];

export const REDACTED_KEY_PREFIXES: readonly string[] = ["address", "card"];

/**
 * Credential keys (spec 012 §8; TASK-217): redacted in every log line and Sentry event like the
 * PII keys above, but kept off `REDACTED_KEYS` because they are not personal data. `isRedactedKey`
 * is also the predicate of spec 001 AC-55 ("no PII in our URLs"), and the sign-in core's links
 * carry a token by design (spec 012 §2.2: `{confirm}?t=…`, and Auth.js's email callback reads
 * `?token=` in process). A credential in a URL is spec 012's decision; a credential in a log line
 * is never anyone's.
 */
export const REDACTED_CREDENTIAL_KEYS: readonly string[] = [
  "token",
  // Spec 016 §8 (TASK-331): the Resend webhook's `svix-signature` header (and `svix_signature`,
  // `svixSignature`), a credential over the body. Compared after `_`, `-` and spaces are dropped.
  "svixsignature",
  // Spec 023 §8 (TASK-491): the GA4 Measurement Protocol secret (`api_secret`, `apiSecret`).
  "apisecret",
  // Spec 018 §14 A-founder-2026-10-25a S.8 (TASK-413): the provider sign-in's tokens and the
  // provider's stable user id. `token` already ends `id_token` and `access_token`; they are named so
  // the rule never rests on a suffix.
  "idtoken",
  "accesstoken",
  "codeverifier",
  "provideraccountid",
  // Spec 013 §8 "Logs and PII" (TASK-265): a PaymentIntent's client secret (`client_secret`,
  // `clientSecret`, Stripe's return parameter `payment_intent_client_secret`) and the webhook's
  // `Stripe-Signature` header.
  "clientsecret",
  "stripesignature",
];

/** What `redact()` and Sentry's scrub treat as a key whose value never leaves the process. */
export function isRedactedLogKey(key: string): boolean {
  const normalised = key.replace(/[_\-\s]/g, "").toLowerCase();
  return (
    isRedactedKey(key) ||
    REDACTED_CREDENTIAL_KEYS.some((credential) =>
      normalised.endsWith(credential),
    )
  );
}

/**
 * Spec 002 §8 widens `name` to `*name`: `full_name`, `legal_name`, `recipient_name` and
 * `recipientName` are redacted as well as the bare `name`, because the schema of spec 002
 * introduces more name columns than anyone will remember to add to the list above.
 *
 * `*name` is read as a **word** boundary — the key is `name`, or `name` is its last token after a
 * `_`, `-`, space or camel-case break — not as a blind suffix. A blind suffix would also redact
 * `filename`, `hostname` and `pathname`, and the first of those is the Sentry stack-frame field
 * that spec 001 AC-13 deliberately keeps (`tests/unit/sentry-before-send.test.ts`): a stack trace
 * whose frames are `[REDACTED]` diagnoses nothing while protecting no one. Nothing personal is
 * spelled as one lowercase word ending in `name`; every name field in `plan/01` §4 and spec 002
 * §5.1 is `<something>_name`.
 */
/**
 * `*name` keys that name a thing, never a person (spec 012 §8, `/review 246` change 3): an error's
 * class (`error_name`, what the sign-in core logs on a failure) must survive, or a failure log
 * says nothing. Exact keys, compared like `REDACTED_KEYS`; every other `*name` stays redacted.
 */
export const NON_PERSONAL_NAME_KEYS: readonly string[] = ["errorname"];

export function isNameKey(key: string): boolean {
  if (NON_PERSONAL_NAME_KEYS.includes(normaliseKey(key))) return false;
  if (normaliseKey(key) === "name") return true;
  return /[_\-\s]name$/i.test(key) || /[a-z0-9]Name$/.test(key);
}

function normaliseKey(key: string): string {
  return key.replace(/[_\-\s]/g, "").toLowerCase();
}

export function isRedactedKey(key: string): boolean {
  const normalised = normaliseKey(key);
  if (REDACTED_KEYS.includes(normalised)) return true;
  if (REDACTED_KEY_PREFIXES.some((prefix) => normalised.startsWith(prefix)))
    return true;
  if (REDACTED_KEY_SUFFIXES.some((suffix) => normalised.endsWith(suffix)))
    return true;
  return isNameKey(key);
}

export const REDACTED_EMAIL = "[REDACTED:email]" as const;
export const REDACTED_PHONE = "[REDACTED:phone]" as const;

/**
 * An email in free text (spec 001 §14 A20, AC-54): `local@domain.tld`, with `%40` accepted for
 * `@`, which is how a form puts an address into a query string.
 */
export const EMAIL_PATTERN =
  /[\p{L}\p{N}._%+-]+(?:@|%40)[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}/giu;

/**
 * The boundary on both sides of a phone (AC-54, advisor fix 2): the character before and the
 * character after a match is not a letter, a digit, `-` or `/`. So the `00` inside
 * `1700000000123`, inside a payment reference or after a UUID group's dash starts nothing, and no
 * match ends part-way through a longer run of digits.
 */
const PHONE_BEFORE = String.raw`(?<![\p{L}\p{N}\-/])`;
const PHONE_AFTER = String.raw`(?![\p{L}\p{N}\-/])`;
/** International: `+` or `00`, then 7–15 digits with single spaces, dots, dashes or brackets. */
const PHONE_INTERNATIONAL = String.raw`(?:\+|00)\d(?:[ .\-()]?\d){6,14}`;
/** UK national: 10 or 11 digits, the first `0`, single spaces allowed between them. */
const PHONE_UK = String.raw`0(?: ?\d){9,10}`;
/** Polish national: three groups of three digits, each gap one space or one dash. */
const PHONE_PL = String.raw`\d{3}[ \-]\d{3}[ \-]\d{3}`;

/**
 * A phone in free text: one of §13 Q21's three shapes, with the boundary on both sides. What it
 * misses, said plainly (AC-54): a national number in any other shape (`600123456`, a German
 * `0151 23456789`), a `+` written `%2B`, and a number split by other characters. Under a PII key
 * the key list still catches those; in free text they pass (§13 Q21, open item O1).
 */
export const PHONE_PATTERN = new RegExp(
  `${PHONE_BEFORE}(?:${PHONE_INTERNATIONAL}|${PHONE_UK}|${PHONE_PL})${PHONE_AFTER}`,
  "gu",
);

export const REDACTED_TOKEN = "[REDACTED:token]" as const;

/**
 * A sign-in token inside a URL or any other text (spec 012 §8; TASK-217): the emailed link's
 * `?t=` and Auth.js's email callback's `?token=`, raw or percent-encoded (the value ends at `&`, `%`, a space or a quote), wherever a URL ends up
 * in a string (a message, an error, a stack, a field value). The parameter name stays, the value
 * becomes the marker.
 */
export const TOKEN_IN_URL_PATTERN =
  /((?:[?&]|%3F|%26)(?:t|token)(?:=|%3D))(?!\[REDACTED)[^&\s#"'<>%]+/giu;

export const REDACTED_CLIENT_SECRET = "[REDACTED:client_secret]" as const;

/**
 * A Stripe client secret inside any text (spec 013 §8 "Logs and PII", AC-32; TASK-265): the
 * PaymentIntent's or SetupIntent's id followed by `_secret_` and its secret, as Stripe's return URL
 * and the Payment Element carry it.
 */
export const CLIENT_SECRET_PATTERN =
  /\b(?:pi|seti)_[A-Za-z0-9]+_secret_[A-Za-z0-9]+/gu;

/**
 * `text` with every email, phone, sign-in token and client secret match replaced by its marker
 * (AC-54; spec 013 AC-32).
 */
export function scrubText(text: string): string {
  return text
    .replace(CLIENT_SECRET_PATTERN, REDACTED_CLIENT_SECRET)
    .replace(EMAIL_PATTERN, REDACTED_EMAIL)
    .replace(PHONE_PATTERN, REDACTED_PHONE)
    .replace(TOKEN_IN_URL_PATTERN, `$1${REDACTED_TOKEN}`);
}

/**
 * Deep copy of `value` with every PII key replaced by `"[REDACTED]"` and every string value and
 * every key, at any depth, passed through `scrubText` (AC-54). Cycles are cut.
 */
export function redact(
  value: unknown,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (typeof value === "string") return scrubText(value);
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return "[CIRCULAR]";
  seen.add(value);

  if (Array.isArray(value)) return value.map((item) => redact(item, seen));
  if (value instanceof Error) {
    // The stack's first line repeats the message hidden above, so it gets the value scan.
    return {
      name: value.name,
      message: REDACTED,
      stack: value.stack === undefined ? undefined : scrubText(value.stack),
    };
  }
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Map || value instanceof Set) {
    return redact(Array.from(value as Iterable<unknown>), seen);
  }

  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    // A key can be personal data too (a record keyed by an email), so it gets the value scan.
    out[scrubText(key)] = isRedactedLogKey(key) ? REDACTED : redact(item, seen);
  }
  return out;
}

const LEVELS: Readonly<Record<LogLevel, number>> = {
  fatal: 60,
  error: 50,
  warn: 40,
  info: 30,
  debug: 20,
  trace: 10,
};

export interface Logger {
  readonly level: LogLevel;
  child(context: LogContext | LogFields): Logger;
  fatal(fields: LogFields, msg?: string): void;
  error(fields: LogFields, msg?: string): void;
  warn(fields: LogFields, msg?: string): void;
  info(fields: LogFields, msg?: string): void;
  debug(fields: LogFields, msg?: string): void;
  trace(fields: LogFields, msg?: string): void;
}

export interface LoggerOptions {
  readonly level?: LogLevel;
  readonly pretty?: boolean;
  readonly bindings?: LogFields;
  /** Sink; defaults to stdout (node) or `globalThis.console` (edge). Injected in tests. */
  readonly write?: (line: string) => void;
  readonly now?: () => string;
}

/** Edge runtimes have no `process.stdout`; `console.log` there (the one allowed use, §2). */
function defaultWrite(line: string): void {
  const stdout = (
    globalThis as { process?: { stdout?: { write?: (s: string) => void } } }
  ).process?.stdout;
  if (typeof stdout?.write === "function") {
    stdout.write(`${line}\n`);
    return;
  }
  console.log(line);
}

function isLogLevel(value: string | undefined): value is LogLevel {
  return value !== undefined && value in LEVELS;
}

export function createLogger(options: LoggerOptions = {}): Logger {
  // `process.env.LOG_LEVEL` is read directly rather than through `@/lib/env`: the logger must
  // stay importable from the edge runtime, where `env.server.ts` (`server-only`) is not.
  const rawLevel = options.level ?? process.env.LOG_LEVEL;
  const level: LogLevel = isLogLevel(rawLevel) ? rawLevel : "info";
  const pretty = options.pretty ?? process.env.NODE_ENV === "development";
  const write = options.write ?? defaultWrite;
  const now = options.now ?? ((): string => new Date().toISOString());
  const bindings = options.bindings ?? {};
  const threshold = LEVELS[level];

  function emit(lineLevel: LogLevel, fields: LogFields, msg?: string): void {
    if (LEVELS[lineLevel] < threshold) return;
    // Fields first, then the reserved keys, so a caller cannot shadow `level`/`time`/`msg`.
    const payload: Record<string, unknown> = {
      ...(redact({ ...bindings, ...fields }) as Record<string, unknown>),
      level: lineLevel,
      time: now(),
      ...(msg === undefined ? {} : { msg: scrubText(msg) }),
    };
    write(JSON.stringify(payload, null, pretty ? 2 : undefined));
  }

  const logger: Logger = {
    level,
    child(context) {
      return createLogger({
        ...options,
        level,
        pretty,
        write,
        now,
        bindings: { ...bindings, ...context },
      });
    },
    fatal: (fields, msg) => emit("fatal", fields, msg),
    error: (fields, msg) => emit("error", fields, msg),
    warn: (fields, msg) => emit("warn", fields, msg),
    info: (fields, msg) => emit("info", fields, msg),
    debug: (fields, msg) => emit("debug", fields, msg),
    trace: (fields, msg) => emit("trace", fields, msg),
  };
  return logger;
}

/** Process-wide logger. Per-request lines use `logger.child({ request_id })` (`src/proxy.ts`). */
export const logger: Logger = createLogger();
