/**
 * Express checkout on step 3 "Your details", server side (spec 013 §14 A-founder-2026-10-25a
 * X.2, X.3, X.4, X.7, X.9, X.11; AC-56, AC-57; TASK-421).
 *
 *  - `expressMethods(draft, locale, flags)`: the panel's conditions the server can see (X.2,
 *    A-orchestrator-2026-10-25 item 5): a basket, not a plan, in `test` or `live`;
 *    `checkout.express_checkout` on for the locale and for every line's destination; at least one
 *    of the Apple Pay, Google Pay and Link flags on. It answers which, or `null`.
 *  - `runPayExpress(context, raw)`: `payExpress` without Next. In X.4's order: the body through
 *    `ExpressPayInputSchema.strict()`; the conditions above; the total the sheet showed against
 *    the basket's payable total, then the payer through step 3's `BuyerStepSchema` (both inside
 *    spec 010's placement, under the draft's row lock, before anything is written); the payer
 *    saved as the draft's buyer; the placement unchanged with `checkout_channel =
 *    'checkout_express'`; then the registered step's `confirm(purchaseId)`. A draft already placed
 *    skips placement and confirms, which returns the purchase's one intent: the draft's purchase
 *    is the idempotency key, so a repeat or a second tab writes nothing new. Before that confirm,
 *    each order's date is re-read at `now` with step 1's rule (`placedDateRefusal`, shared with
 *    "Pay"): a date gone since placement confirms nothing (TASK-607).
 *
 * What the wallet supplies (X.3): exactly `{ name, email, phone, countryIso }`; the phone in E.164
 * or null when it does not parse; never a billing street, city or postcode (the schema refuses
 * any other key). Signed in, the account's email wins and the profile's name, phone and country
 * win where present; nothing is written to the profile. No amount comes from the client: the
 * expected total is only compared, and `startPayment` reads the charge from the purchase (X.7).
 *
 * Logs carry only X.9's keys: `draft_id`, `purchase_id`, `mode`, `outcome`, `reason`. Never the
 * payer's name, email, phone, address or the client secret.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { type LocaleCode, isLocaleCode, localeConfig } from "@/config/locales";
import { logger } from "@/lib/logger";
import type { IntegerMoney } from "@/modules/catalog";
import { MoneySchema, countGraphemes } from "@/modules/i18n";
import { isDisposableEmail } from "@/modules/risk";

import { placedDateRefusal } from "./dates";
import {
  type Draft,
  type DraftBuyer,
  loadDraft,
  withDraftConnection,
} from "./draft";
import { placeContextOf } from "./pay";
import { paymentStepFor } from "./payment-step";
import { parseBuyerPhone } from "./phone";
import { type PlaceOutcome, placeBasket } from "./place";
import { BuyerStepSchema } from "./schemas";
import { type StepContext, stepPath } from "./steps";

/** X.2's flag. */
export const EXPRESS_FLAG_KEY = "checkout.express_checkout";

/** The three wallet flags of X.6, by the express element's `paymentMethods` key. */
export const EXPRESS_METHOD_FLAGS = {
  applePay: "payments.method.apple_pay",
  googlePay: "payments.method.google_pay",
  link: "payments.method.link",
} as const;

export type ExpressFlagKey =
  | typeof EXPRESS_FLAG_KEY
  | (typeof EXPRESS_METHOD_FLAGS)[keyof typeof EXPRESS_METHOD_FLAGS];

/** Where the express conditions read a flag: `isEnabled`, or a test's fake. */
export type ExpressFlagReader = (
  key: ExpressFlagKey,
  scope?: { readonly kind: "locale" | "country"; readonly ref: string },
) => Promise<boolean>;

/** Which wallet methods the panel may offer: each one's flag. */
export interface ExpressMethods {
  readonly applePay: boolean;
  readonly googlePay: boolean;
  readonly link: boolean;
}

