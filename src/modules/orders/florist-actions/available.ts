/**
 * Which actions an order page offers (spec 011 §2 "Actions": "Each action is legal only in the
 * states `order_transition` allows; the page offers only those"; AC-29; TASK-215).
 *
 * `floristActionsFor(facts, partnerEvents, now)` is pure: given the assignment's answer, whether
 * it was withdrawn, the photo, the answer-by instant and **the events `order_transition` lets a
 * `partner` write from the order's current status**, it returns the actions to draw. The table
 * is the source of truth: no status is named here but `paid` (the early dispatch below), so an arrow added to or removed from the
 * machine changes the page with no code change. `floristActions(ctx, assignmentId)` reads the
 * facts and the table under the member's partner context.
 *
 * Spec 026a AC-6 (TASK-354): Accept is offered only when `canAcceptFor(mode, partnerStatus)`
 * holds for the order's mode and the shop's status read on this request, so a paused shop's open
 * offer shows Decline alone. Decline is not gated.
 *
 * "I cannot deliver this order" (TASK-629) is offered wherever the table lets a partner write row
 * 21 or row 41, after the step the dock leads with.
 *
 * Early dispatch (spec 013 §12 request on spec 011; spec 002 §14 A10.1; TASK-585, ORD-4): an
 * accepted `test` or `live` order still at `paid` on its delivery date (the destination's
 * calendar day has begun, before or between the 06:00 `payments.production_start` ticks) offers
 * "Out for delivery" too, because `markOutForDelivery` starts production itself for exactly that
 * order. This is the one status named here: no partner row leaves `paid`, the command's hop does.
 */
import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { FLORIST_PARTNER_STATUSES } from "@/config/florists";
import type { FloristPartnerStatus } from "@/config/florists";
import { withDbContext } from "@/lib/db";
import { zonedDate } from "@/modules/geo";

import { type OrderMode, OrderModeSchema } from "../service/events";
import { drizzleExecutor, type OrderExecutor } from "../service/executor";

import { canAcceptFor } from "./can-accept";
import type { FloristCommandContext } from "./commands";

export const FLORIST_ACTIONS = [
  "accept",
  "decline",
  "outForDelivery",
  "delivered",
  "addPhoto",
  "cannotDeliver",
] as const;
export type FloristAction = (typeof FLORIST_ACTIONS)[number];

export interface ActionFacts {
  readonly response: "accept" | "decline" | "timeout" | null;
  readonly withdrawn: boolean;
  readonly hasPhoto: boolean;
  readonly slaExpiresAt: Date;
  /** The order's mode and the shop's status now: Accept needs `canAcceptFor` (spec 026a AC-6). */
  readonly mode: OrderMode;
  readonly partnerStatus: FloristPartnerStatus;
  /** `"order".status`, the delivery date and the destination's zone: the early dispatch. */
  readonly status: string;
  /** `YYYY-MM-DD`. */
  readonly deliveryDate: string;
  /** `city.iana_zone` of the destination, else `country.iana_zone`. */
  readonly zone: string;
}

/**
 * `markOutForDelivery`'s early dispatch applies: a `test` or `live` order still at `paid` once
 * its delivery date has begun in the destination's zone (`startProduction`'s own rule).
 */
function earlyDispatch(facts: ActionFacts, now: Date): boolean {
  return (
    facts.status === "paid" &&
    facts.mode !== "demo" &&
    zonedDate(now, facts.zone) >= facts.deliveryDate
  );
}

