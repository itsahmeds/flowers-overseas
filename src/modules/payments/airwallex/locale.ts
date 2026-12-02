/**
 * The hosted payment page's language for each of our locales (spec 014 §7 "Hosted page
 * language", AC-24; TASK-502). One table; any other locale (a pseudo-locale, one added later
 * without a row) gets `en`, as does a language the pinned version's hosted page lacks (the
 * runbook records it). The decline text on that page is Airwallex's, not ours.
 */

/** The hosted page languages we send (Airwallex's `locale` option). */
export type AirwallexLocale = "en" | "de" | "pl";

const AIRWALLEX_LOCALES: Readonly<Record<string, AirwallexLocale>> = {
  en: "en",
  "en-gb": "en",
  de: "de",
  pl: "pl",
};

/** The hosted page's language for `locale`; `en` for anything that is not one of ours. */
export function airwallexLocale(locale: string): AirwallexLocale {
  return Object.hasOwn(AIRWALLEX_LOCALES, locale)
    ? (AIRWALLEX_LOCALES[locale] ?? "en")
    : "en";
}
