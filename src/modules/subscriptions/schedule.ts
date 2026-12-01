/**
 * Moving one scheduled delivery to another date (spec 049 §2 "Admin", §5.2 `schedule.ts`; AC-24;
 * TASK-483).
 *
 * `rescheduleWith(executor, deliveryId, date, actor, now)`, in the caller's transaction: lock the
 * plan, then the delivery and its neighbours; the delivery must be `scheduled` and its plan
 * `active`; the new date must differ from the current one, lie **strictly between** the dates of
 * its neighbours (the deliveries before and after it by `seq` that are not cancelled), be at
 * least the lead (`PLAN_LEAD_DAYS`) from today in the destination's zone, and be a standard date
 * (`isStandardDate`). Then one `UPDATE` of `scheduled_date` (`original_date` keeps the date first
 * scheduled) and one `delivery.rescheduled` event, which S2 follows after the commit
 * (`src/lib/plan-emails.ts`). A refusal writes nothing and names its bounds.
 *
 * Nothing is charged or refunded. Logs carry ids only.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import type { CountryIso2 } from "@/config/countries";
import { PLAN_LEAD_DAYS } from "@/config/plans";
import { logger } from "@/lib/logger";
import { standardDateSources } from "@/modules/catalog";
import { addDays, isStandardDate, zonedDate } from "@/modules/geo";
import type { OrderExecutor } from "@/modules/orders";

import { appendEventWith } from "./service";

export const RESCHEDULE_REFUSALS = [
  "not_found",
  "not_scheduled",
  "plan_not_active",
  "same_date",
  "outside_neighbours",
  "within_lead",
  "not_standard",
] as const;
export type RescheduleRefusal = (typeof RESCHEDULE_REFUSALS)[number];

/** The window a new date must fall in: after `after`, before `before`, from `earliest`. */
export interface RescheduleBounds {
  /** The previous delivery's date, or null for the first delivery. */
  readonly after: string | null;
  /** The next delivery's date, or null for the last delivery. */
  readonly before: string | null;
  /** Today in the destination's zone plus the lead. */
  readonly earliest: string;
}

export type RescheduleResult =
  | {
      readonly ok: true;
      readonly subscriptionId: string;
      readonly from: string;
      readonly to: string;
    }
  | {
      readonly ok: false;
      readonly code: RescheduleRefusal;
      readonly bounds?: RescheduleBounds;
    };

const Target = z.object({
  subscription_id: z.uuid(),
  seq: z.coerce.number().int(),
  scheduled_date: z.string(),
  status: z.string(),
});

const Plan = z.object({
  status: z.string(),
  iso2: z.string(),
  iana_zone: z.string(),
  after: z.string().nullable(),
  before: z.string().nullable(),
});

/** Where `date` falls against `bounds`: the refusal, or null when it fits. */
export function boundsRefusal(
  date: string,
  bounds: RescheduleBounds,
): "outside_neighbours" | "within_lead" | null {
  if (bounds.after !== null && date <= bounds.after) {
    return "outside_neighbours";
  }
  if (bounds.before !== null && date >= bounds.before) {
    return "outside_neighbours";
  }
  if (date < bounds.earliest) return "within_lead";
  return null;
}

/** The plan and the neighbours of the delivery at `seq`, the plan locked first. */
async function lockPlanAround(
  executor: OrderExecutor,
  subscriptionId: string,
  seq: number,
): Promise<z.infer<typeof Plan> | null> {
  const [row] = await executor.execute(sql`
    SELECT s.status, c.iso2, c.iana_zone,
           (SELECT max(d.scheduled_date)::text FROM subscription_delivery d
             WHERE d.subscription_id = s.id AND d.seq < ${seq} AND d.status <> 'cancelled') AS after,
           (SELECT min(d.scheduled_date)::text FROM subscription_delivery d
             WHERE d.subscription_id = s.id AND d.seq > ${seq} AND d.status <> 'cancelled') AS before
    FROM subscription s JOIN country c ON c.id = s.destination_country_id
    WHERE s.id = ${subscriptionId}
    FOR UPDATE OF s`);
  return row === undefined ? null : Plan.parse(row);
}

/** `reschedule(deliveryId, newDate, actor)` inside an open transaction (the file header). */
export async function rescheduleWith(
  executor: OrderExecutor,
  deliveryId: string,
  date: string,
  actor: string,
  now: Date,
): Promise<RescheduleResult> {
  const [owner] = await executor.execute(sql`
    SELECT subscription_id, seq FROM subscription_delivery WHERE id = ${deliveryId}`);
  if (owner === undefined) return { ok: false, code: "not_found" };
  const subscriptionId = z.uuid().parse(owner["subscription_id"]);
  const plan = await lockPlanAround(
    executor,
    subscriptionId,
    z.coerce.number().int().parse(owner["seq"]),
  );
  const [raw] = await executor.execute(sql`
    SELECT subscription_id, seq, scheduled_date::text AS scheduled_date, status
    FROM subscription_delivery WHERE id = ${deliveryId}
    FOR UPDATE`);
  if (plan === null || raw === undefined) {
    return { ok: false, code: "not_found" };
  }
  const delivery = Target.parse(raw);
  if (plan.status !== "active") return { ok: false, code: "plan_not_active" };
  if (delivery.status !== "scheduled") {
    return { ok: false, code: "not_scheduled" };
  }
  if (date === delivery.scheduled_date) return { ok: false, code: "same_date" };
  const bounds: RescheduleBounds = {
    after: plan.after,
    before: plan.before,
    earliest: addDays(zonedDate(now, plan.iana_zone), PLAN_LEAD_DAYS),
  };
  const outside = boundsRefusal(date, bounds);
  if (outside !== null) return { ok: false, code: outside, bounds };
  const country = plan.iso2 as CountryIso2;
  if (
    !isStandardDate(country, date, await standardDateSources(country, date, 1))
  ) {
    return { ok: false, code: "not_standard", bounds };
  }
  await executor.execute(sql`
    UPDATE subscription_delivery SET scheduled_date = ${date}::date WHERE id = ${deliveryId}`);
  await appendEventWith(
    executor,
    subscriptionId,
    "delivery.rescheduled",
    actor,
    {
      delivery_id: deliveryId,
      from_date: delivery.scheduled_date,
      to_date: date,
    },
  );
  logger.info(
    { subscription_id: subscriptionId, delivery_id: deliveryId },
    "delivery_rescheduled",
  );
  return {
    ok: true,
    subscriptionId,
    from: delivery.scheduled_date,
    to: date,
  };
}
