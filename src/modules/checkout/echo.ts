/**
 * The checkout's refused-post echo: what a step screen is drawn again with after a post the
 * server refused (spec 010 §5.3 "Everything works with JavaScript disabled", AC-7, AC-14, AC-27,
 * AC-33; TASK-204).
 *
 * A refused post (field errors, "Use sample details", the daily cap) answers like a saved one:
 * a 303 back to the same screen (post, redirect, get). What the screen needs to draw the refusal
 * travels in the `fo_checkout_echo` cookie for that one hop: the step and line it belongs to, the
 * posted values, each field's message keys and a counter that moves focus to the error summary
 * again on each attempt. The page reads it and draws it only on the screen it names; the next post
 * of any checkout form deletes it, and it lives five minutes at most.
 *
 * Why a cookie and not the action's return value: a React element as `useActionState`'s state
 * cannot be encoded into a JavaScript-off form (React answers "Failed to serialize an action for
 * progressive enhancement" and the form stops posting), and the client islands inside the body
 * cannot be server-rendered from it. A cookie survives both paths with one mechanism.
 *
 * The values are what the buyer just typed, on the buyer's own device: `HttpOnly; Secure;
 * SameSite=Lax`, scoped to `/{locale}/checkout`, never logged, never in a URL (spec 010 §8). An
 * echo that would not fit a cookie keeps its messages and drops the values, so the screen falls
 * back to what the basket holds.
 */
import { z } from "zod";

import { CHECKOUT_STEPS, type CheckoutStep } from "@/config/checkout";
import { isLocaleCode } from "@/config/locales";

/** The cookie's name, as the cookie register lists it. */
export const CHECKOUT_ECHO_COOKIE_NAME = "fo_checkout_echo";

/** Five minutes: one hop, with room for a slow connection. */
export const CHECKOUT_ECHO_MAX_AGE_SECONDS = 300;

/** Below the 4 096-byte cookie limit with the name and attributes beside it. */
export const CHECKOUT_ECHO_MAX_BYTES = 3_600;

const MAX_VALUE_LENGTH = 1_000;
const MAX_FIELDS = 40;

const IssueSchema = z
  .object({
    key: z.string().regex(/^[A-Za-z0-9_.]{1,120}$/u),
    params: z
      .record(z.string().max(40), z.union([z.string().max(200), z.number()]))
      .optional(),
  })
  .strict();

const EchoMoneySchema = z
  .object({
    amountMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    currency: z.string().regex(/^[A-Z]{3}$/u),
  })
  .strict();

/** A normalised code (spec 047 §2: A to Z and 0 to 9, 6 to 32 characters). */
const EchoCodeSchema = z.string().regex(/^[A-Z0-9]{6,32}$/u);

/**
 * Spec 047 (TASK-447): what step 4's discount control draws after an apply, a remove or a placement
 * that found the code no longer usable. The typed value is what the buyer just typed, on their own
 * device, like every other echoed value; it is never logged and never in a URL.
 */
export const DiscountEchoSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("applied"),
      code: EchoCodeSchema,
      amount: EchoMoneySchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("replaced"),
      previous: EchoCodeSchema,
      code: EchoCodeSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("refused"),
      value: z.string().max(64),
      refusal: z
        .object({
          reason: z.enum([
            "unknown",
            "not_started",
            "ended",
            "wrong_destination",
            "wrong_product",
            "wrong_currency",
            "below_minimum",
            "used_up",
            "already_used_by_you",
            "locked",
          ]),
          startsAt: z.iso.datetime({ offset: true }).optional(),
          countryIso: z
            .string()
            .regex(/^[A-Z]{2}$/u)
            .optional(),
          currency: z
            .string()
            .regex(/^[A-Z]{3}$/u)
            .optional(),
          minimumMinor: z.number().int().nonnegative().optional(),
          minutes: z.number().int().min(1).max(60).optional(),
        })
        .strict(),
    })
    .strict(),
  z.object({ kind: z.literal("removed") }).strict(),
  z
    .object({
      kind: z.literal("changed"),
      code: z.union([EchoCodeSchema, z.literal("")]),
      old: EchoMoneySchema,
      new: EchoMoneySchema,
    })
    .strict(),
]);
export type DiscountEcho = z.infer<typeof DiscountEchoSchema>;

