/**
 * The not-available page's view (spec 004 §14 A-founder-2026-10-24a item 3, AC-83;
 * `docs/design/wireframes/product-unavailable-*.dc.html`; TASK-392).
 *
 * A product the chosen country does not sell is never a dead end and never a 404: the chooser
 * renders, with 200 and `noindex`, `product.unavailable.line`, the closest core products that
 * country sells (`closestMatches()`) as cards at its exact prices, and, where the visitor came
 * from a country that sells it, `product.unavailable.back` to that country's page.
 */
import type { CountryIso2 } from "@/config/countries";
import { countryConfig } from "@/config/countries";
import type { LocaleCode } from "@/config/locales";
import { corridorSlug } from "@/modules/geo";
import { productPath } from "@/modules/i18n";
import type { ProductCardView } from "@/modules/ui";

import { closestMatches } from "./closest-matches";
import { copyRow } from "./copy";
import { countryDisplayName } from "./country-order";
import { productCardView } from "./listing";
import { productPageExists } from "./product";
import { listProducts } from "./read";
import type { ShopData } from "./shop";
import { slugFor } from "./slugs";

/** Everything the not-available state renders, resolved but for message keys. */
export interface ChooserUnavailableView {
  /** The product's name in the locale. */
  readonly product: string;
  /** The chosen country's name. */
  readonly country: string;
  /** The closest core products the chosen country sells, as its cards (AC-83). */
  readonly matches: readonly ProductCardView[];
  /** The product in the country the visitor came from, where that country sells it. */
  readonly back:
    { readonly href: string; readonly country: string } | undefined;
}

/** The product page in `from`, where it exists in this locale. */
async function backHref(
  locale: LocaleCode,
  sku: string,
  from: CountryIso2,
): Promise<string | undefined> {
  const slug = slugFor("product", sku, locale);
  if (slug === undefined) return undefined;
  const exists = await productPageExists({ sku, countryIso: from, locale });
  return exists
    ? productPath(locale, corridorSlug(from, locale), slug)
    : undefined;
}

export async function unavailableView(
  locale: LocaleCode,
  state: { readonly sku: string; readonly iso2: CountryIso2 },
  options: {
    readonly from?: CountryIso2 | undefined;
    readonly now?: Date;
    readonly data?: ShopData;
  } = {},
): Promise<ChooserUnavailableView> {
  const { sku, iso2 } = state;
  const now = options.now ?? new Date();
  const from = options.from === iso2 ? undefined : options.from;
  const products = await listProducts({
    statuses: ["active", "draft", "retired"],
  });
  const bySku = new Map(products.map((product) => [product.sku, product]));
  const skus = await closestMatches(sku, iso2, {
    locale,
    from,
    now,
    ...(options.data === undefined ? {} : { data: options.data }),
  });
  const matches = await Promise.all(
    skus.flatMap((match) => {
      const product = bySku.get(match);
      return product === undefined
        ? []
        : [productCardView(product, locale, iso2, { productLinks: true, now })];
    }),
  );
  const href =
    from === undefined ? undefined : await backHref(locale, sku, from);
  return {
    product:
      copyRow("product", sku, locale)?.name ?? bySku.get(sku)?.name ?? sku,
    country: countryDisplayName(countryConfig(iso2), locale),
    matches,
    back:
      href === undefined || from === undefined
        ? undefined
        : { href, country: countryDisplayName(countryConfig(from), locale) },
  };
}
