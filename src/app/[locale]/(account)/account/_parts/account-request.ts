/**
 * The account pages' request helpers (spec 018 §14 A-founder-2026-10-22 C.5, C.13, AC-25, AC-34;
 * TASK-344): the `account.open` flag for a locale, the locale of a route, the order modes the
 * account lists in this environment, and the buyer's RLS-scoped runner. TASK-352 adds the
 * `account.recipients` flag, the account runner of `@/modules/customers` and the two page paths;
 * TASK-353 the `account.reminders` flag, the `system` runner for the reminder consent and two paths.
 */
import { randomUUID } from "node:crypto";

import { isLocaleCode, type LocaleCode } from "@/config/locales";
import { type BuyerContext, toDbContext } from "@/lib/auth/buyer";
import { appEnvironment } from "@/lib/env.schema";
import { isEnabled } from "@/lib/flags";
import { logger } from "@/lib/logger";
import { routableLocale } from "@/modules/i18n";
import { type AccountRunner, systemAccountRunner } from "@/modules/customers";
import {
  accountOrderModes,
  type CustomerRunner,
  customerRunner,
} from "@/modules/orders/account-orders";
import { referralsProgrammeOn } from "@/modules/referrals";

/**
 * Whether the account is on for `locale` (AC-34): `account.open` globally, or for that locale.
 * A flag that cannot be read is off (fail closed: the routes answer 404).
 */
export async function accountOpen(locale: LocaleCode): Promise<boolean> {
  try {
    if (await isEnabled("account.open")) return true;
    return await isEnabled("account.open", { kind: "locale", ref: locale });
  } catch (error) {
    logger.warn(
      { error_name: error instanceof Error ? error.name : "unknown" },
      "account.flag_unreadable",
    );
    return false;
  }
}

/**
 * Whether saved recipients are on (spec 018 §14 C.7.3, C.11; TASK-352): `account.recipients`,
 * global. A flag that cannot be read is off: the page answers 404 and the save box is absent.
 */
export async function recipientsOpen(): Promise<boolean> {
  try {
    return await isEnabled("account.recipients");
  } catch (error) {
    logger.warn(
      { error_name: error instanceof Error ? error.name : "unknown" },
      "account.flag_unreadable",
    );
    return false;
  }
}

/**
 * Whether occasion reminders are on (spec 018 §14 C.7.4, C.11; TASK-353): `account.reminders`,
 * global. A flag that cannot be read is off: the page answers 404 and the nav item is absent.
 */
export async function remindersOpen(): Promise<boolean> {
  try {
    return await isEnabled("account.reminders");
  } catch (error) {
    logger.warn(
      { error_name: error instanceof Error ? error.name : "unknown" },
      "account.flag_unreadable",
    );
    return false;
  }
}

/**
 * Whether the shell lists the store credit page (spec 050 §5.3; TASK-486): the referral
 * programme's flag. A flag that cannot be read is off, as for the two above, so the shell of every
 * account page never fails on it (TASK-343: the AC-33 axe surfaces found it did).
 */
export async function creditOpen(): Promise<boolean> {
  try {
    return await referralsProgrammeOn();
  } catch (error) {
    logger.warn(
      { error_name: error instanceof Error ? error.name : "unknown" },
      "account.flag_unreadable",
    );
    return false;
  }
}

/**
 * The `system` database context as the customers module's runner (TASK-353): only for the
 * reminder consent columns and `consent_log`, which a buyer session may not write, and only for
 * the customer the server resolved from the session.
 */
export const asSystemAccount: AccountRunner =
  systemAccountRunner("account.reminders");

/** The route's locale when the site serves it, else `null` (the page answers 404). */
export function accountLocale(requested: string): LocaleCode | null {
  const code = routableLocale(requested)?.code;
  return code !== undefined && isLocaleCode(code) ? code : null;
}

/** The order modes the account lists here: `live`, plus `test` outside production (AC-25). */
export function listedModes(): readonly string[] {
  return accountOrderModes(appEnvironment(process.env));
}

/** The buyer's `customer` database context as a runner: RLS scopes every read (AC-25). */
export function asCustomer(context: BuyerContext): CustomerRunner {
  return customerRunner(toDbContext(context, randomUUID()));
}

/** The buyer's `customer` database context as the customers module's runner (RLS). */
export function asCustomerAccount(context: BuyerContext): AccountRunner {
  const run = asCustomer(context);
  return (fn) => run((executor) => fn(executor));
}

/** `/{locale}/account/details`. */
export function detailsPath(locale: LocaleCode): string {
  return `/${locale}/account/details`;
}

/**
 * The `system` context for the account's emails and sign-in methods (spec 018 §14
 * A-founder-2026-10-25a S.4; TASK-416): `accounts` and `buyer_email_claim` are `system` only, and
 * every call names the user the server resolved from the session.
 */
export const asSystemEmails: AccountRunner =
  systemAccountRunner("account.emails");

/** `/{locale}/account/emails/confirm`: T19's link opens this (S.4). */
export function emailConfirmPath(locale: LocaleCode): string {
  return `/${locale}/account/emails/confirm`;
}

/** `/{locale}/account/credit` (spec 050 §5.3; TASK-486). */
export function creditPath(locale: LocaleCode): string {
  return `/${locale}/account/credit`;
}

/** The store credit modes the account reads: the listed order modes that hold credit. */
export function creditModes(): readonly ("test" | "live")[] {
  return listedModes().filter(
    (mode): mode is "test" | "live" => mode === "test" || mode === "live",
  );
}

/** `/{locale}/account/recipients`. */
export function recipientsPath(locale: LocaleCode): string {
  return `/${locale}/account/recipients`;
}

/** `/{locale}/account/reminders`. */
export function remindersPath(locale: LocaleCode): string {
  return `/${locale}/account/reminders`;
}

/** `/{locale}/account/reminders/unsubscribe`: the stop page, no session needed (C.13). */
export function reminderUnsubscribePath(locale: LocaleCode): string {
  return `/${locale}/account/reminders/unsubscribe`;
}

/** `/{locale}/account/privacy` (spec 018 §5.3 task 5; TASK-345). */
export function privacyPath(locale: LocaleCode): string {
  return `/${locale}/account/privacy`;
}

/** `/{locale}/account/privacy-request`: the guest form and its verified link, no session (C.13). */
export function privacyRequestPath(locale: LocaleCode): string {
  return `/${locale}/account/privacy-request`;
}

/** The `system` context for the privacy requests (TASK-345): the request rows are system-written. */
export const asSystemPrivacy: AccountRunner = systemAccountRunner("privacy");

/** Enqueues `privacy.export` or `privacy.erase` for one request, keyed by it. */
export async function enqueuePrivacyJob(
  name: "privacy.export" | "privacy.erase",
  requestId: string,
): Promise<void> {
  const { enqueue, ensureQueue, withBoss } = await import("@/jobs/runtime");
  await withBoss(async (boss) => {
    await ensureQueue(boss, name);
    await enqueue(
      boss,
      name,
      { requestId },
      {
        requestId: `privacy:${requestId}`,
        singletonKey: `${name}:${requestId}`,
      },
    );
  });
}

/** `/{locale}/account/orders/{reference}`. */
export function orderDetailPath(locale: LocaleCode, reference: string): string {
  return `/${locale}/account/orders/${reference}`;
}

/** `/{locale}/account/invoices/{invoiceId}`: the owner's download, no token (AC-23). */
export function invoicePath(locale: LocaleCode, invoiceId: string): string {
  return `/${locale}/account/invoices/${invoiceId}`;
}