/** Spec 050 (AC-20): both totals of the price-changed notice. */
export interface ReductionsChangedEcho {
  readonly old: { readonly amountMinor: number; readonly currency: string };
  readonly new: { readonly amountMinor: number; readonly currency: string };
}

const ValueSchema = z.union([
  z.string().max(MAX_VALUE_LENGTH),
  z.array(z.string().max(120)).max(MAX_FIELDS),
]);

export const CheckoutEchoSchema = z
  .object({
    step: z.enum(CHECKOUT_STEPS),
    line: z.number().int().min(1).max(99),
    values: z
      .record(z.string().max(60), ValueSchema)
      .refine((record) => Object.keys(record).length <= MAX_FIELDS),
    errors: z
      .record(z.string().max(60), z.array(IssueSchema).max(10))
      .refine((record) => Object.keys(record).length <= MAX_FIELDS),
    attempt: z.number().int().nonnegative(),
    refused: z.enum(["cap", "unable"]).optional(),
    discount: DiscountEchoSchema.optional(),
    /** Spec 050 (AC-20; TASK-486): the total step 4 showed and the one it is now. */
    reductionsChanged: z
      .object({ old: EchoMoneySchema, new: EchoMoneySchema })
      .strict()
      .optional(),
    /** Spec 014 AC-4 (TASK-502): the payment options changed between step 4 and Pay. */
    methodsChanged: z.literal(true).optional(),
  })
  .strict();

/** What a refused post is drawn again with, and the screen it belongs to. */
export interface CheckoutEchoState {
  readonly step: CheckoutStep;
  readonly line: number;
  readonly values: Readonly<Record<string, string | readonly string[]>>;
  readonly errors: Readonly<
    Record<
      string,
      readonly {
        readonly key: string;
        readonly params?: Readonly<Record<string, string | number>> | undefined;
      }[]
    >
  >;
  readonly attempt: number;
  readonly refused?: "cap" | "unable" | undefined;
  readonly discount?: DiscountEcho | undefined;
  readonly reductionsChanged?: ReductionsChangedEcho | undefined;
  readonly methodsChanged?: true | undefined;
}

/** What `encodeCheckoutEcho` takes: a step state's messages carry params of any type. */
export interface CheckoutEchoInput {
  readonly step: CheckoutStep;
  readonly line: number;
  readonly values: Readonly<Record<string, string | readonly string[]>>;
  readonly errors: Readonly<
    Record<
      string,
      readonly {
        readonly key: string;
        readonly params?: Readonly<Record<string, unknown>> | undefined;
      }[]
    >
  >;
  readonly attempt: number;
  readonly refused?: "cap" | "unable" | undefined;
  readonly discount?: DiscountEcho | undefined;
  readonly reductionsChanged?: ReductionsChangedEcho | undefined;
  readonly methodsChanged?: true | undefined;
}

/** Only the params a message can format: strings and numbers. */
function plainParams(
  params: Readonly<Record<string, unknown>> | undefined,
): Record<string, string | number> | undefined {
  if (params === undefined) return undefined;
  const plain: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(params)) {
    if (typeof value === "string" || typeof value === "number") {
      plain[name] = value;
    }
  }
  return plain;
}

/**
 * The cookie value for an echo: base64url JSON, or the same echo without its values when it would
 * not fit, or `null` when even that does not fit or does not validate.
 */
