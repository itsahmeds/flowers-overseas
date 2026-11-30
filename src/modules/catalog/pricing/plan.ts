/**
 * A monthly-flowers plan's price (spec 049 §2 "Price shown = price charged", §5.2; requested
 * amendment to spec 005, §12; AC-2's server half, AC-28; TASK-481).
 *
 * Per-delivery price = the plan product's tier price for the destination on a **standard date**
 * (no surcharge), projected into the locale's currency by `priceProjection()`, VAT and delivery
 * included, less the plan length's discount in basis points, rounded half up to the minor unit.
 * Total = per-delivery price x deliveries, exactly, so every delivery's share is the same whole
 * number of minor units. The plan page, its JSON-LD, the checkout quote and the charge all read
 * this; nothing else computes a plan price.
 */
import { PLAN_DISCOUNT_BP, type PlanLength } from "@/config/plans";
import type { CountryIso2 } from "@/config/countries";
import type { LocaleCode } from "@/config/locales";

import { VatLineSchema } from "../schemas";
import type { PriceProjection, VatSplit } from "../types";

import { divideMinorHalfUp } from "./money";
import { priceProjection } from "./project";
import { vatBreakdown } from "./vat";

const BASIS_POINTS = 10_000;

/** What `planPriceProjection` answers. `base` and the FX stamp feed each delivery's order. */
export interface PlanPrice {
  readonly perDeliveryMinor: number;
  readonly totalMinor: number;
  readonly currency: string;
  readonly vatPerDelivery: readonly VatSplit[];
  readonly discountBp: number;
  /** The destination-currency amount per delivery, after the same discount (the order's base). */
  readonly base: {
    readonly currency: string;
    readonly perDeliveryMinor: number;
  };
  /** Present when the display amount was converted (spec 005 §5.4). */
  readonly ratePpm?: number;
  readonly fxAsOf?: string;
}

/** `amountMinor` less `discountBp`, rounded half up. */
function discounted(amountMinor: number, discountBp: number): number {
  return divideMinorHalfUp(
    amountMinor * (BASIS_POINTS - discountBp),
    BASIS_POINTS,
  );
}

/** The plan price for a standard-date projection. Pure. */
export function planPriceFrom(
  projection: PriceProjection,
  deliveries: PlanLength,
  discountBp: number = PLAN_DISCOUNT_BP[deliveries],
): PlanPrice {
  if (projection.surcharges.length > 0) {
    throw new Error(
      "a plan is priced on a standard date: a surcharged projection is never a plan price (spec 049 §2)",
    );
  }
  const perDeliveryMinor = discounted(
    projection.displayPrice.amountMinor,
    discountBp,
  );
  return {
    perDeliveryMinor,
    totalMinor: perDeliveryMinor * deliveries,
    currency: projection.displayPrice.currency,
    vatPerDelivery: vatBreakdown([
      VatLineSchema.parse({
        rateBp: projection.vatRateBp,
        grossMinor: perDeliveryMinor,
        currency: projection.displayPrice.currency,
      }),
    ]),
    discountBp,
    base: {
      currency: projection.destinationCurrencyPrice.currency,
      perDeliveryMinor: discounted(
        projection.destinationCurrencyPrice.amountMinor,
        discountBp,
      ),
    },
    ...(projection.ratePpm === undefined
      ? {}
      : { ratePpm: projection.ratePpm }),
    ...(projection.fxAsOf === undefined ? {} : { fxAsOf: projection.fxAsOf }),
  };
}

/** `planPriceProjection(sku, countryIso, tierKey, locale, deliveries)` (spec 049 §5.2). */
export async function planPriceProjection(
  sku: string,
  countryIso: CountryIso2,
  tierKey: string,
  locale: LocaleCode,
  deliveries: PlanLength,
): Promise<PlanPrice> {
  const projection = await priceProjection(locale, {
    productId: sku,
    tierKey,
    countryIso,
  });
  return planPriceFrom(projection, deliveries);
}
