/**
 * The capacity read of a running deployment (spec 024 §5.2, §5.4; TASK-497): the database half of
 * `delivery/facts.ts`, kept here because `src/modules/geo` outside `db/` imports no database
 * (`pnpm check:no-db`).
 *
 * `null` (unmodelled) during `next build`, which prerenders as `app_build` and reads no orders (the
 * page's first revalidate reads capacity, within the live 300 s window); `null` wherever the
 * catalogue is not served from the database; `null` while the destination's `delivery.capacity`
 * flag is off. Otherwise each date's state, and only its state: no count leaves (AC-28).
 */
import { cmsSourceFor } from "@/config/countries";
import { buildDatabaseConfigured } from "@/lib/build-login";
import { withSystemContext } from "@/lib/db";
import { appEnvironment } from "@/lib/env.schema";

import { type CapacityQuery, capacityFlagOn } from "../delivery/facts.ts";
import type { DeliveryCapacityDay } from "../delivery/types.ts";
import { dayCapacity } from "./capacity.ts";

export async function runningCapacity(
  query: CapacityQuery,
): Promise<readonly DeliveryCapacityDay[] | null> {
  if (process.env["NEXT_PHASE"] === "phase-production-build") return null;
  if (
    cmsSourceFor(appEnvironment(process.env), buildDatabaseConfigured()) !==
    "database"
  ) {
    return null;
  }
  if (!(await capacityFlagOn(query.countryIso))) return null;
  const days = await withSystemContext("delivery.capacity", (db) =>
    dayCapacity(db, query),
  );
  return days.map((day) => ({ date: day.date, state: day.state }));
}
