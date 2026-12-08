/**
 * "Our order": a country listing's default order (spec 045 §2.5 "Listings too" and §14
 * A-orchestrator-2026-12-09f; spec 008 AC-9, AC-91, T-92; TASK-390, TASK-406).
 *
 * Compared left to right: (1) the margin band, high first (`rankBandsFor()`: the stored band
 * while `ranking.margin_preference` is on, 0 otherwise); (2) an approved photograph, yes first;
 * (3) spec 005's curation order (the position in the collation `curatedProducts()` returns);
 * (4) SKU. With every band 0 this is the photograph-first order the listings had before the
 * band step existed. Nothing about the visitor, their device or their country of access is an
 * input, so the order is the same for everyone and "How we sort" can describe it truthfully:
 * `shop.toolbar.disclosureWithMargin` while the flag is on, `shop.toolbar.disclosure` while off.
 *
 * Pure: no clock, no I/O. The input is not mutated; a new array comes back.
 */
export interface OurOrderInput {
  readonly sku: string;
  readonly hasPhoto: boolean;
  readonly marginBand: number;
  readonly curationIndex: number;
}

const yesFirst = (left: boolean, right: boolean): number =>
  left === right ? 0 : left ? -1 : 1;

/** The comparator, exported so a test can read one step at a time. */
export function compareOurOrder(
  left: OurOrderInput,
  right: OurOrderInput,
): number {
  return (
    right.marginBand - left.marginBand ||
    yesFirst(left.hasPhoto, right.hasPhoto) ||
    left.curationIndex - right.curationIndex ||
    (left.sku < right.sku ? -1 : left.sku > right.sku ? 1 : 0)
  );
}

export function ourOrder<T extends OurOrderInput>(inputs: readonly T[]): T[] {
  return [...inputs].sort(compareOurOrder);
}
