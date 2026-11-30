/**
 * @purpose Monthly flowers: plan lengths, per-length discount, lead and date rules
 * @spec 049
 *
 * The numbers of a prepaid monthly-flowers plan (spec 049 §2, §5.2 `src/config/plans.ts`, §13 Q3,
 * Q4, Q9, Q10, Q16; TASK-481), as data, so a rule is changed here and nowhere else:
 *
 *  - a plan is **3, 6 or 12** monthly deliveries (§13 Q4);
 *  - a discount in basis points per length, **0 for every length** at launch (§13 Q3); the
 *    migration's `subscription.discount_bp` CHECK caps it at 5 000;
 *  - each delivery becomes an order **7 days** before its date (the lead, §13 Q10);
 *  - the first date is at least **2 days** after today in the destination's zone (§13 Q9);
 *  - consecutive deliveries are at least **14 days** apart, and a date that must move is never moved
 *    closer than that to the next one (§13 Q16).
 *
 * No database or flag is read here (`pnpm check:no-db`).
 */

/** The plan lengths sold (§13 Q4); the migration's CHECKs hold the same three. */
export const PLAN_LENGTHS = [3, 6, 12] as const;
export type PlanLength = (typeof PLAN_LENGTHS)[number];

/** The discount per length, in basis points of the per-delivery price (§13 Q3: 0 at launch). */
export const PLAN_DISCOUNT_BP: Readonly<Record<PlanLength, number>> = {
  3: 0,
  6: 0,
  12: 0,
};

/** A delivery becomes an order this many days before its date (§13 Q10). */
export const PLAN_LEAD_DAYS = 7;

/** The first date is at least this many days after today in the destination (§13 Q9). */
export const PLAN_FIRST_DATE_MIN_DAYS = 2;

/** Consecutive deliveries are at least this many days apart (§2, §13 Q16). */
export const PLAN_MIN_GAP_DAYS = 14;

/** The holiday data must reach this many days past a plan's last target date (§2). */
export const PLAN_COVERAGE_MARGIN_DAYS = 14;

/** True when `value` is a plan length. */
export function isPlanLength(value: number): value is PlanLength {
  return (PLAN_LENGTHS as readonly number[]).includes(value);
}

/**
 * The plan product (spec 049 §2 "What is sold", §13 Q2): one seasonal bouquet, a different mix
 * each month in the chosen size. Sold wherever the catalogue prices it, so a destination gains its
 * plan page from price data alone, never from code. It stands in for the dataset's `planEligible`
 * field until spec 012b's product editor carries `product.plan_eligible`.
 */
export const PLAN_PRODUCT_SKU = "FO-BQ-034";

/** The length the plan page preselects (the artboard's 6 deliveries). */
export const PLAN_DEFAULT_LENGTH: PlanLength = 6;