/** The actions to offer, in the order the dock draws them. */
export function floristActionsFor(
  facts: ActionFacts,
  partnerEvents: ReadonlySet<string>,
  now: Date,
): FloristAction[] {
  if (facts.withdrawn) return [];
  if (facts.response === null) {
    if (now.getTime() >= facts.slaExpiresAt.getTime()) return [];
    const accepting = canAcceptFor(facts.mode, facts.partnerStatus);
    return (
      [
        ["decline", "assignment.declined"],
        ["accept", "assignment.accepted"],
      ] as const
    )
      .filter(([, event]) => partnerEvents.has(event))
      .filter(([action]) => action !== "accept" || accepting)
      .map(([action]) => action);
  }
  if (facts.response !== "accept") return [];
  const actions: FloristAction[] = [];
  if (
    partnerEvents.has("order.out_for_delivery") ||
    earlyDispatch(facts, now)
  ) {
    actions.push("outForDelivery");
  }
  if (partnerEvents.has("order.delivered") && !facts.hasPhoto) {
    actions.push("delivered");
  }
  if (partnerEvents.has("order.photo_uploaded") && !facts.hasPhoto) {
    actions.push("addPhoto");
  }
  // "I cannot deliver this order" (spec 011 §14 A-orchestrator-2026-12-10h, AC-38): wherever a
  // partner may write row 21 (`order.delivery_failed`) or row 41 (`order.no_partner_available`),
  // which the table allows from `accepted`, `paid`, `in_production` and `out_for_delivery` only.
  if (
    partnerEvents.has("order.delivery_failed") ||
    partnerEvents.has("order.no_partner_available")
  ) {
    actions.push("cannotDeliver");
  }
  return actions;
}

const Instant = z
  .union([z.date(), z.string()])
  .transform((value) => (value instanceof Date ? value : new Date(value)));

const FactsRow = z.object({
  response: z.enum(["accept", "decline", "timeout"]).nullable(),
  withdrawn: z.boolean(),
  has_photo: z.boolean(),
  sla_expires_at: Instant,
  mode: OrderModeSchema,
  partner_status: z.enum(FLORIST_PARTNER_STATUSES),
  status: z.string().min(1),
  delivery_date: z.iso.date(),
  zone: z.string().min(1),
  partner_events: z.array(z.string()).nullable(),
});

/** The actions for one assignment, inside a partner-context transaction; `[]` when hidden. */
export async function selectFloristActions(
  executor: OrderExecutor,
  assignmentId: string,
  now: Date,
): Promise<FloristAction[]> {
  if (!z.uuid().safeParse(assignmentId).success) return [];
  const [row] = await executor.execute(sql`
    SELECT a.response, a.withdrawn_at IS NOT NULL AS withdrawn, a.sla_expires_at,
           o.mode, p.status AS partner_status, o.status,
           o.delivery_date::text AS delivery_date,
           coalesce(ci.iana_zone, co.iana_zone) AS zone,
           EXISTS (SELECT 1 FROM delivery_proof d WHERE d.order_id = o.id) AS has_photo,
           (SELECT array_agg(t.event ORDER BY t.event) FROM order_transition t
             WHERE t.from_status = o.status AND 'partner' = ANY (t.allowed_actors))
             AS partner_events
    FROM order_assignment a JOIN partner_order o ON o.id = a.order_id
    JOIN fulfillment_partner p ON p.id = a.partner_id
    JOIN country co ON co.id = o.destination_country_id
    LEFT JOIN city ci ON ci.id = o.destination_city_id
    WHERE a.id = ${assignmentId}`);
  if (row === undefined) return [];
  const facts = FactsRow.parse(row);
  return floristActionsFor(
    {
      response: facts.response,
      withdrawn: facts.withdrawn,
      hasPhoto: facts.has_photo,
      slaExpiresAt: facts.sla_expires_at,
      mode: facts.mode,
      partnerStatus: facts.partner_status,
      status: facts.status,
      deliveryDate: facts.delivery_date,
      zone: facts.zone,
    },
    new Set(facts.partner_events ?? []),
    now,
  );
}

/** `floristActions(ctx, assignmentId)`: what the order page may offer now. */
export function floristActions(
  ctx: FloristCommandContext,
  assignmentId: string,
  options: { readonly now?: Date } = {},
): Promise<FloristAction[]> {
  return withDbContext(
    {
      role: "partner",
      userId: ctx.userId,
      partnerIds: [...ctx.partnerIds],
      requestId: ctx.requestId ?? randomUUID(),
    },
    (db) =>
      selectFloristActions(
        drizzleExecutor(db),
        assignmentId,
        options.now ?? new Date(),
      ),
  );
}
