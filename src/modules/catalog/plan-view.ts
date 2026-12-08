/**
 * The plan page's view model (spec 049 §2 "Price shown = price charged", "Dates and cutoffs",
 * §5.3; AC-1, AC-2, AC-4; TASK-482): sizes, lengths, the first-date grid, every schedule and every
 * price, for `/{locale}/{countrySlug}/{plan}`.
 *
 * Two halves. `planPageModel()` is pure: it decides which first dates are selectable (spec 009's
 * window, a standard date, at least `PLAN_FIRST_DATE_MIN_DAYS` after today in the destination),
 * which lengths are offered (every selectable first date has a schedule of that length), and the
 * one selection the page renders. `planPageView()` reads the catalogue, the calendar and
 * `planPriceProjection()` (the only plan price) and hands them to it. Every price on the page, in
 * its JSON-LD and in the island's data is a `PlanPrice` value, never arithmetic here.
 *
 * Byte-identical for every visitor: no cookie, header or flag is read; the clock is the caller's.
 */
import {
  PLAN_DEFAULT_LENGTH,
  PLAN_FIRST_DATE_MIN_DAYS,
  PLAN_LENGTHS,
  PLAN_PRODUCT_SKU,
  type PlanLength,
} from "@/config/plans";
import type { CountryIso2 } from "@/config/countries";
import { type CurrencyCode, isCurrencyCode } from "@/config/currencies";
import type { LocaleCode } from "@/config/locales";
import { standardDateSources } from "./plan-dates";
import { planPagePath } from "./plan-page";
import { type PlanPrice, planPriceProjection } from "./pricing/plan";
import { type ProductView, productView } from "./product";
import {
  type PlanScheduleResult,
  addDays,
  isStandardDate,
  planSchedule,
  zonedDate,
} from "@/modules/geo";

/** The plan page's own first-date reasons, beside spec 009's `delivery.reason.*` keys. */
export const PLAN_FIRST_DATE_REASONS = {
  surcharge: "plan.firstDate.standardOnly",
  tooSoon: "plan.firstDate.tooSoon",
} as const;

export interface PlanFirstDate {
  readonly date: string;
  readonly selectable: boolean;
  /** Why an unselectable date is closed, as a message key (spec 049 AC-4). */
  readonly reasonKey?: string;
}

/** One date of spec 009's window, as `ProductView.delivery.dates` carries it. */
export interface WindowDate {
  readonly date: string;
  readonly selectable: boolean;
  readonly reasonKey?: string | undefined;
}

export interface PlanTierPrices {
  readonly tierKey: string;
  readonly labelKey: string;
  readonly isDefault: boolean;
  readonly prices: Readonly<Record<PlanLength, PlanPrice>>;
}

export interface PlanPageInputs {
  /** Today in the destination's zone. */
  readonly today: string;
  /** Spec 009's delivery window for the destination. */
  readonly window: readonly WindowDate[];
  readonly isStandard: (date: string) => boolean;
  readonly schedule: (
    firstDate: string,
    deliveries: PlanLength,
  ) => PlanScheduleResult;
  readonly tiers: readonly PlanTierPrices[];
}

export interface PlanPriceCell {
  readonly tierKey: string;
  readonly deliveries: PlanLength;
  readonly perDeliveryMinor: number;
  readonly totalMinor: number;
}

export interface PlanScheduleCell {
  readonly firstDate: string;
  readonly deliveries: PlanLength;
  readonly dates: readonly string[];
}

export interface PlanPageModel {
  readonly currency: CurrencyCode;
  readonly tiers: readonly {
    readonly tierKey: string;
    readonly labelKey: string;
  }[];
  readonly lengths: readonly PlanLength[];
  readonly firstDates: readonly PlanFirstDate[];
  readonly prices: readonly PlanPriceCell[];
  readonly schedules: readonly PlanScheduleCell[];
  /** What the page renders checked; `firstDate` is absent when no date is selectable. */
  readonly selection: {
    readonly tierKey: string;
    readonly deliveries: PlanLength;
    readonly firstDate?: string;
  };
}

/**
 * One first date: spec 009's verdict, then the plan's two rules (AC-4). The plan page's grid and
 * the plan checkout's step 1 calendar and first-date re-check (AC-6) read the same rule.
 */
export function planFirstDate(
  date: WindowDate,
  earliest: string,
  isStandard: (date: string) => boolean,
): PlanFirstDate {
  if (!date.selectable) {
    return date.reasonKey === undefined
      ? { date: date.date, selectable: false }
      : { date: date.date, selectable: false, reasonKey: date.reasonKey };
  }
  if (date.date < earliest) {
    return {
      date: date.date,
      selectable: false,
      reasonKey: PLAN_FIRST_DATE_REASONS.tooSoon,
    };
  }
  if (!isStandard(date.date)) {
    return {
      date: date.date,
      selectable: false,
      reasonKey: PLAN_FIRST_DATE_REASONS.surcharge,
    };
  }
  return { date: date.date, selectable: true };
}

