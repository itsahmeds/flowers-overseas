/**
 * Which destination a page is in the context of (spec 043 §5.3 A "Country context", AC-1; TASK-288,
 * TASK-383).
 *
 * The header's mega menu reads it: on a page whose URL names a destination with a shop, the menu's
 * shop entries go to that destination's own pages (`megaMenuModel(locale, iso2)`). A pure read of
 * the page's URL segments through `resolveLocalePath()`, the router's own resolver: the shop root,
 * a country category, a country occasion, a product page and the destination's guide. Every other
 * page (home, hubs, the occasions index, the destinations hub, info pages) has none. No request,
 * no clock.
 */
import { countryConfig, isCountryIso2 } from "@/config/countries";
import { isLocaleCode } from "@/config/locales";
import type { HeaderSelectorModel } from "@/modules/ui";

import type { ChooserNext } from "./chooser";
import { CHOOSER_FROM_KEY, chooserPicker } from "./chooser-choice";
import { countryDisplayName } from "./country-order";
import { type LocalePathResolution, resolveLocalePath } from "./routes";
import { resolveSlug } from "./slugs";

/**
 * The destination a page is in the context of, or `undefined` (spec 043 §5.3 A "Country context").
 * `segments` are the path's segments after the locale, as the route's params spell them.
 */
export async function pageDestination(
  locale: string,
  segments: readonly string[],
): Promise<string | undefined> {
  if (segments.length === 0) return undefined;
  const match = await resolveLocalePath(locale, segments);
  switch (match.kind) {
    case "corridor":
    case "countryShopRoot":
    case "countryCategory":
    case "countryOccasion":
    case "product":
    case "plan":
      return match.iso2;
    case "notFound":
    case "destinationsHub":
    case "occasionsIndex":
    case "categoryHub":
    case "occasionHub":
    case "infoPage":
    // Spec 044 (TASK-322): a post is about a country but sells nothing (§2.7), so the header
    // keeps its out-of-context links rather than pointing them into one destination's shop.
    case "blogIndex":
    case "blogPost":
      return undefined;
  }
}

/**
 * The country-less `next` of the page a route draws (spec 004 §14 A-founder-2026-10-24a item 3,
 * "Changing country from the header selector re-prices the page"; AC-88; TASK-384): a product page
 * its product, a country category or category hub its category, a country occasion or occasion hub
 * its occasion, and every other page (a shop root, a guide, the home, an index) the empty `next`,
 * whose country version is the shop root. Static per route: the match is the router's own.
 */
export function routeChooserNext(
  match: LocalePathResolution,
): ChooserNext | undefined {
  switch (match.kind) {
    case "notFound":
      return undefined;
    case "product":
      return { locale: match.locale, kind: "product", sku: match.sku };
    case "countryOccasion":
      return { locale: match.locale, kind: "occasion", key: match.occasionKey };
    case "countryCategory":
    case "categoryHub":
    case "occasionHub": {
      const kind = match.kind === "occasionHub" ? "occasion" : "category";
      const slug =
        match.kind === "countryCategory" ? match.categorySlug : match.slug;
      const key = resolveSlug(match.locale, kind, slug);
      return key === undefined
        ? { locale: match.locale, kind: "home" }
        : { locale: match.locale, kind, key };
    }
    default:
      return { locale: match.locale, kind: "home" };
  }
}

/**
 * The header's "Sending to" selector for one route (spec 004 §14 A-founder-2026-10-24a item 5,
 * AC-88, AC-93; TASK-384): the chooser's form for the route's `next` and, in context, the URL's
 * country, which the product page also carries as `from` (TASK-392's not-available page reads it).
 * `context` is the mega menu's (`megaMenuModel()`: the URL's country with a shop, else `null`).
 * A route the router does not know (the chooser, search, checkout, account) asks with the empty
 * `next`. No request, cookie or header is read.
 */
export async function headerSelectorModel(
  locale: string,
  segments: readonly string[],
  context: string | null,
): Promise<HeaderSelectorModel | undefined> {
  if (!isLocaleCode(locale)) return undefined;
  const next = routeChooserNext(await resolveLocalePath(locale, segments)) ?? {
    locale,
    kind: "home",
  };
  const iso2 = context?.toUpperCase() ?? "";
  const country = isCountryIso2(iso2)
    ? {
        code: iso2.toLowerCase(),
        name: countryDisplayName(countryConfig(iso2), locale),
      }
    : null;
  return {
    ...(await chooserPicker(locale, next)),
    country,
    hidden:
      country !== null && next.kind === "product"
        ? [{ name: CHOOSER_FROM_KEY, value: country.code }]
        : [],
  };
}
