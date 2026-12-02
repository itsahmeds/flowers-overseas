/**
 * The margin band (spec 045 §2.5, §5.2 "pure `marginBand(shareBp, thresholds)`"; AC-17; TASK-405).
 *
 * The margin share `S = floor((N − P) × 10 000 / N)` in basis points, from the net `N` (the all-in
 * price less VAT) and the florist price `P` (the highest saleable payout, in the price's
 * currency); the band `B` is how many configured thresholds sit at or below `S`, so 0 to 4. A
 * product with `N ≤ 0`, or whose payout exceeds its net (`M < 0`), has band 0 (`marginBand` of a
 * negative share is 0, as no threshold is below 0).
 *
 * Pure integer arithmetic: no clock, no I/O, no float. `pnpm check:no-db` covers this file.
 */
import type { MarginBand } from "./search-reads";

const BASIS_POINTS = 10_000;

/** `S` in basis points, rounded down; `null` when the net is not positive (no share exists). */
export function marginShareBp(
  netMinor: number,
  payoutMinor: number,
): number | null {
  if (!Number.isSafeInteger(netMinor) || !Number.isSafeInteger(payoutMinor)) {
    throw new RangeError("marginShareBp takes integer minor units");
  }
  if (netMinor <= 0) return null;
  return Math.floor(((netMinor - payoutMinor) * BASIS_POINTS) / netMinor);
}

/** How many of `thresholds` (ascending basis points) are at or below `shareBp`: 0 to 4. */
export function marginBand(
  shareBp: number | null,
  thresholds: readonly number[],
): MarginBand {
  if (shareBp === null || shareBp < 0) return 0;
  const reached = thresholds.filter((threshold) => threshold <= shareBp);
  return Math.min(reached.length, 4) as MarginBand;
}
