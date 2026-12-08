/**
 * The bouquet line and its date surcharge as two order lines (spec 024 AC-8: "exactly one
 * `surcharge` line"; spec 010 AC-16: "date surcharge where present"; TASK-540).
 *
 * The summary keeps the signed bouquet amount whole, the fee inside it, so a discount code, a
 * friend's offer and store credit are spread over the same lines they always were and every
 * order's total is unchanged to the minor unit. Only here, when the order lines are written, is
 * that one amount cut in two: the fee (the chip's own delta) and the rest, with the bouquet
 * line's reduction share spread over the two by spec 047's largest remainder (ties to the
 * bouquet). Integers only; the two lines sum to the signed amount, the two shares to the share.
 */
import { type IntegerMoney, IntegerMoneySchema } from "@/modules/catalog";
import { allocateDiscount } from "@/modules/discounts";

import type { DateSurchargePart, DraftLine } from "./pricing";

/** One order line's money: its price and its share of the reductions, in minor units. */
export interface LineMoney {
  readonly retailMinor: number;
  readonly shareMinor: number;
}

export interface BouquetLines {
  readonly product: LineMoney;
  /** `null` when the date adds nothing: no surcharge line is written. */
  readonly surcharge: LineMoney | null;
}

/**
 * Cuts a bouquet line of `grossMinor` (fee inside) into the bouquet and its `surchargeMinor`
 * fee, and its reduction `shareMinor` over the two. Throws on a fee that would leave the bouquet
 * without a price, or a share larger than the line.
 */
export function splitDateSurcharge(input: {
  readonly grossMinor: number;
  readonly surchargeMinor: number;
  readonly shareMinor: number;
  readonly currency: string;
}): BouquetLines {
  const { grossMinor, surchargeMinor, shareMinor, currency } = input;
  if (surchargeMinor === 0) {
    return {
      product: { retailMinor: grossMinor, shareMinor },
      surcharge: null,
    };
  }
  if (
    !Number.isSafeInteger(surchargeMinor) ||
    surchargeMinor < 0 ||
    surchargeMinor >= grossMinor
  ) {
    throw new RangeError("a date surcharge is a part of its bouquet line");
  }
  const [product, surcharge] = allocateDiscount(
    [
      { grossMinor: grossMinor - surchargeMinor, currency },
      { grossMinor: surchargeMinor, currency },
    ],
    { amountMinor: shareMinor, currency },
  );
  if (product === undefined || surcharge === undefined) {
    throw new RangeError("a bouquet line splits into two lines");
  }
  return {
    product: {
      retailMinor: product.grossMinor,
      shareMinor: product.shareMinor,
    },
    surcharge: {
      retailMinor: surcharge.grossMinor,
      shareMinor: surcharge.shareMinor,
    },
  };
}

/**
 * A bouquet summary line as the pages draw it: the bouquet at the signed amount less the fee,
 * then the fee, so the two rows sum to the signed amount; one row when the date adds nothing.
 */
export function bouquetRows(entry: Extract<DraftLine, { kind: "product" }>): {
  readonly bouquet: IntegerMoney;
  readonly fee: DateSurchargePart | null;
} {
  const fee = entry.dateSurcharge;
  return {
    bouquet:
      fee === null
        ? entry.amount
        : IntegerMoneySchema.parse({
            amountMinor: entry.amount.amountMinor - fee.amount.amountMinor,
            currency: entry.amount.currency,
          }),
    fee,
  };
}