export function encodeCheckoutEcho(echo: CheckoutEchoInput): string | null {
  const errors: Record<
    string,
    { key: string; params?: Record<string, string | number> }[]
  > = {};
  for (const [field, issues] of Object.entries(echo.errors)) {
    errors[field] = issues.map((issue) => {
      const params = plainParams(issue.params);
      return params === undefined
        ? { key: issue.key }
        : { key: issue.key, params };
    });
  }
  const values: Record<string, string | string[]> = {};
  for (const [field, value] of Object.entries(echo.values)) {
    values[field] = typeof value === "string" ? value : [...value];
  }
  const full = {
    step: echo.step,
    line: echo.line,
    values,
    errors,
    attempt: echo.attempt,
    ...(echo.refused === undefined ? {} : { refused: echo.refused }),
    ...(echo.discount === undefined ? {} : { discount: echo.discount }),
    ...(echo.reductionsChanged === undefined
      ? {}
      : { reductionsChanged: echo.reductionsChanged }),
    ...(echo.methodsChanged === undefined ? {} : { methodsChanged: true }),
  };
  for (const candidate of [full, { ...full, values: {} }]) {
    const parsed = CheckoutEchoSchema.safeParse(candidate);
    if (!parsed.success) continue;
    const encoded = Buffer.from(JSON.stringify(parsed.data), "utf8").toString(
      "base64url",
    );
    if (encoded.length <= CHECKOUT_ECHO_MAX_BYTES) return encoded;
  }
  return null;
}

/** The base64url JSON a cookie value carries, parsed by `schema`, or `null` for anything else. */
function decodeWith<T>(
  schema: z.ZodType<T>,
  value: string | null | undefined,
): T | null {
  if (
    value === null ||
    value === undefined ||
    value.length > CHECKOUT_ECHO_MAX_BYTES ||
    !/^[A-Za-z0-9_-]+$/u.test(value)
  ) {
    return null;
  }
  try {
    const json: unknown = JSON.parse(
      Buffer.from(value, "base64url").toString("utf8"),
    );
    const parsed = schema.safeParse(json);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The echo a cookie value carries, or `null` for anything else. */
export function decodeCheckoutEcho(
  value: string | null | undefined,
): CheckoutEchoState | null {
  return decodeWith(CheckoutEchoSchema, value);
}

/**
 * The start route's closed state (spec 010 AC-3, AC-34; TASK-531, TASK-556): the destination the
 * buyer pressed for, whose checkout is closed, and the product, for the way back. Registry codes,
 * never personal data; it rides this cookie for the one 303 because a checkout URL carries only
 * `step` and `line` (AC-34). A step echo and a closed echo never parse as each other.
 */
const ClosedEchoSchema = z
  .object({
    closed: z
      .object({
        countryIso: z.string().regex(/^[A-Z]{2}$/u),
        sku: z.string().regex(/^[A-Za-z0-9-]{1,64}$/u),
      })
      .strict(),
  })
  .strict();

/** What the closed state is drawn from. */
export interface ClosedEcho {
  readonly countryIso: string;
  readonly sku: string;
}

/** The closed echo a cookie value carries, or `null` for anything else (a step echo included). */
export function decodeClosedEcho(
  value: string | null | undefined,
): ClosedEcho | null {
  return decodeWith(ClosedEchoSchema, value)?.closed ?? null;
}

/**
 * The `Set-Cookie` header the start route answers a closed destination with: the closed echo,
 * with every echo's attributes (`HttpOnly; Secure; SameSite=Lax`, the locale's checkout path,
 * five minutes).
 */
export function closedEchoCookieHeader(
  locale: string,
  echo: ClosedEcho,
): string {
  const attributes = checkoutEchoCookieAttributes(locale);
  const value = Buffer.from(
    JSON.stringify(ClosedEchoSchema.parse({ closed: echo })),
    "utf8",
  ).toString("base64url");
  return `${CHECKOUT_ECHO_COOKIE_NAME}=${value}; Path=${attributes.path}; Max-Age=${String(attributes.maxAge)}; HttpOnly; Secure; SameSite=Lax`;
}

/** The cookie's attributes for a locale's checkout (`cookies().set()` / `.delete()`). */
export function checkoutEchoCookieAttributes(locale: string): {
  readonly httpOnly: true;
  readonly secure: true;
  readonly sameSite: "lax";
  readonly path: string;
  readonly maxAge: number;
} {
  if (!isLocaleCode(locale)) {
    throw new Error("refusing an echo cookie for an unknown locale");
  }
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: `/${locale}/checkout`,
    maxAge: CHECKOUT_ECHO_MAX_AGE_SECONDS,
  };
}
