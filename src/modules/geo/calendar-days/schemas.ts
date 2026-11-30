/**
 * The country calendar's shapes (spec 024 §5.2 "Schemas"; TASK-496): a peak or closed day of one
 * destination, the seed row it is authored as, and the admin input that writes one.
 *
 * The refinements mirror migration `0053_calendar_capacity`'s CHECKs, so admin is told before
 * Postgres is: a `closed` day carries no surcharge, order-by or cap; an order-by is days before
 * and a local time together. Money is integer minor units and the currency is never typed: it is
 * the country's (the migration's guard refuses any other).
 */
import { z } from "zod";

import { occasionKeys } from "../../../config/catalogue/schemas.ts";

/** `country_calendar_day.kind`. */
export const calendarDayKinds = ["peak", "closed"] as const;
export const CalendarDayKindSchema = z.enum(calendarDayKinds);
export type CalendarDayKind = z.infer<typeof CalendarDayKindSchema>;

const IsoDateSchema = z.iso.date();
const Iso2Schema = z.string().regex(/^[A-Z]{2}$/u);
const LocalTimeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u);

/** An earlier order-by: the date is open until `localTime` on the day `daysBefore` days ahead of it. */
export const OrderBySchema = z
  .object({
    daysBefore: z.number().int().min(0).max(14),
    localTime: LocalTimeSchema,
  })
  .strict();
export type OrderBy = z.infer<typeof OrderBySchema>;

const ORDER_CAP_MAX = 100_000;

/** The facts of one day, shared by the row, the seed and the admin input. */
const dayShape = {
  date: IsoDateSchema,
  kind: CalendarDayKindSchema,
  occasionKey: z.enum(occasionKeys).nullable(),
  surchargeMinor: z.number().int().nonnegative().safe().nullable(),
  orderBy: OrderBySchema.nullable(),
  orderCap: z.number().int().min(0).max(ORDER_CAP_MAX).nullable(),
};

/** A `closed` day carries no surcharge, order-by or cap (`country_calendar_day_closed_check`). */
function closedCarriesNothing(
  day: {
    readonly kind: CalendarDayKind;
    readonly surchargeMinor: number | null;
    readonly orderBy: OrderBy | null;
    readonly orderCap: number | null;
  },
  ctx: z.RefinementCtx,
): void {
  if (
    day.kind === "closed" &&
    (day.surchargeMinor !== null ||
      day.orderBy !== null ||
      day.orderCap !== null)
  ) {
    ctx.addIssue({
      code: "custom",
      message:
        "a closed day carries no surcharge, order-by or order cap (spec 024 §5.1)",
    });
  }
}

/** One active `country_calendar_day` row, as the providers read it. */
export const CountryCalendarDaySchema = z
  .object({
    id: z.string().min(1),
    countryIso2: Iso2Schema,
    ...dayShape,
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/u)
      .nullable(),
  })
  .strict()
  .superRefine((day, ctx) => {
    closedCarriesNothing(day, ctx);
    if ((day.surchargeMinor === null) !== (day.currency === null)) {
      ctx.addIssue({
        code: "custom",
        message: "a surcharge and its currency come together (spec 024 §5.1)",
      });
    }
  });
export type CountryCalendarDay = z.infer<typeof CountryCalendarDaySchema>;

/** One row of `seed/data/calendar-days.json`: the currency is the country's, never authored. */
export const CountryCalendarDaySeedSchema = z
  .object({ countryIso2: Iso2Schema, ...dayShape })
  .strict()
  .superRefine(closedCarriesNothing);
export type CountryCalendarDaySeed = z.infer<
  typeof CountryCalendarDaySeedSchema
>;

/** Admin's input to `upsertCalendarDay` (spec 024 §5.2 `CalendarDayInputSchema`). */
export const CalendarDayInputSchema = z
  .object({
    countryIso: Iso2Schema,
    date: IsoDateSchema,
    kind: CalendarDayKindSchema,
    occasionKey: z.enum(occasionKeys).optional(),
    surcharge: z
      .object({ amountMinor: z.number().int().nonnegative().safe() })
      .strict()
      .optional(),
    orderBy: OrderBySchema.optional(),
    orderCap: z.number().int().min(0).max(ORDER_CAP_MAX).optional(),
    note: z.string().max(500).optional(),
  })
  .strict()
  .superRefine((input, ctx) => {
    closedCarriesNothing(
      {
        kind: input.kind,
        surchargeMinor: input.surcharge?.amountMinor ?? null,
        orderBy: input.orderBy ?? null,
        orderCap: input.orderCap ?? null,
      },
      ctx,
    );
  });
export type CalendarDayInput = z.infer<typeof CalendarDayInputSchema>;

/** One suggestion of `suggestPeakDays` (spec 024 §5.2 `PeakSuggestionSchema`). */
export const peakSuggestionStatuses = [
  "new",
  "exists",
  "closedHoliday",
] as const;
export const PeakSuggestionSchema = z
  .object({
    occasionKey: z.enum(occasionKeys),
    date: IsoDateSchema,
    status: z.enum(peakSuggestionStatuses),
  })
  .strict();
export type PeakSuggestion = z.infer<typeof PeakSuggestionSchema>;
