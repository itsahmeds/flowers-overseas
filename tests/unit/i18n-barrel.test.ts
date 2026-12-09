/**
 * T-03 / AC-3 (TASK-034): the `src/modules/i18n` barrel exports the documented functions and types
 * and **nothing else** — no provider instance, no injection hook, no `messages/` path.
 *
 * The export list is pinned, not merely filtered: adding `staticLocaleRegistry`,
 * `repoMessageSource`, `withLocaleRegistry` or a mutable config object to `index.ts` fails here,
 * which is what keeps spec 002/012's "hydrate from Postgres without touching a caller" promise
 * enforceable (AC-5) rather than aspirational. A later spec-003 task that legitimately adds a
 * function (the formatters, `alternatesFor`, …) extends `PINNED_EXPORTS` in the same PR.
 *
 * `MessagesSchema`, `MessageMetaSchema` and `MessageMetaManifestSchema` (TASK-038) join
 * `MoneySchema` in `PINNED_SCHEMA_EXPORTS`; `MESSAGE_META_COLUMNS` and `messageMeta` are in
 * `FORBIDDEN_EXPORTS` instead, because the `message_catalog` column mapping is a fact spec 012's
 * mirror needs *inside* the module and the manifest reader is a provider read, not a caller API.
 *
 * TASK-039 adds `unreviewedShare`, `localeBetaTag`, `isLocaleIndexable` and `alternatesFor` —
 * four functions, no data. `UNREVIEWED_SHARE_THRESHOLD` (a constant), `resetReviewCache()` (the
 * memoisation test hook) and `emitInHreflang()` (an internal predicate) go to
 * `FORBIDDEN_EXPORTS`: a caller able to reach the first two could move the indexability answer at
 * runtime, which is the same objection AC-3 raises to `withLocaleRegistry`.
 *
 * TASK-042 adds `routableLocale`, `routableLocaleCodes` (the launch locales plus the pseudo-
 * locales, when `ENABLE_PSEUDO_LOCALES` is on) and `pseudoCatalogue` (the pure `en → en-XA/ar-XB`
 * derivation). Three functions, no data: the flag is read inside `src/config/locales.ts` and no
 * export lets a caller move it, `PSEUDO_LOCALES`/`isPseudoLocaleCode` stay in `src/config`, and
 * `generatePseudoCatalogues`/`mapIcuText` stay module-internal in `pseudo.ts`.
 *
 * TASK-041 adds `parseAcceptLanguage`, `preferredLocale`, the `LocaleSuggestionBanner` Server
 * Component and `LocaleCookieSchema` — the fifth pinned schema, here for the `MoneySchema`
 * reason: `fo_locale` is read back from `document.cookie` and spec 004's currency UI will ask
 * "is this a locale code the application offers?" without restating the enum. The island's own
 * seams are in `FORBIDDEN_EXPORTS`: `decideSuggestion`, `languagePreferences`, `readLocaleCookie`,
 * `serialiseLocaleCookie` and `suggestionCandidates` are how the banner is assembled, and the two
 * cookie constants are exported configuration of exactly the kind AC-3 forbids. `LocaleSwitcher`
 * and `LocaleSuggestionBanner` were the two components in the list; TASK-119 replaced the second
 * with `LanguagePopup` and its seams (`decideLanguagePopup`, `popupHint`, `popupCandidates`).
 *
 * `LocaleSwitcher` (TASK-035) is the first component in the list. It is still a function and still
 * carries no configuration — a Server Component reading the registry through the same accessor as
 * every other export — so the "functions only, no mutable config" assertion below holds unchanged.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import * as barrel from "../../src/modules/i18n";

const repoRoot = resolve(__dirname, "../..");

/** Every runtime export of `src/modules/i18n/index.ts`, in alphabetical order. */
const PINNED_EXPORTS = [
  "AddressInputSchema",
  "LanguageAlternates",
  "LanguagePopup",
  "LocaleCookieSchema",
  "LocaleSwitcher",
  "MessageMetaManifestSchema",
  "MessageMetaSchema",
  "MessagesSchema",
  "MoneySchema",
  "formatAddressBlock",
  "formatAddressLine",
  "normalisePostcode",
  "postcodeRegex",
  "collator",
  "documentFallbackLocale",
  "fallbackChain",
  "getLocaleRegistry",
  "isLaunchLocale",
  // Spec 003 §14 A-founder-2026-10-19d (AC-3 as amended; TASK-280): what the popup may offer.
  "languageOffer",
  "launchLocale",
  "launchLocaleCodes",
  "launchLocales",
  "countGraphemes",
  // TASK-447 (spec 019): a currency's name in the locale, for the discount summary.
  "formatCurrencyName",
  // TASK-455 (spec 046 §5.3): a language's name in the locale, for the admin feed names.
  "formatLanguageName",
  "formatDate",
  // Added by TASK-187 (spec 008 A15, the country occasion's date): the parts of one
  // `formatDate` value, so the artboard's day, month, weekday and year come from one formatter.
  "formatDateParts",
  // TASK-393 (spec 009): the delivery countdown's time left, in the locale.
  "formatDuration",
  // TASK-302 (spec 012b §2.9): the ledger's answer for repository text, read by the loaders.
  "getFileReviewIndex",
  "formatList",
  "formatMinorNumber",
  "formatMoney",
  "formatNumber",
  // TASK-440 (spec 030b §5.2): the admin finance formatters, exact decimals into `Intl`.
  "formatPercentBp",
  "formatPercentFromBasisPoints",
  "formatRange",
  // TASK-437: a range's two ends, for a key that joins them in words (no dash).
  "formatRangeEnds",
  "formatRatePpm",
  "formatRatingBp",
  // TASK-204 (spec 010 AC-12): a country's name in the locale, for the residence select.
  "formatRegionName",
  "formatRelativeTime",
  "formatTimeInZone",
  // TASK-445 (spec 019): an admin wall-clock date-time to and from an instant in a zone.
  "instantToWallClock",
  "wallClockToInstant",
  // TASK-449: the reminder email's source hash and per-locale reviewed check.
  "messageSourceHash",
  "messagesReviewedFor",
  "loadMessages",
  // TASK-119: the language popup's gate attribute, rendered on `<html>` by the layout.
  "localeGateDocumentAttributes",
  "localePath",
  // Added by TASK-067 (spec 005 AC-11): integer minor units as a locale-independent decimal
  // string, so `Offer.price` and the rendered price are digit-shifted by the same code.
  "moneyDecimalString",
  "namespacesFor",
  "parseLocaleFromPath",
  "sortBy",
  "alternatesFor",
  // Added by TASK-094 (spec 007 AC-13): the newest `reviewedAt` day in the locale's catalogue
  // chain, which is one of the three `<lastmod>` sources a sitemap row is the maximum of. A
  // function over the manifests, like the three below it — no manifest and no path leaves here.
  "catalogueUpdatedAt",
  "isLocaleIndexable",
  "localeBetaTag",
  "unreviewedShare",
  "pseudoCatalogue",
  "routableLocale",
  "routableLocaleCodes",
  // Added by TASK-237 (spec 003 §14 A-founder-2026-10-14c clause 1, AC-45/AC-46): the launch
  // locales with `shown: true`, in registry order — the one list every language menu, the footer
  // row and the popup offer. A function over the provider, no data.
  "shownLocales",
  "parseAcceptLanguage",
  "preferredLocale",
  // Added by TASK-105 (spec 008 AC-4, AC-1's routing half): the two listing URL builders. Both are
  // functions that compose through `localePath()` and contribute no string of their own, so the
  // locale's authored `pathSegments` stay the only source of a fixed segment. The *values* they
  // are built from — the six page-type names — deliberately stay out of this barrel and live in
  // `src/modules/catalog` as `listingPageTypes`, because a value list is exactly what AC-3 keeps
  // out of here.
  "listingPath",
  "productPath",
  // Added by TASK-123 (spec 009 §2, AC-5/AC-6): the wall clock in an IANA zone, as integers. It
  // is a function of (instant, zone) with no locale, no provider and no state, and it lives in
  // this module for the reason `format.ts` states — `fo/no-adhoc-intl` puts the single door to
  // ICU here, and ICU's zone database is the only source in the runtime for "was Warsaw on CET
  // or CEST at this instant". **No date is computed there**: every piece of arithmetic that
  // turns these integers into a delivery grid is in `src/modules/geo/delivery` (plan/03 §9/§10).
  "zonedClock",
  // Added by TASK-293 (spec 012b §5.2): the review ledger's entry points — the one writer
  // (`attest`, and `requestChange`, an attestation with a note), the review state of a subject
  // and its hash. Functions over the ledger; the database and snapshot providers stay inside.
  "attest",
  "requestChange",
  "reviewState",
  "subjectHash",
  // Added by TASK-321 (spec 044 §2.4): the blog revision's hash, `subjectHash`'s third kind.
  "blogRevisionHash",
  "AttestInputSchema",
  "RequestChangeInputSchema",
  // Added by TASK-303 (spec 012b §2.9, AC-33): the translations queue's pure half: the deployed
  // repository text per locale, its hash, and each subject's place in the queue.
  "fileTextHash",
  "fileTexts",
  "messageTexts",
  "queueCounts",
  "queueKey",
  "queueOf",
  "repositoryTextLookupOf",
].sort();