/** The production reader. A flag with no row reads as off: express fails closed. */
const databaseFlags: ExpressFlagReader = async (key, scope) => {
  try {
    const { isEnabled } = await import("@/lib/flags");
    return await (scope === undefined ? isEnabled(key) : isEnabled(key, scope));
  } catch (error) {
    logger.error(
      {
        code: "flag_unreadable",
        flag: key,
        error_class: error instanceof Error ? error.name : "unknown",
      },
      "checkout.express.flag",
    );
    return false;
  }
};

/** The panel's server-visible conditions (the file header), or `null` when any fails. */
export async function expressMethods(
  draft: Pick<Draft, "mode" | "lines" | "plan">,
  locale: LocaleCode,
  flags: ExpressFlagReader = databaseFlags,
): Promise<ExpressMethods | null> {
  if ((draft.plan ?? null) !== null) return null;
  if (draft.mode !== "test" && draft.mode !== "live") return null;
  if (draft.lines.length === 0) return null;
  if (!(await flags(EXPRESS_FLAG_KEY, { kind: "locale", ref: locale }))) {
    return null;
  }
  for (const country of new Set(draft.lines.map((line) => line.countryIso))) {
    if (!(await flags(EXPRESS_FLAG_KEY, { kind: "country", ref: country }))) {
      return null;
    }
  }
  const methods: ExpressMethods = {
    applePay: await flags(EXPRESS_METHOD_FLAGS.applePay),
    googlePay: await flags(EXPRESS_METHOD_FLAGS.googlePay),
    link: await flags(EXPRESS_METHOD_FLAGS.link),
  };
  return methods.applePay || methods.googlePay || methods.link ? methods : null;
}

/**
 * The Apple Pay and Google Pay flags alone (X.6; TASK-422): they also govern step 4's Payment
 * Element, whose `wallets` entry for a method is `'never'` while its flag is off.
 */
export async function walletFlags(
  flags: ExpressFlagReader = databaseFlags,
): Promise<{ readonly applePay: boolean; readonly googlePay: boolean }> {
  return {
    applePay: await flags(EXPRESS_METHOD_FLAGS.applePay),
    googlePay: await flags(EXPRESS_METHOD_FLAGS.googlePay),
  };
}

/** X.4: a full name of 1 to 200 graphemes (the count is the same in every launch locale). */
const PAYER_NAME_GRAPHEMES = 200;
const GRAPHEME_LOCALE: LocaleCode = "en";
const EMAIL_MAX = 254;

/** X.4's body, exactly: anything else (a street, a postcode, an amount to charge) is refused. */
export const ExpressPayInputSchema = z
  .object({
    expectedTotalMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    expectedCurrency: MoneySchema.shape.currency,
    payer: z
      .object({
        name: z.string().refine((value) => {
          const count = countGraphemes(value.trim(), GRAPHEME_LOCALE);
          return count >= 1 && count <= PAYER_NAME_GRAPHEMES;
        }),
        email: z.email().max(EMAIL_MAX),
        phone: z.string().max(64).nullable(),
        countryIso: z
          .string()
          .regex(/^[A-Z]{2}$/u)
          .nullable(),
      })
      .strict(),
  })
  .strict();
export type ExpressPayInput = z.infer<typeof ExpressPayInputSchema>;
export type ExpressPayer = ExpressPayInput["payer"];

/** Why `payExpress` refused; each maps to an existing notice on step 3 (X.4). */
export const expressRefusals = [
  "invalid",
  "unavailable",
  "expired",
  "price_changed",
  "buyer_invalid",
  "changed",
  "refused",
] as const;
export type ExpressRefusal = (typeof expressRefusals)[number];

/** What the island is told. A refusal makes the island call `event.paymentFailed()`. */
export type ExpressPayOutcome =
  | { readonly outcome: "pay"; readonly clientSecret: string }
  | {
      readonly outcome: "refused";
      readonly reason: ExpressRefusal;
      /** `price_changed`: both totals of `checkout.price.changed`. */
      readonly old?: IntegerMoney;
      readonly new?: IntegerMoney;
      /** `changed`: the screen whose notice says what changed (a date gone, a line closed). */
      readonly location?: string;
      /** `refused` after placement: the pay step's own message key. */
      readonly messageKey?: string;
    }
  /** Already paid (another tab): the confirmation page. */
  | { readonly outcome: "done"; readonly location: string };

