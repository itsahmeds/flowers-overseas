/**
 * A destination's capacity on one date (spec 024 §2 "Capacity", §5.2 `dayCapacity`, AC-17;
 * TASK-496). Pure: `geo/db/capacity.ts` reads the facts in one query and hands them here.
 *
 * Capacity is the sum of the eligible florists' capacity on the date, capped by the peak row's
 * order cap when it has one. Held is the count of same-mode orders for the date in a status that
 * holds a slot; one order is one delivery, whatever it contains. Remaining is capacity minus
 * held, never below 0. A date no florist works is `noFlorists`, not `full`.
 */
import { z } from "zod";

export const dayCapacityStates = ["open", "full", "noFlorists"] as const;

export const DayCapacitySchema = z
  .object({
    date: z.iso.date(),
    floristCapacity: z.number().int().nonnegative(),
    orderCap: z.number().int().nonnegative().nullable(),
    effective: z.number().int().nonnegative(),
    held: z.number().int().nonnegative(),
    remaining: z.number().int().nonnegative(),
    state: z.enum(dayCapacityStates),
  })
  .strict();
export type DayCapacity = z.infer<typeof DayCapacitySchema>;

/** One date's capacity from its florists' capacities, its order cap and its held count. */
export function dayCapacityFrom(input: {
  readonly date: string;
  readonly floristCapacities: readonly number[];
  readonly orderCap: number | null;
  readonly held: number;
}): DayCapacity {
  const floristCapacity = input.floristCapacities.reduce(
    (sum, capacity) => sum + capacity,
    0,
  );
  const effective =
    input.orderCap === null
      ? floristCapacity
      : Math.min(floristCapacity, input.orderCap);
  const remaining = Math.max(0, effective - input.held);
  return DayCapacitySchema.parse({
    date: input.date,
    floristCapacity,
    orderCap: input.orderCap,
    effective,
    held: input.held,
    remaining,
    state:
      floristCapacity === 0 ? "noFlorists" : remaining === 0 ? "full" : "open",
  });
}

/** A surcharge no selectable date avoids, and the date that carries it (spec 024 §5.2). */
export interface UnavoidableSurcharge {
  readonly date: string;
  readonly amount: { readonly amountMinor: number; readonly currency: string };
}

/**
 * `unavoidableSurcharge(window)` (spec 024 §5.2, §8, AC-10): `null` when a selectable date carries
 * no surcharge or none is selectable (the headline may be the base price); otherwise the smallest
 * surcharge among the selectable dates, with its date, so a "from" figure is the price of a
 * configuration that can actually be bought (UK CMA price transparency guidance).
 */
export function unavoidableSurcharge(
  dates: readonly {
    readonly date: string;
    readonly selectable: boolean;
    readonly surcharge?: UnavoidableSurcharge["amount"] | undefined;
  }[],
): UnavoidableSurcharge | null {
  let smallest: UnavoidableSurcharge | null = null;
  for (const day of dates) {
    if (!day.selectable) continue;
    if (day.surcharge === undefined || day.surcharge.amountMinor === 0) {
      return null;
    }
    if (
      smallest === null ||
      day.surcharge.amountMinor < smallest.amount.amountMinor
    ) {
      smallest = { date: day.date, amount: day.surcharge };
    }
  }
  return smallest;
}