/**
 * The only exports allowed not to be functions: zod schemas callers need at their own boundaries
 * (TASK-036 exports `MoneySchema` because money crosses every API, form and job boundary and
 * `plan/12` §2 would otherwise be met by a hand-written money schema per caller). Each must be a
 * real zod schema — not an object literal, not a config bag — and carries no locale set, no
 * provider and no setter, which is what AC-3 actually forbids.
 */
const PINNED_SCHEMA_EXPORTS = [
  "AddressInputSchema",
  "LocaleCookieSchema",
  "MessageMetaManifestSchema",
  "MessageMetaSchema",
  "MessagesSchema",
  "MoneySchema",
  // TASK-293: what an admin action parses a review decision with (spec 012b §5.2).
  "AttestInputSchema",
  "RequestChangeInputSchema",
];

/** Names that must never appear in the barrel, with the reason each is a seam and not an API. */
const FORBIDDEN_EXPORTS = [
  "AcceptLanguageSchema",
  "FO_LOCALE_COOKIE",
  "FO_LOCALE_MAX_AGE",
  "decideLanguagePopup",
  "languagePreferences",
  "popupCandidates",
  "popupHint",
  "readLocaleCookie",
  "serialiseLocaleCookie",
  "UNREVIEWED_SHARE_THRESHOLD",
  "resetReviewCache",
  "emitInHreflang",
  "MESSAGE_META_COLUMNS",
  "messageMeta",
  "staticLocaleRegistry",
  "repoMessageSource",
  "withLocaleRegistry",
  "withMessageSource",
  "localeRegistryOf",
  "getMessageSource",
  "resolveCatalogue",
  // TASK-293: the ledger's providers are seams, not an API.
  "dbAttestationProvider",
  "snapshotAttestationProvider",
];

describe("the i18n barrel (AC-3)", () => {
  it("exports exactly the pinned list", () => {
    expect(Object.keys(barrel).sort()).toEqual(PINNED_EXPORTS);
  });

  it("exports no provider instance and no injection hook", () => {
    for (const name of FORBIDDEN_EXPORTS) {
      expect(barrel, name).not.toHaveProperty(name);
    }
  });

  it("exports functions only, apart from the pinned zod schemas", () => {
    for (const [name, value] of Object.entries(barrel)) {
      if (PINNED_SCHEMA_EXPORTS.includes(name)) continue;
      expect(typeof value, name).toBe("function");
    }
  });

  it("exports each pinned schema as a zod schema and nothing mutable", () => {
    for (const name of PINNED_SCHEMA_EXPORTS) {
      const value = (barrel as Record<string, unknown>)[name];
      expect(value, name).toBeInstanceOf(z.ZodType);
      expect(Object.keys(value as object), name).not.toContain("set");
    }
  });

  it("names no `messages/` path", () => {
    const source = readFileSync(
      resolve(repoRoot, "src/modules/i18n/index.ts"),
      "utf8",
    );
    const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(code).not.toContain("messages/");
    expect(code).not.toContain(".json");
  });
});
