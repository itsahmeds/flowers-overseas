/**
 * The confirmation's account nudge, the parts that decide (spec 018 §14 A-founder-2026-10-22
 * C.6; AC-34, AC-50 nudge start, AC-52; TASK-555). `./actions.ts` is the thin `"use server"` glue
 * around `runAccountNudge`; spec 013's state asks `accountNudgeOffered` before it draws the nudge.
 *
 * **When it shows** (`accountNudgeOffered`): on a `live` purchase's paid state, while the account
 * is on for the locale (`account.open`), unless the buyer session's customer owns the order.
 *
 * **What a press does** (`runAccountNudge`): the form posts nothing but the action, bound to the
 * page's locale and the delivery's `FO-` reference (already printed on the page). The server reads
 * the purchase from the `fo_checkout` cookie, finds the delivery by that reference, reads the
 * order's own email and queues T14 to it through the buyer sign-in core (its per-address limit and
 * global cap apply), with the return path `/{locale}/account/orders/{reference}` stored in the
 * surface's `callback-url` cookie (AC-50: same browser lands there, any other on the account
 * home). The answer is a 303 to `/{locale}/checkout/done?account=sent` whatever the address, so
 * the page never says whether a link went out. No cookie, a demo or test purchase, a reference of
 * another purchase, or the flag off: 404 and nothing is sent. No address is logged or printed.
 */
import { z } from "zod";

import type { LocaleCode } from "@/config/locales";
import type { Confirmation } from "@/modules/checkout";

/** The query the page reads after a press: `?account=sent`. */
export const ACCOUNT_NUDGE_PARAM = "account";
export const ACCOUNT_NUDGE_SENT = "sent";

const AccountNudgeQuerySchema = z.object({
  [ACCOUNT_NUDGE_PARAM]: z.literal(ACCOUNT_NUDGE_SENT),
});

/** Whether the page's query is the nudge's sent state; anything else is the plain nudge. */
export function accountNudgeSentFrom(
  params: Readonly<Record<string, string | readonly string[] | undefined>>,
): boolean {
  return AccountNudgeQuerySchema.safeParse(params).success;
}

/** `/{locale}/checkout/done?account=sent`. */
export function nudgeSentPath(locale: LocaleCode): string {
  return `/${locale}/checkout/done?${ACCOUNT_NUDGE_PARAM}=${ACCOUNT_NUDGE_SENT}`;
}

/** `/{locale}/account/orders/{reference}`: where the emailed link lands in this browser. */
export function nudgeReturnPath(locale: LocaleCode, reference: string): string {
  return `/${locale}/account/orders/${reference}`;
}

/** What the nudge's display reads. */
export interface AccountNudgeOfferDeps {
  /** `accountOpen(locale)` in production: `account.open` globally or for the locale. */
  readonly open: (locale: LocaleCode) => Promise<boolean>;
  /** Whether a buyer session's customer owns the order `reference` names (RLS read). */
  readonly ownsOrder: (reference: string) => Promise<boolean>;
}

/** Whether the nudge shows for a paid `live` delivery (the file header). */
export async function accountNudgeOffered(
  reference: string,
  locale: LocaleCode,
  deps: AccountNudgeOfferDeps,
): Promise<boolean> {
  if (!(await deps.open(locale))) return false;
  return !(await deps.ownsOrder(reference));
}

/** What a press reads and does. */
export interface AccountNudgeDeps {
  readonly open: (locale: LocaleCode) => Promise<boolean>;
  /** `confirmationFor(token)` over the `fo_checkout` cookie in production. */
  readonly confirmation: () => Promise<Confirmation>;
  /** The order's own email (`buyer_snapshot`), `null` when it has none. */
  readonly email: (orderId: string) => Promise<string | null>;
  /** Queues T14 to `email` in `locale` through the buyer sign-in core. */
  readonly send: (email: string, locale: LocaleCode) => Promise<void>;
}

export type AccountNudgeAnswer =
  | {
      readonly kind: "sent";
      /** The page in its sent state. */
      readonly to: string;
      /** The return path the `callback-url` cookie stores (AC-50). */
      readonly returnPath: string;
    }
  | { readonly kind: "not_found" };

const NOT_FOUND: AccountNudgeAnswer = { kind: "not_found" };

/** One press of "Save to my account" (the file header). */
export async function runAccountNudge(
  input: { readonly locale: LocaleCode; readonly reference: unknown },
  deps: AccountNudgeDeps,
): Promise<AccountNudgeAnswer> {
  const reference = z.string().min(1).max(32).safeParse(input.reference);
  if (!reference.success) return NOT_FOUND;
  if (!(await deps.open(input.locale))) return NOT_FOUND;
  const confirmation = await deps.confirmation();
  if (confirmation.kind !== "placed" || confirmation.mode !== "live") {
    return NOT_FOUND;
  }
  const delivery = confirmation.deliveries.find(
    (candidate) => candidate.reference === reference.data,
  );
  if (delivery === undefined) return NOT_FOUND;
  const email = await deps.email(delivery.orderId);
  if (email !== null) await deps.send(email, input.locale);
  return {
    kind: "sent",
    to: nudgeSentPath(input.locale),
    returnPath: nudgeReturnPath(input.locale, delivery.reference),
  };
}
