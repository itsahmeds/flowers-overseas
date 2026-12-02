/**
 * The catalogue reads site search composes its source from (spec 045 §5.2 "`SearchSource`",
 * "`src/modules/catalog`"; TASK-401).
 *
 * Three small public functions, so `src/modules/search/source.ts` reads the catalogue through this
 * module's barrel only (plan/01 §5) and never re-reads the dataset or the copy corpus itself:
 *
 *  - `entityCopy()` is what a locale says about a product, category or occasion: the name the page
 *    shows and the authored description, through the same inheritance the listing and product
 *    pages use (`copyRow()`), so a search document and the card it renders cannot disagree;
 *  - `hasCardPhoto()` is spec 043 §2 F's "approved primary photograph" test, the same lookup the
 *    card renders from (`photoFor()`), so search's photo step and the listing's photo-first order
 *    read one answer;
 *  - `rankBandsFor()` is the margin band per product for a destination (spec 045 §2.5): **0 for
 *    every product on the static catalogue**, because no real florist prices a real bouquet there,
 *    which keeps every order equal to today's; on the database catalogue the band stored in
 *    `product_rank_signal` by the `search.rank_signals` job (TASK-405), 0 for a product with no
 *    row, and 0 for every product while `ranking.margin_preference` is off.
 *
 * None of them takes a buyer, an IP or a geo parameter (spec 005 AC-18), and none returns money.
 * `pnpm check:no-db` covers this file.
 */
import type { CountryIso2 } from "@/config/countries";
import type { LocaleCode } from "@/config/locales";
import { getMediaManifest } from "@/modules/ui";

import { copyRow } from "./copy";
import { photoFor } from "./listing";
import { type RankSignalProvider, rankSignalProvider } from "./providers";
import { listProducts } from "./read";
import type { SlugKind } from "./types";

/** A margin band (spec 045 §2.5): how many configured thresholds the margin share reaches. */
export type MarginBand = 0 | 1 | 2 | 3 | 4;

export interface EntityCopy {
  readonly name: string;
  readonly description: string;
}

/** What `locale` says about one product, category or occasion, or `undefined` when nothing. */
export function entityCopy(
  kind: SlugKind,
  key: string,
  locale: LocaleCode,
): EntityCopy | undefined {
  const row = copyRow(kind, key, locale);
  return row === undefined
    ? undefined
    : { name: row.name, description: row.descriptionMd };
}

/** True when the product's card renders an approved photograph in `locale` (spec 043 §2 F). */
export function hasCardPhoto(sku: string, locale: LocaleCode): boolean {
  return photoFor(sku, locale, getMediaManifest()).photo.kind === "asset";
}

/**
 * Whether the margin preference is on (spec 045 §2.5, §2.6): the flag `ranking.margin_preference`
 * on the database catalogue; on the repository's catalogue, which has no flag table, the flag's
 * seeded default (on, migration `0066_product_rank_signal`), where every band is 0 anyway. It
 * selects which ranking disclosure a page renders.
 */
export async function marginPreferenceOn(
  provider: RankSignalProvider | undefined = rankSignalProvider(),
): Promise<boolean> {
  return provider === undefined
    ? MARGIN_PREFERENCE_SEEDED
    : provider.preferenceOn();
}

/** `ranking.margin_preference`'s seeded default (`0066_product_rank_signal`): on. */
const MARGIN_PREFERENCE_SEEDED = true;

/**
 * The margin band of every product the destination's shop lists: the stored band, or 0 where
 * none is stored, the flag is off or the catalogue is the repository's (§2.5 "Inert until real
 * florists price real bouquets"). `provider` is the test seam; production passes nothing.
 */
export async function rankBandsFor(
  iso2: CountryIso2,
  provider: RankSignalProvider | undefined = rankSignalProvider(),
): Promise<ReadonlyMap<string, MarginBand>> {
  const products = await listProducts({ countryIso: iso2 });
  const stored = new Map(
    (provider === undefined ? [] : await provider.rankBands())
      .filter((row) => row.countryIso2 === iso2)
      .map((row) => [row.sku, row.band]),
  );
  return new Map(
    products.map((product) => [product.sku, stored.get(product.sku) ?? 0]),
  );
}
