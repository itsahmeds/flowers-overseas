/**
 * `closestMatches()`: the not-available page's suggestions (spec 004 §14 A-founder-2026-10-24a
 * item 3, AC-83, AC-84, T-90; TASK-392).
 *
 * When the chosen country does not sell a product, the chooser suggests the core products closest
 * to it that the country does sell: never the product itself, at most `CLOSEST_MATCHES_MAX`,
 * ranked by the same colour family **and** the same price band first, then the same colour
 * family, then the same band, then the country's "Our order", then SKU. The original's band is its
 * band in the country it came from; a candidate's band is its band in the chosen country (both by
 * `priceBands()`). A suggestion the buyer picks, never a swap.
 *
 * `rankClosestMatches()` is the pure ranking over plain records; `closestMatches()` reads them from
 * the catalogue's own read models (the core range's saleability, `countryPriceBands()`,
 * `countryOurOrder()`). No header, cookie or IP is read.
 */
import { CLOSEST_MATCHES_MAX, type PriceBandKey } from "@/config/commerce";
import type { CountryIso2 } from "@/config/countries";
import type { LocaleCode } from "@/config/locales";

import { countryOurOrder, countryPriceBands } from "./listing";
import { bandOf } from "./price-bands";
import { listProducts } from "./read";
import { type ShopData, committedShopData, coreSaleableIn } from "./shop";

/** A product as the ranking reads it: its colour family and its band (absent: no band). */
export interface MatchSubject {
  readonly sku: string;
  readonly colour: string;
  readonly band: PriceBandKey | undefined;
}

/** A candidate adds its position in the chosen country's "Our order". */
export interface MatchCandidate extends MatchSubject {
  readonly ourOrder: number;
}

/** 0: colour and band; 1: colour; 2: band; 3: neither. */
function closeness(original: MatchSubject, candidate: MatchSubject): number {
  const colour = candidate.colour === original.colour;
  const band = original.band !== undefined && candidate.band === original.band;
  if (colour && band) return 0;
  if (colour) return 1;
  if (band) return 2;
  return 3;
}

/** The pinned order of AC-84 over plain records: the SKUs of at most `limit` matches. */
export function rankClosestMatches(
  original: MatchSubject,
  candidates: readonly MatchCandidate[],
  limit: number = CLOSEST_MATCHES_MAX,
): readonly string[] {
  return candidates
    .filter((candidate) => candidate.sku !== original.sku)
    .map((candidate) => ({
      candidate,
      rank: closeness(original, candidate),
    }))
    .sort(
      (left, right) =>
        left.rank - right.rank ||
        left.candidate.ourOrder - right.candidate.ourOrder ||
        (left.candidate.sku < right.candidate.sku ? -1 : 1),
    )
    .slice(0, limit)
    .map(({ candidate }) => candidate.sku);
}

/** Each listed product's band in one country, by the price its card prints there. */
async function bandsIn(
  locale: LocaleCode,
  iso2: CountryIso2,
  now: Date,
): Promise<ReadonlyMap<string, PriceBandKey | undefined>> {
  const { bands, prices } = await countryPriceBands(locale, iso2, now);
  return new Map(
    [...prices].map(([sku, price]) => [
      sku,
      bands === undefined || price.currency !== bands.currency
        ? undefined
        : bandOf(bands, price.amountMinor),
    ]),
  );
}

/**
 * The closest core products to `sku` that `iso2` sells, best first (AC-84). `from` is the country
 * the visitor came from, whose band the original is compared in; without one, the original has no
 * band and only the colour family and the order rank.
 */
export async function closestMatches(
  sku: string,
  iso2: CountryIso2,
  options: {
    readonly locale: LocaleCode;
    readonly from?: CountryIso2 | undefined;
    readonly now?: Date;
    readonly data?: ShopData;
  },
): Promise<readonly string[]> {
  const { locale, from } = options;
  const now = options.now ?? new Date();
  const colours = new Map(
    (await listProducts()).map((product) => [
      product.sku,
      product.colourPrimary,
    ]),
  );
  const colour = colours.get(sku);
  if (colour === undefined) return [];
  const [sold, bands, order, originalBands] = await Promise.all([
    coreSaleableIn(locale, iso2, options.data ?? committedShopData),
    bandsIn(locale, iso2, now),
    countryOurOrder(locale, iso2),
    from === undefined ? undefined : bandsIn(locale, from, now),
  ]);
  return rankClosestMatches(
    { sku, colour, band: originalBands?.get(sku) },
    sold.flatMap((entry) => {
      const candidateColour = colours.get(entry.sku);
      return candidateColour === undefined
        ? []
        : [
            {
              sku: entry.sku,
              colour: candidateColour,
              band: bands.get(entry.sku),
              ourOrder: order.get(entry.sku) ?? Number.MAX_SAFE_INTEGER,
            },
          ];
    }),
  );
}
