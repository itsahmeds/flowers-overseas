/**
 * `dbRankSignalProvider`: the margin band per (product, destination) from `product_rank_signal`
 * (spec 045 §2.5, §5.2 "`rankBandsFor` … database provider: reads `product_rank_signal`, honours
 * `ranking.margin_preference`"; migration `0066_product_rank_signal`; TASK-405).
 *
 * One read per request through the request's scope, as every provider read here: the public
 * context at runtime (its `product_rank_signal_public` policy) and `app_build` during a build. The
 * table holds the band only, never the money it came from. With the flag off (or its row absent,
 * which the reader refuses and this provider answers as off) no band is handed over, so every
 * product reads band 0 and every order equals the all-zero order.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import type { DbTransaction } from "@/lib/db";

import type { RankBandRecord, RankSignalProvider } from "../providers";

import { type CatalogDbOptions, scopedRead } from "./read";

/** The one query: every stored band, by SKU and destination. */
export const RANK_SIGNAL_QUERY = sql`
  SELECT p.sku, c.iso2, r.margin_band
  FROM public.product_rank_signal r
  JOIN public.product p ON p.id = r.product_id
  JOIN public.country c ON c.id = r.country_id
  ORDER BY c.iso2, p.sku`;

/** One row of the query, validated at the boundary. */
export const RankSignalRowSchema = z
  .object({
    sku: z.string().min(1),
    iso2: z.string().regex(/^[A-Z]{2}$/u),
    margin_band: z.coerce.number().int().min(0).max(4),
  })
  .strict();

async function rankSignalRows(
  db: DbTransaction,
): Promise<readonly RankBandRecord[]> {
  const rows = await db.execute(RANK_SIGNAL_QUERY);
  return [...rows].map((row) => {
    const parsed = RankSignalRowSchema.parse(row);
    return {
      sku: parsed.sku,
      countryIso2: parsed.iso2,
      band: parsed.margin_band as RankBandRecord["band"],
    };
  });
}

/** Whether `ranking.margin_preference` is on; an unseeded or unreadable flag reads as off. */
async function marginPreferenceOn(): Promise<boolean> {
  const { isEnabled } = await import("@/lib/flags");
  try {
    return await isEnabled("ranking.margin_preference");
  } catch (error) {
    if (error instanceof Error && error.name === "FlagNotSeededError") {
      return false;
    }
    throw error;
  }
}

/** The provider over one set of options (a test passes its own runner, scope and flag). */
export function createDbRankSignalProvider(
  options: CatalogDbOptions,
  preferenceOn: () => Promise<boolean> = marginPreferenceOn,
): RankSignalProvider {
  return {
    preferenceOn,
    async rankBands() {
      if (!(await preferenceOn())) return [];
      return scopedRead(options, "product_rank_signal", rankSignalRows);
    },
  };
}
