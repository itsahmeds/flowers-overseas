/**
 * What the business page draws beyond its prose (spec 048 §2 "The page", "The enquiry form",
 * §5.3, §5.4; AC-5, AC-13; TASK-480).
 *
 *  - `liveDestinationLinks`: one link per destination whose `corridorState()` is `live`, to its
 *    country page, in the hub's `collator(locale)` order. No count, and nothing for a country that
 *    is not live: with none, the block is absent (AC-5). Countries are data.
 *  - `businessFormOptions`: the form's choices, every label in the page's language: the seeded
 *    destinations plus "Somewhere else", and every company country through `Intl.DisplayNames`,
 *    sorted by the locale's collator.
 *  - `businessNoticeVersion`: the version of the notice at collection a row stores, a hash of the
 *    locale's `business.notice` words, so a reworded notice is a new version.
 *
 * Nothing here reads a cookie, a header or the database: every visitor gets the same answer.
 */
import { createHash } from "node:crypto";

import { getCountries } from "libphonenumber-js/max";

import { activeCountries } from "@/config/countries";
import { isLocaleCode } from "@/config/locales";
import { corridorState, hubView } from "@/modules/geo";
import { formatRegionName, loadMessages, sortBy } from "@/modules/i18n";

export interface DestinationLink {
  readonly iso2: string;
  readonly nameKey: string;
  readonly href: string;
}

/** The live destinations' country pages, in reading order (AC-5). */
export function liveDestinationLinks(
  locale: string,
  nameOf: (nameKey: string) => string,
  stateOf: (iso2: string, locale: string) => string = corridorState,
): readonly DestinationLink[] {
  return hubView(locale, nameOf).destinations.flatMap((destination) =>
    destination.href !== undefined &&
    stateOf(destination.iso2, locale) === "live"
      ? [
          {
            iso2: destination.iso2,
            nameKey: destination.nameKey,
            href: destination.href,
          },
        ]
      : [],
  );
}

/**
 * Every country a company may be in: the regions the numbering-plan library knows, the list
 * checkout's "country you live in" offers (spec 010 §2 step 2). Two-letter codes, sorted. Read here
 * rather than through the checkout barrel, which would put checkout's own copy in the business
 * page's import graph (spec 003 §14 A17 check 11).
 */
export function companyCountryCodes(): readonly string[] {
  return [...getCountries()].filter((code) => /^[A-Z]{2}$/u.test(code)).sort();
}

export interface BusinessOption {
  readonly value: string;
  readonly label: string;
}

export interface BusinessFormOptions {
  /** The seeded destinations, by name; "Somewhere else" is the form's own last choice. */
  readonly destinations: readonly BusinessOption[];
  /** Every country a company may be in (any may be chosen: no geo-blocking). */
  readonly companyCountries: readonly BusinessOption[];
}

/** The form's country choices in the page's language and order. */
export function businessFormOptions(
  locale: string,
  nameOf: (nameKey: string) => string,
): BusinessFormOptions {
  const code = isLocaleCode(locale) ? locale : "en";
  const destinations = sortBy(
    activeCountries().map((country) => ({
      value: country.iso2,
      label: nameOf(country.nameKey),
    })),
    code,
    (option) => option.label,
  );
  const companyCountries = sortBy(
    companyCountryCodes().map((iso2) => ({
      value: iso2,
      label: formatRegionName(iso2, code),
    })),
    code,
    (option) => option.label,
  );
  return { destinations, companyCountries };
}

/** The prefix every version carries, so the column reads as what it is. */
const NOTICE_VERSION_PREFIX = "business-notice-";

/** The notice's version in `locale`: a hash of its words (AC-8). */
export function businessNoticeVersion(locale: string): string {
  const messages = loadMessages(locale, ["business"]) as {
    readonly business?: { readonly notice?: unknown };
  };
  const notice = messages.business?.notice;
  if (notice === undefined) throw new Error(`no business.notice in ${locale}`);
  const digest = createHash("sha256")
    .update(JSON.stringify(notice))
    .digest("hex");
  return `${NOTICE_VERSION_PREFIX}${digest.slice(0, 16)}`;
}
