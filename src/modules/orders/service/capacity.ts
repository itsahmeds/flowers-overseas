/**
 * `assertDateHasCapacity` (spec 024 §5.2 "Commands", AC-20; TASK-497): the one check that stops
 * two buyers paying for the last slot of a date.
 *
 * Inside the placement's transaction, before the order row and before any payment: a
 * transaction-level advisory lock on `capacity:{iso2}:{date}` serialises every placement for that
 * destination and date, then the date's capacity is recomputed with the orders already committed
 * (and any written earlier in this transaction). No slot left, or no florist working the date,
 * refuses with `DATE_FULLY_BOOKED`. The lock is released at commit or rollback, so it holds under
 * Neon's pooled connections (it lives in the one transaction).
 */
import { sql } from "drizzle-orm";

import {
  type CapacityMode,
  type DayCapacity,
  capacityFlagOn,
  dayCapacityIn,
} from "@/modules/geo";

import { OrderEngineError } from "./errors";
import type { OrderExecutor } from "./executor";

/** Whether capacity is modelled for a destination (the `delivery.capacity` flag; tests inject). */
export type CapacityGate = (countryIso: string) => Promise<boolean>;

export const capacityFlagGate: CapacityGate = capacityFlagOn;

/** The destination and date one placement takes a slot of. */
export interface CapacitySlot {
  readonly countryIso: string;
  readonly date: string;
  readonly mode: CapacityMode;
}

/**
 * Locks the (destination, date) for this transaction and returns its capacity **before** this
 * order; throws `DATE_FULLY_BOOKED` when it has no slot left.
 */
export async function assertDateHasCapacity(
  executor: OrderExecutor,
  slot: CapacitySlot,
): Promise<DayCapacity> {
  const key = `capacity:${slot.countryIso}:${slot.date}`;
  await executor.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${key})) AS locked`,
  );
  const [day] = await dayCapacityIn(executor, {
    countryIso: slot.countryIso,
    from: slot.date,
    to: slot.date,
    mode: slot.mode,
  });
  if (day?.state !== "open") {
    throw new OrderEngineError("DATE_FULLY_BOOKED", {
      event: "order.placed",
      deliveryDate: slot.date,
    });
  }
  return day;
}
