/**
 * The margin band per product for a destination, and whether the preference that reads it is on
 * (spec 045 §2.5, §2.6, §5.2 "`rankBandsFor`"; A-orchestrator-2026-12-09f; TASK-405, TASK-406).
 *
 * Both search and a country listing's "Our order" read these two functions, so the order and the
 * sentence that describes it ("How we sort") answer from one flag:
 *
 *  - `marginPreferenceOn()` is `ranking.margin_preference` on the database catalogue; on the
 *    repository's catalogue, which has no flag table, the flag's seeded default (on, migration
 *    `0066_product_rank_signal`), where every band is 0 anyway;
 *  - `rankBandsFor()` is the band stored in `product_rank_signal` by the `search.rank_signals` job,
 *    0 for a product with no row, 0 for every product while the flag is off, and 0 for every
 *    product on the repository's catalogue, because no real florist prices a real bouquet there.
 *
 * Neither takes a buyer, an IP or a geo parameter (spec 005 AC-18), and neither returns money: a
 * band is an integer 0 to 4 and never leaves the server (spec 045 AC-19).
 */
import type { CountryIso2 } from "@/config/countries";

import { type RankSignalProvider, rankSignalProvider } from "./providers";
import { listProducts } from "./read";

/** A margin band (spec 045 §2.5): how many configured thresholds the margin share reaches. */
export type MarginBand = 0 | 1 | 2 | 3 | 4;

/** `ranking.margin_preference`'s seeded default (`0066_product_rank_signal`): on. */
const MARGIN_PREFERENCE_SEEDED = true;

/** Whether the margin preference is on. `provider` is the test seam; production passes nothing. */
export async function marginPreferenceOn(
  provider: RankSignalProvider | undefined = rankSignalProvider(),
): Promise<boolean> {
  return provider === undefined
    ? MARGIN_PREFERENCE_SEEDED
    : provider.preferenceOn();
}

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
