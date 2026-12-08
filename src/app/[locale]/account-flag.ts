/**
 * Whether the buyer account is on (spec 018 AC-34, §14 A-founder-2026-10-22 C.13; TASK-344,
 * TASK-555): the `account.open` flag for a locale, and whether the site chrome links to the
 * account. Its own small file outside `(account)`, so the locale layout and the route header can
 * ask without importing the account pages, whose copy is not indexable-page copy
 * (`(account)/account/_parts/account-request.ts` re-exports `accountOpen`).
 */
import { cache } from "react";

import type { LocaleCode } from "@/config/locales";
import { cmsSourceFor } from "@/config/countries";
import { buildDatabaseConfigured } from "@/lib/build-login";
import { appEnvironment } from "@/lib/env.schema";
import { isEnabled } from "@/lib/flags";
import { logger } from "@/lib/logger";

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

/** Whether this deployment reads flags at all: where the catalogue reads the database. */
export function accountFlagReadable(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return (
    cmsSourceFor(
      appEnvironment(environment),
      buildDatabaseConfigured(environment),
    ) === "database"
  );
}

/**
 * Whether the header and footer link to `/{locale}/account` (AC-34, AC-51): exactly while the
 * account is on for the locale. Where there is no database (a laptop, CI's preview, the clean
 * build) the link is absent. Read once per render.
 */
export const accountLinkShown = cache(
  async (locale: LocaleCode): Promise<boolean> =>
    accountFlagReadable() && (await accountOpen(locale)),
);