/** The plan page's decisions over data already read. Pure. */
export function planPageModel(inputs: PlanPageInputs): PlanPageModel {
  const defaultTier =
    inputs.tiers.find((tier) => tier.isDefault) ?? inputs.tiers[0];
  if (defaultTier === undefined) {
    throw new Error("the plan product has no tier (spec 005 §13 Q6)");
  }
  const earliest = addDays(inputs.today, PLAN_FIRST_DATE_MIN_DAYS);
  const firstDates = inputs.window.map((date) =>
    planFirstDate(date, earliest, inputs.isStandard),
  );
  const starts = firstDates
    .filter((date) => date.selectable)
    .map((date) => date.date);

  const schedules: PlanScheduleCell[] = [];
  const lengths = PLAN_LENGTHS.filter((deliveries) => {
    const cells: PlanScheduleCell[] = [];
    for (const firstDate of starts) {
      const result = inputs.schedule(firstDate, deliveries);
      if (!result.ok) return false;
      cells.push({ firstDate, deliveries, dates: result.dates });
    }
    schedules.push(...cells);
    return true;
  });

  const prices = inputs.tiers.flatMap((tier) =>
    lengths.map((deliveries) => ({
      tierKey: tier.tierKey,
      deliveries,
      perDeliveryMinor: tier.prices[deliveries].perDeliveryMinor,
      totalMinor: tier.prices[deliveries].totalMinor,
    })),
  );

  const firstDate = starts[0];
  const currency = defaultTier.prices[PLAN_DEFAULT_LENGTH].currency;
  if (!isCurrencyCode(currency)) {
    throw new Error(`\`${currency}\` is not a configured currency`);
  }
  return {
    currency,
    tiers: inputs.tiers.map(({ tierKey, labelKey }) => ({ tierKey, labelKey })),
    lengths,
    firstDates,
    prices,
    schedules,
    selection: {
      tierKey: defaultTier.tierKey,
      deliveries: lengths.includes(PLAN_DEFAULT_LENGTH)
        ? PLAN_DEFAULT_LENGTH
        : (lengths[0] ?? PLAN_DEFAULT_LENGTH),
      ...(firstDate === undefined ? {} : { firstDate }),
    },
  };
}

/** The cell for one tier and length; the model holds exactly one. */
export function priceCell(
  model: Pick<PlanPageModel, "prices">,
  tierKey: string,
  deliveries: PlanLength,
): PlanPriceCell | undefined {
  return model.prices.find(
    (cell) => cell.tierKey === tierKey && cell.deliveries === deliveries,
  );
}

/** The schedule for one first date and length, if the model holds one. */
export function scheduleCell(
  model: Pick<PlanPageModel, "schedules">,
  firstDate: string | undefined,
  deliveries: PlanLength,
): PlanScheduleCell | undefined {
  return model.schedules.find(
    (cell) => cell.firstDate === firstDate && cell.deliveries === deliveries,
  );
}

export interface PlanPageView {
  readonly locale: LocaleCode;
  readonly countryIso: CountryIso2;
  readonly path: string;
  /** The plan product's page facts: gallery, breadcrumb, the destination, the picker state. */
  readonly product: ProductView;
  readonly model: PlanPageModel;
}

/** Everything the plan page renders, read at `now` (spec 049 §5.3). */
export async function planPageView(
  locale: LocaleCode,
  countryIso: CountryIso2,
  now: Date,
): Promise<PlanPageView | undefined> {
  const product = await productView(
    { locale, countryIso, sku: PLAN_PRODUCT_SKU },
    { parameterised: false },
  );
  if (product === undefined) return undefined;
  const today =
    product.delivery.timeZone === undefined
      ? now.toISOString().slice(0, 10)
      : zonedDate(now, product.delivery.timeZone);
  const sources = await standardDateSources(countryIso, today);
  const tiers = await Promise.all(
    product.tiers.map(async (tier) => ({
      tierKey: tier.tierKey,
      labelKey: tier.labelKey,
      isDefault: tier.isDefault,
      prices: Object.fromEntries(
        await Promise.all(
          PLAN_LENGTHS.map(
            async (deliveries) =>
              [
                deliveries,
                await planPriceProjection(
                  PLAN_PRODUCT_SKU,
                  countryIso,
                  tier.tierKey,
                  locale,
                  deliveries,
                ),
              ] as const,
          ),
        ),
      ) as Record<PlanLength, PlanPrice>,
    })),
  );
  return {
    locale,
    countryIso,
    path: planPagePath(locale, countryIso),
    product,
    model: planPageModel({
      today,
      window: product.delivery.dates,
      isStandard: (date) => isStandardDate(countryIso, date, sources),
      schedule: (firstDate, deliveries) =>
        planSchedule({ countryIso, firstDate, deliveries, ...sources }),
      tiers,
    }),
  };
}