/** What `runPayExpress` is handed: a step's context, and the express flag reader (tests). */
export interface ExpressContext extends StepContext {
  readonly expressFlags?: ExpressFlagReader;
}

const ProfileRow = z.object({
  email: z.string(),
  name: z.string().nullable(),
  phone_e164: z.string().nullable(),
  country_iso2: z.string().nullable(),
});
type Profile = z.infer<typeof ProfileRow>;

/** The signed-in buyer's customer row (X.3, spec 010 R2), read only. */
async function profileOf(
  context: StepContext,
  customerId: string,
): Promise<Profile | null> {
  const id = z.uuid().safeParse(customerId);
  if (!id.success) return null;
  const [row] = await withDraftConnection(context.connection, (executor) =>
    executor.execute(sql`
      SELECT email_normalised AS email, name, phone_e164, country_iso2
        FROM customer WHERE id = ${id.data} AND redacted = false`),
  );
  return row === undefined ? null : ProfileRow.parse(row);
}

/** The locale's region as the country of residence (step 3's default), or `""`. */
export function residenceDefault(locale: LocaleCode): string {
  return /-([A-Z]{2})$/u.exec(localeConfig(locale).bcp47)?.[1] ?? "";
}

/**
 * The payer as step 3's buyer (X.3), or `null` when step 3 would refuse it. The profile's
 * values win where present; a wallet phone that does not parse is dropped, never refused.
 */
export function expressBuyer(
  payer: ExpressPayer,
  locale: LocaleCode,
  mode: Draft["mode"],
  profile: Profile | null = null,
): DraftBuyer | null {
  const country =
    profile?.country_iso2 ?? payer.countryIso ?? residenceDefault(locale);
  const rawPhone = profile?.phone_e164 ?? payer.phone;
  const phone =
    rawPhone === null ? null : parseBuyerPhone(rawPhone.trim(), country);
  const parsed = BuyerStepSchema({ locale }).safeParse({
    email: profile?.email ?? payer.email,
    buyerName: profile?.name ?? payer.name,
    buyerPhone: phone?.ok === true ? phone.e164 : "",
    residenceCountry: country,
  });
  if (!parsed.success) return null;
  // Spec 021 (AC-2): a disposable address is refused in `test` and `live`, as on step 3.
  if (
    (mode === "test" || mode === "live") &&
    isDisposableEmail(parsed.data.email)
  ) {
    return null;
  }
  return parsed.data;
}

/** A schema failure inside the payer only (a malformed email, a long name) is `buyer_invalid`. */
function refusalOf(error: z.ZodError): ExpressRefusal {
  return error.issues.every(
    (issue) => issue.path[0] === "payer" && issue.code !== "unrecognized_keys",
  )
    ? "buyer_invalid"
    : "invalid";
}

function refused(
  reason: ExpressRefusal,
  extra: Omit<
    Extract<ExpressPayOutcome, { outcome: "refused" }>,
    "outcome" | "reason"
  > = {},
): ExpressPayOutcome {
  return { outcome: "refused", reason, ...extra };
}

/** A placement that did not place, as the island's refusal. */
function placementRefusal(
  placed: Exclude<PlaceOutcome, { kind: "placed" }>,
  locale: LocaleCode,
): ExpressPayOutcome {
  switch (placed.kind) {
    case "price_changed":
    case "reductions_changed":
    case "discount_changed":
      return refused("price_changed", { old: placed.old, new: placed.new });
    case "buyer_invalid":
      return refused("buyer_invalid");
    case "redirect":
      return refused("changed", { location: placed.location });
    case "expired":
      return refused("expired", { location: stepPath(locale, "details") });
    case "closed":
      return refused("unavailable");
    case "refused":
      return refused("refused", { messageKey: "checkout.error.unable" });
  }
}

/**
 * A placed purchase whose date is gone (TASK-607, as "Pay" after TASK-581): nothing is
 * confirmed. A purchase paid meanwhile goes to the confirmation and one whose attempts ended to
 * step 4; otherwise the panel shows `checkout.error.dateGone` and sweep (b) closes the purchase.
 */
