/**
 * The PII logger spy of spec 018 AC-32 (T-08, T-25, T-28, T-48, T-52, T-54, T-57, T-58;
 * TASK-343, TASK-346).
 *
 * AC-32 is about what the logger **receives**, not what it prints: the real logger redacts PII
 * keys and scrubs emails and phones from its output, so a spy on stdout would pass even when a
 * caller hands it an address. This spy wraps `@/lib/logger`'s `logger` and `createLogger` (and
 * every `child`) and records each call's raw fields and message before redaction, then lets the
 * real logger write as usual.
 *
 * Use, in a suite whose flows should leak nothing:
 *
 *     vi.mock("@/lib/logger", async (importOriginal) => {
 *       const { spiedLoggerModule } = await import("./support/logger-spy.ts");
 *       return spiedLoggerModule(await importOriginal());
 *     });
 *
 * then `piiFindings(loggedCalls(), markers)` must be `[]`, beside an assertion that the flow's own
 * log line was recorded (so the spy is proven connected, not vacuously empty).
 */
// Types only: a value import of the mocked module from here would wait on its own factory. The
// logger's email and phone patterns are taken from the real module the factory hands in.
import type * as LoggerModule from "@/lib/logger";

type Module = typeof LoggerModule;
type Logger = LoggerModule.Logger;

/** The real logger's email and phone patterns, set by `spiedLoggerModule`. */
const shapes: RegExp[] = [];

/** One call the logger received, as given. */
export interface LoggedCall {
  readonly level: string;
  readonly msg: string | undefined;
  /** The bindings, fields and message, serialised before any redaction. */
  readonly raw: string;
}

const calls: LoggedCall[] = [];

/** Every call recorded since the last `resetLoggedCalls()`. */
export function loggedCalls(): readonly LoggedCall[] {
  return calls;
}

export function resetLoggedCalls(): void {
  calls.length = 0;
}

function serialise(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item === "bigint") return item.toString();
    if (item instanceof Error) {
      return { name: item.name, message: item.message, stack: item.stack };
    }
    return item;
  });
}

type Level = "fatal" | "error" | "warn" | "info" | "debug" | "trace";

function spied(
  inner: Logger,
  bindings: Readonly<Record<string, unknown>>,
): Logger {
  const record =
    (level: Level) =>
    (fields: Readonly<Record<string, unknown>>, msg?: string): void => {
      calls.push({
        level,
        msg,
        raw: serialise({ bindings, fields, msg }),
      });
      inner[level](fields, msg);
    };
  return {
    level: inner.level,
    child: (context) =>
      spied(inner.child(context), { ...bindings, ...context }),
    fatal: record("fatal"),
    error: record("error"),
    warn: record("warn"),
    info: record("info"),
    debug: record("debug"),
    trace: record("trace"),
  };
}

/** The real module with its two ways to a logger spied. */
export function spiedLoggerModule(real: Module): Module {
  shapes.splice(0, shapes.length, real.EMAIL_PATTERN, real.PHONE_PATTERN);
  return {
    ...real,
    logger: spied(real.logger, {}),
    createLogger: (options) =>
      spied(real.createLogger(options), options?.bindings ?? {}),
  };
}

/**
 * The two token shapes this spec mints: a signed link (`src/lib/signed-link.ts`, its payload a
 * base64url JSON object, so it starts `eyJ`) and a sign-in token (`{surface}.{32 random bytes}`,
 * `src/lib/auth/tokens.ts`).
 */
export const TOKEN_SHAPES: readonly RegExp[] = [
  /eyJ[\w-]{8,}\.[\w-]{16,}/gu,
  /(?<![\w-])(?:buyer|admin|florist)\.[\w-]{43}(?![\w-])/gu,
];

/** What AC-32 forbids in a log call: the flow's own markers, and any email, phone or token shape. */
export interface PiiMarkers {
  /** Tokens, names, streets, postcodes, addresses: each must appear in no call. */
  readonly values: readonly string[];
}

/** Each forbidden value or shape found in `logged`, with the message of the call it was in. */
export function piiFindings(
  logged: readonly LoggedCall[],
  markers: PiiMarkers,
): string[] {
  if (shapes.length === 0) {
    throw new Error(
      "the logger spy is not installed: vi.mock @/lib/logger first",
    );
  }
  const findings: string[] = [];
  for (const call of logged) {
    for (const value of markers.values) {
      if (value !== "" && call.raw.includes(value)) {
        findings.push(`${String(call.msg)}: ${value}`);
      }
    }
    for (const pattern of [...shapes, ...TOKEN_SHAPES]) {
      for (const match of call.raw.matchAll(new RegExp(pattern))) {
        findings.push(`${String(call.msg)}: ${match[0]}`);
      }
    }
  }
  return findings;
}
