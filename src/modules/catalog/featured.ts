/**
 * `featuredDestinations(locale)`: the one "featured" predicate of spec 051 §2.5 and §5.2 (AC-20,
 * AC-21; TASK-661). A destination is featured in a locale when its shop root exists there
 * (`shopRootExists()`, spec 008 §2 row 6), and the list is in the one country order
 * (`orderCountries()`: `sortWeight`, then the name in the reader's collation, then the code).
 *
 * The home's destinations chips and the header's Destinations panel read this and nothing else, so
 * the two surfaces stay at the size of the shop set while the registry grows: a guide-only
 * destination (a `demo` country with no pricing record, spec 051 §2.1) has no shop root, so it is
 * never featured, and a country joins the day its catalogue exists, with no code change. Unlike
 * `shopCountries()`, the list is not narrowed to the countries taking orders: a demo shop is
 * featured as much as an open one.
 *
 * Every input arrives through `ShopData`, whose committed value reads the registry this
 * deployment serves and the catalogue; a test hands in its own existence rule (a 28-featured or an
 * empty fixture) with no module mocking. Nothing here reads a header, a cookie or an IP, and no
 * country is named.
 */
import { type CountryIso2, isCountryIso2 } from "@/config/countries";
import { type LocaleCode } from "@/config/locales";

import {
  type OrderableCountry,
  countryDisplayName,
  orderCountries,
} from "./country-order";
import { type ShopData, committedShopData } from "./shop";

/** The destinations whose shop root exists in `locale`, in the one country order. */
export async function featuredDestinations(
  locale: LocaleCode,
  data: ShopData = committedShopData,
): Promise<readonly CountryIso2[]> {
  const withRoot: (OrderableCountry & { readonly iso2: CountryIso2 })[] = [];
  for (const country of data.countries()) {
    const iso2 = country.iso2;
    if (isCountryIso2(iso2) && (await data.shopRootExists(iso2, locale))) {
      withRoot.push({ ...country, iso2 });
    }
  }
  const nameOf = data.countryName;
  return orderCountries(
    withRoot,
    locale,
    nameOf === undefined
      ? (country) => countryDisplayName(country, locale)
      : (country) => nameOf(country, locale),
  ).map((country) => country.iso2);
}