async function dateGoneOutcome(
  step: NonNullable<ReturnType<typeof paymentStepFor>>,
  draft: Draft,
  purchaseId: string,
  locale: LocaleCode,
  reason: string,
): Promise<ExpressPayOutcome> {
  logger.info(
    {
      draft_id: draft.id,
      purchase_id: purchaseId,
      mode: draft.mode,
      outcome: "refused",
      reason,
    },
    "checkout.express.refused",
  );
  const synced = await step.sync?.(purchaseId);
  if (synced?.kind === "paid") {
    return { outcome: "done", location: `/${locale}/checkout/done` };
  }
  if (synced?.kind === "ended") {
    return refused("changed", { location: stepPath(locale, "review") });
  }
  return refused("refused", { messageKey: "checkout.error.dateGone" });
}

/** `payExpress` (the file header). Never throws for a buyer's input. */
export async function runPayExpress(
  context: ExpressContext,
  raw: unknown,
): Promise<ExpressPayOutcome> {
  if (!isLocaleCode(context.locale)) return refused("invalid");
  const locale = context.locale;
  const input = ExpressPayInputSchema.safeParse(raw);
  if (!input.success) return refused(refusalOf(input.error));
  const now = (context.now ?? (() => new Date()))();
  const lookup = await loadDraft(context.token, now, context.connection);
  if (lookup.status !== "active") return refused("expired");
  const draft = lookup.draft;
  const step =
    draft.mode === "test" || draft.mode === "live"
      ? paymentStepFor(draft.mode)
      : null;
  if (step?.confirm === undefined) return refused("unavailable");

  let purchaseId = draft.purchaseId;
  if (purchaseId === null) {
    const methods = await expressMethods(draft, locale, context.expressFlags);
    if (methods === null) {
      logger.info(
        { draft_id: draft.id, mode: draft.mode, reason: "unavailable" },
        "checkout.express.refused",
      );
      return refused("unavailable");
    }
    const profile =
      context.sessionCustomerId == null
        ? null
        : await profileOf(context, context.sessionCustomerId);
    const placed = await placeBasket(
      {
        ...placeContextOf(context, locale),
        express: {
          buyer: expressBuyer(input.data.payer, locale, draft.mode, profile),
        },
      },
      {
        amountMinor: input.data.expectedTotalMinor,
        currency: input.data.expectedCurrency,
      },
    );
    if (placed.kind !== "placed") {
      const answer = placementRefusal(placed, locale);
      logger.info(
        {
          draft_id: draft.id,
          mode: draft.mode,
          outcome: "refused",
          reason: answer.outcome === "refused" ? answer.reason : placed.kind,
        },
        "checkout.express.refused",
      );
      return answer;
    }
    purchaseId = placed.purchaseId;
    logger.info(
      { draft_id: draft.id, purchase_id: purchaseId, mode: draft.mode },
      "checkout.express.placed",
    );
  } else {
    const reason = await placedDateRefusal(draft.lines, now);
    if (reason !== null) {
      return dateGoneOutcome(step, draft, purchaseId, locale, reason);
    }
  }

  // Spec 014 §5.2: the wallet sheet is Stripe's, so the press is tagged Stripe; a destination the
  // founder switched to the fallback answers `processor_changed` and nothing is created.
  const confirmed = await step.confirm(purchaseId, { processor: "stripe" });
  switch (confirmed.kind) {
    case "confirm":
      return { outcome: "pay", clientSecret: confirmed.clientSecret };
    case "processor_changed":
    case "hosted":
      return refused("unavailable");
    case "payments_unavailable":
      logger.warn(
        {
          purchase_id: purchaseId,
          mode: draft.mode,
          reason: "payments_unavailable",
        },
        "checkout.express.unavailable",
      );
      return refused("unavailable");
    case "not_payable":
      return { outcome: "done", location: `/${locale}/checkout/done` };
    case "refused":
      return refused("refused", { messageKey: confirmed.messageKey });
  }
}
