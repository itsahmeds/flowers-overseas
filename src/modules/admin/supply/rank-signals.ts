/**
 * `computeRankSignals` (spec 045 §2.5, §5.2; AC-17; TASK-405): the margin band of every priced
 * product for one destination, from the supply facts the Supply matrix reads.
 *
 * Per product with an open default-size price in the country: the net `N` is the all-in price less
 * VAT at its flower rate (`netFromGross`, the one function `marginView` splits with); the florist
 * price `P` is the **highest** payout among the mappings that sell there by spec 012b §2.5's rule
 * (`saleReason` is `null`: an `active` florist, never `demo` or paused, that can make the size and
 * covers the country), each converted into the price's currency by spec 030b's shared
 * `mappingMarginRow`, never a copy; `S = floor((N − P) × 10 000 / N)` and the band `B` follow
 * (`marginShareBp`, `marginBand`). No saleable florist, or a payout no dated rate converts (the
 * highest cannot be known), gives band 0: the cautious answer.
 *
 * It lives here rather than in `src/modules/catalog` because `mappingMarginRow` and the saleability
 * rule are this module's and `catalog` cannot import `admin` (the barrels would import each other).
 *
 * `inputsHash` is the SHA-256 of everything the band came from: the open price, the saleable
 * payout rows, the rates that converted them and the thresholds, so the job skips a row whose
 * inputs did not change. Integers only; no personal data is read.
 */
import { createHash } from "node:crypto";

import { SEARCH_CONFIG } from "@/config/search";
import {
  type MarginBand,
  marginBand,
  marginShareBp,
  netFromGross,
} from "@/modules/catalog";

import {
  indexFacts,
  type SupplyFacts,
  type SupplyProduct,
  type SupplyRow,
  supplyRow,
} from "./core";
import { type SupplyExecutor, supplyFacts } from "./queries";

/** One product's band for one destination, with the integers it came from (never stored). */
export interface RankSignal {
  readonly productId: string;
  readonly sku: string;
  readonly iso2: string;
  readonly netMinor: number;
  /** The highest saleable payout in the price's currency; `null` with none or one unconverted. */
  readonly payoutMinor: number | null;
  readonly shareBp: number | null;
  readonly band: MarginBand;
  readonly inputsHash: string;
}

type SupplyTier = SupplyProduct["tiers"][number];

/** The size whose price is the product's: `is_default`, else the first by sort. */
export function defaultTier(product: SupplyProduct): SupplyTier | undefined {
  return (
    product.tiers.find((tier) => tier.isDefault === true) ?? product.tiers[0]
  );
}

function hashOf(row: SupplyRow, thresholds: readonly number[]): string {
  const saleable = row.cells
    .filter((cell) => cell.reason === null)
    .map((cell) => ({
      partnerId: cell.partner.id,
      payoutMinor: cell.mapping.payoutMinor,
      currency: cell.mapping.currency,
      rate: cell.figures?.rate ?? null,
    }))
    .sort((a, b) =>
      a.partnerId < b.partnerId ? -1 : a.partnerId > b.partnerId ? 1 : 0,
    );
  const inputs = {
    v: 1,
    thresholds,
    price: row.price && {
      tierKey: row.price.tierKey,
      grossMinor: row.price.grossMinor,
      currency: row.price.currency,
      vatRateBp: row.price.vatRateBp,
    },
    saleable,
  };
  return createHash("sha256").update(JSON.stringify(inputs)).digest("hex");
}

/** The band of one supply row (computed with money); `null` when the size has no open price. */
export function rankSignalOf(
  row: SupplyRow,
  thresholds: readonly number[] = SEARCH_CONFIG.marginBandThresholdsBp,
): RankSignal | null {
  if (row.price === null) return null;
  const { netMinor } = netFromGross(row.price.grossMinor, row.price.vatRateBp);
  const payouts = row.cells
    .filter((cell) => cell.reason === null)
    .map((cell) => cell.figures?.payoutMinor ?? null);
  const known = payouts.filter((payout): payout is number => payout !== null);
  const payoutMinor =
    known.length === 0 || known.length < payouts.length
      ? null
      : Math.max(...known);
  const shareBp =
    payoutMinor === null ? null : marginShareBp(netMinor, payoutMinor);
  return {
    productId: row.product.id,
    sku: row.product.sku,
    iso2: row.iso2,
    netMinor,
    payoutMinor,
    shareBp,
    band: marginBand(shareBp, thresholds),
    inputsHash: hashOf(row, thresholds),
  };
}

/** Every active product's band for `iso2`, from facts already read. */
export function rankSignalsOf(
  facts: SupplyFacts,
  iso2: string,
  thresholds: readonly number[] = SEARCH_CONFIG.marginBandThresholdsBp,
): RankSignal[] {
  const index = indexFacts(facts);
  return facts.products.flatMap((product) => {
    const tier = defaultTier(product);
    if (product.status !== "active" || tier === undefined) return [];
    const signal = rankSignalOf(
      supplyRow(index, product, tier, iso2, { money: true, priceSpreadBp: 0 }),
      thresholds,
    );
    return signal === null ? [] : [signal];
  });
}

/** `computeRankSignals(iso2)`: the supply facts of the country (one read), then every band. */
export async function computeRankSignals(
  db: SupplyExecutor,
  iso2: string,
  today: string,
  thresholds: readonly number[] = SEARCH_CONFIG.marginBandThresholdsBp,
): Promise<RankSignal[]> {
  const facts = await supplyFacts(
    db,
    { kind: "country", iso2, status: ["active"] },
    today,
  );
  return rankSignalsOf(facts, iso2, thresholds);
}
