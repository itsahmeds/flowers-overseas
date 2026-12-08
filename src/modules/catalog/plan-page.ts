/**
 * The monthly-flowers plan page's existence set and paths (spec 049 §2, §6 "URL pattern and
 * localised slugs"; AC-1, AC-3; TASK-482): `/{locale}/{countrySlug}/{plan}`.
 *
 * The plan page is the plan product's product page (§15 A-orchestrator-2026-10-25 item 2), so it
 * exists exactly where `productPageExists()` says the plan product's page exists: the destination
 * is published, the product has an active price there and a slug in this locale. No country is
 * named here; a destination gains the page from price data alone. Whether the page answers 200 or
 * 404 at request time is the `subscriptions.open` flag's (the route reads it), never this set's.
 *
 * Nothing here reads a cookie, a header, the clock or the database beyond the catalogue reads.
 */
import { PLAN_PRODUCT_SKU } from "@/config/plans";
import {
  COUNTRY_CODES,
  type CountryIso2,
  isCountryIso2,
} from "@/config/countries";
import { corridorSlug } from "@/modules/geo";
import { localePath } from "@/modules/i18n";

import { listingLocales } from "./listing";
import { productPageExists } from "./product";

/** Does the plan page exist for `countryIso` in `locale`? */
export function planPageExists(
  locale: string,
  countryIso: string,
): Promise<boolean> {
  if (!isCountryIso2(countryIso)) return Promise.resolve(false);
  return productPageExists({ locale, countryIso, sku: PLAN_PRODUCT_SKU });
}

/** `/{locale}/{countrySlug}/{plan}`, built by the one URL builder. */
export function planPagePath(locale: string, countryIso: CountryIso2): string {
  return localePath(locale, {
    pageType: "plan",
    country: corridorSlug(countryIso, locale),
  });
}

/** The plan page's path in every listing locale that has it (language links, hreflang). */
export async function planAlternatePaths(
  countryIso: CountryIso2,
): Promise<Readonly<Record<string, string>>> {
  const paths: Record<string, string> = {};
  for (const locale of listingLocales()) {
    if (await planPageExists(locale, countryIso)) {
      paths[locale] = planPagePath(locale, countryIso);
    }
  }
  return paths;
}

/** Every `(locale, countryIso)` with a plan page: the prebuilt set (`generateStaticParams`). */
export async function planPages(): Promise<
  readonly { readonly locale: string; readonly countryIso: CountryIso2 }[]
> {
  const pages: { locale: string; countryIso: CountryIso2 }[] = [];
  for (const locale of listingLocales()) {
    for (const countryIso of COUNTRY_CODES) {
      if (!isCountryIso2(countryIso)) continue;
      if (await planPageExists(locale, countryIso)) {
        pages.push({ locale, countryIso });
      }
    }
  }
  return pages;
}
