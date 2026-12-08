/**
 * `subscriptionService` (spec 049 §5.2 `service.ts`; AC-9, AC-12; TASK-481): the only writer of
 * `subscription` rows and of their status, on ADR-0009's pattern.
 *
 *  - `create(input)`: under the draft's row lock, the plan at `pending_payment` and its N
 *    deliveries with `planSchedule`'s dates, equal amounts and VAT, in one transaction; a draft
 *    that already has its plan returns it (a double submit or a refresh creates no second plan).
 *    The deferred `SUBSCRIPTION_DELIVERY_SUM` trigger checks count and sum at commit.
 *  - `transition(id, event, actor, payload)`: lock the plan, read the `(status, event)` row of
 *    `subscription_transition`, compare the actor's class, then one `UPDATE subscription SET
 *    status` (and its timestamp) under the transaction-local switch the migration's trigger reads,
 *    and one `subscription_event`. An illegal move raises `SUBSCRIPTION_TRANSITION_ILLEGAL` before
 *    any write.
 *  - `appendEvent(id, type, actor, payload)`: a status-preserving delivery fact.
 *
 * Every event's `seq` is allocated under the plan's row lock, so writers on one plan queue rather
 * than collide on `subscription_event_subscription_id_seq_key`.
 *
 * Logs carry ids and codes only (spec 049 §8).
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { isPlanLength } from "@/config/plans";
import type { CountryIso2 } from "@/config/countries";
import { logger } from "@/lib/logger";
import { standardDateSources } from "@/modules/catalog";
import { planSchedule } from "@/modules/geo";
import {
  ActorSchema,
  actorClass,
  jsonb,
  withExecutor,
  type EngineConnection,
  type OrderExecutor,
} from "@/modules/orders";

import {
  DELIVERY_EVENTS,
  PlanCreateInputSchema,
  SubscriptionEventSchemas,
  type DeliveryEvent,
  type PlanCreateInput,
  type SubscriptionEventType,
  type SubscriptionTransitionEvent,
} from "./schemas";

export const SUBSCRIPTION_ERROR_CODES = [
  "SUBSCRIPTION_NOT_FOUND",
  "SUBSCRIPTION_TRANSITION_ILLEGAL",
  "SUBSCRIPTION_INPUT_INVALID",
  "SUBSCRIPTION_SCHEDULE_REFUSED",
  "SUBSCRIPTION_DRAFT_NOT_FOUND",
] as const;
export type SubscriptionErrorCode = (typeof SUBSCRIPTION_ERROR_CODES)[number];

export class SubscriptionError extends Error {
  readonly code: SubscriptionErrorCode;

  constructor(code: SubscriptionErrorCode, detail = "") {
    super(detail === "" ? code : `${code}: ${detail}`);
    this.name = "SubscriptionError";
    this.code = code;
  }
}

/** True when `error` is the service's refusal with `code` (or any code). */
export function isSubscriptionError(
  error: unknown,
  code?: SubscriptionErrorCode,
): error is SubscriptionError {
  return (
    error instanceof SubscriptionError &&
    (code === undefined || error.code === code)
  );
}

const IdRow = z.object({ id: z.uuid() });

/** The status timestamp each target status stamps. */
const STAMP: Readonly<Record<string, string>> = {
  active: "paid_at",
  cancelled: "cancelled_at",
  completed: "completed_at",
  expired: "expired_at",
};

/**
 * The plan's next event seq, read under the plan's row lock (AC-14, TASK-525): a concurrent
 * writer on the same plan waits for this transaction to end, then its own read, a new statement
 * with a new snapshot, sees this seq. The lock and the read stay two statements: a locking
 * read's subquery keeps the snapshot it took before it waited.
 */
async function nextSeq(executor: OrderExecutor, id: string): Promise<number> {
  await executor.execute(
    sql`SELECT 1 FROM subscription WHERE id = ${id} FOR UPDATE`,
  );
  const [row] = await executor.execute(sql`
    SELECT coalesce(max(seq), 0) + 1 AS seq FROM subscription_event
    WHERE subscription_id = ${id}`);
  return z.coerce.number().int().positive().parse(row?.["seq"]);
}

async function writeEvent(
  executor: OrderExecutor,
  id: string,
  type: SubscriptionEventType,
  actor: string,
  payload: unknown,
  status: { readonly from: string; readonly to: string } | null,
): Promise<number> {
  const seq = await nextSeq(executor, id);
  await executor.execute(sql`
    INSERT INTO subscription_event (subscription_id, seq, type, from_status, to_status, actor,
                                    payload)
    VALUES (${id}, ${seq}, ${type}, ${status?.from ?? null}, ${status?.to ?? null}, ${actor},
            ${jsonb(payload)})`);
  return seq;
}

function parsePayload(type: SubscriptionEventType, payload: unknown): unknown {
  const parsed = SubscriptionEventSchemas[type].safeParse(payload);
  if (!parsed.success) {
    throw new SubscriptionError("SUBSCRIPTION_INPUT_INVALID", type);
  }
  return parsed.data;
}

function parseActor(actor: string): ReturnType<typeof ActorSchema.parse> {
  const parsed = ActorSchema.safeParse(actor);
  if (!parsed.success) {
    throw new SubscriptionError("SUBSCRIPTION_INPUT_INVALID", "actor");
  }
  return parsed.data;
}

export interface SubscriptionTransitionResult {
  readonly subscriptionId: string;
  readonly fromStatus: string;
  readonly toStatus: string;
  readonly seq: number;
}

const TransitionRow = z.object({
  to_status: z.string().min(1),
  allowed_actors: z.array(z.string()).min(1),
});

/** The engine's half of a plan transition, inside an open transaction. */
export async function transitionWith(
  executor: OrderExecutor,
  id: string,
  event: SubscriptionTransitionEvent,
  actor: string,
  payload: unknown,
): Promise<SubscriptionTransitionResult> {
  const parsedActor = parseActor(actor);
  const body = parsePayload(event, payload);
  const [plan] = await executor.execute(sql`
    SELECT status FROM subscription WHERE id = ${id} FOR UPDATE`);
  if (plan === undefined) throw new SubscriptionError("SUBSCRIPTION_NOT_FOUND");
  const fromStatus = z.string().parse(plan["status"]);
  const [ruleRow] = await executor.execute(sql`
    SELECT to_status, allowed_actors FROM subscription_transition
    WHERE from_status = ${fromStatus} AND event = ${event}`);
  const rule = ruleRow === undefined ? null : TransitionRow.parse(ruleRow);
  if (rule === null || !rule.allowed_actors.includes(actorClass(parsedActor))) {
    throw new SubscriptionError(
      "SUBSCRIPTION_TRANSITION_ILLEGAL",
      `${fromStatus} ${event}`,
    );
  }
  const stamp = STAMP[rule.to_status];
  await executor.execute(
    sql`SELECT set_config('app.allow_subscription_status_write', 'on', true)`,
  );
  await executor.execute(sql`
    UPDATE subscription SET status = ${rule.to_status}
      ${stamp === undefined ? sql`` : sql`, ${sql.identifier(stamp)} = now()`}
    WHERE id = ${id}`);
  await executor.execute(
    sql`SELECT set_config('app.allow_subscription_status_write', '', true)`,
  );
  const seq = await writeEvent(executor, id, event, parsedActor, body, {
    from: fromStatus,
    to: rule.to_status,
  });
  logger.info(
    {
      subscription_id: id,
      event,
      actor_class: actorClass(parsedActor),
      from_status: fromStatus,
      to_status: rule.to_status,
    },
    "subscriptions.transition",
  );
  return { subscriptionId: id, fromStatus, toStatus: rule.to_status, seq };
}

/** `subscriptionService.transition(id, event, actor, payload)` (§5.2). */
export async function transition(
  id: string,
  event: SubscriptionTransitionEvent,
  actor: string,
  payload: unknown,
  options: EngineConnection = {},
): Promise<SubscriptionTransitionResult> {
  return withExecutor(options, "subscriptions.transition", (executor) =>
    transitionWith(executor, id, event, actor, payload),
  );
}

/** A status-preserving delivery fact, inside an open transaction. Returns its seq. */
export async function appendEventWith(
  executor: OrderExecutor,
  id: string,
  type: DeliveryEvent,
  actor: string,
  payload: unknown,
): Promise<number> {
  if (!(DELIVERY_EVENTS as readonly string[]).includes(type)) {
    throw new SubscriptionError("SUBSCRIPTION_INPUT_INVALID", type);
  }
  return writeEvent(
    executor,
    id,
    type,
    parseActor(actor),
    parsePayload(type, payload),
    null,
  );
}

/** `subscriptionService.appendEvent(id, type, actor, payload)` (§5.2). */
export async function appendEvent(
  id: string,
  type: DeliveryEvent,
  actor: string,
  payload: unknown,
  options: EngineConnection = {},
): Promise<number> {
  return withExecutor(options, "subscriptions.append_event", (executor) =>
    appendEventWith(executor, id, type, actor, payload),
  );
}

/** Placement's half of a plan, inside an open transaction (the file header). */
export async function createWith(
  executor: OrderExecutor,
  raw: PlanCreateInput,
): Promise<{ readonly subscriptionId: string }> {
  const parsed = PlanCreateInputSchema.safeParse(raw);
  if (!parsed.success || !isPlanLength(parsed.data.deliveries)) {
    throw new SubscriptionError("SUBSCRIPTION_INPUT_INVALID", "create");
  }
  const input = parsed.data;
  const [draft] = await executor.execute(sql`
    SELECT subscription_id FROM checkout_draft WHERE id = ${input.draftId} FOR UPDATE`);
  if (draft === undefined)
    throw new SubscriptionError("SUBSCRIPTION_DRAFT_NOT_FOUND");
  const existing = z.uuid().nullable().parse(draft["subscription_id"]);
  if (existing !== null) return { subscriptionId: existing };

  const countryIso = input.countryIso as CountryIso2;
  const schedule = planSchedule({
    countryIso,
    firstDate: input.firstDate,
    deliveries: input.deliveries,
    ...(await standardDateSources(countryIso, input.firstDate)),
  });
  if (!schedule.ok) {
    throw new SubscriptionError(
      "SUBSCRIPTION_SCHEDULE_REFUSED",
      schedule.reason,
    );
  }
  const [country] = await executor.execute(sql`
    SELECT id, supply_model FROM country WHERE iso2 = ${input.countryIso}`);
  const countryRow = z
    .object({ id: z.uuid(), supply_model: z.enum(["principal", "agent"]) })
    .safeParse(country);
  if (!countryRow.success) {
    throw new SubscriptionError("SUBSCRIPTION_INPUT_INVALID", "country");
  }
  const [inserted] = await executor.execute(sql`
    INSERT INTO subscription (mode, status, locale_code, destination_country_id, product_id,
                              tier_key, deliveries_total, per_delivery_minor, total_minor,
                              currency_code, discount_bp, fx_rate_snapshot, supply_model,
                              customer_id, recipient_id, buyer_snapshot, recipient_snapshot,
                              card, terms_version)
    VALUES (${input.mode}, 'pending_payment', ${input.localeCode}, ${countryRow.data.id},
            ${input.productId}, ${input.tierKey}, ${input.deliveries}, ${input.perDeliveryMinor},
            ${input.perDeliveryMinor * input.deliveries}, ${input.currency}, ${input.discountBp},
            ${jsonb(input.fx)}, ${countryRow.data.supply_model}, ${input.customerId},
            ${input.recipientId}, ${jsonb(input.buyerSnapshot)},
            ${jsonb(input.recipientSnapshot)}, ${jsonb(input.card)},
            ${input.termsVersion ?? null})
    RETURNING id`);
  const subscriptionId = IdRow.parse(inserted).id;
  for (const [index, date] of schedule.dates.entries()) {
    await executor.execute(sql`
      INSERT INTO subscription_delivery (subscription_id, seq, scheduled_date, original_date,
                                         amount_minor, currency_code, vat_breakdown)
      VALUES (${subscriptionId}, ${index + 1}, ${date}::date, ${date}::date,
              ${input.perDeliveryMinor}, ${input.currency}, ${jsonb(input.vatPerDelivery)})`);
  }
  await executor.execute(sql`
    UPDATE checkout_draft SET subscription_id = ${subscriptionId} WHERE id = ${input.draftId}`);
  logger.info(
    {
      subscription_id: subscriptionId,
      deliveries: input.deliveries,
      mode: input.mode,
    },
    "subscription_created",
  );
  return { subscriptionId };
}

/** `subscriptionService.create(input)` (§5.2). */
export async function create(
  input: PlanCreateInput,
  options: EngineConnection = {},
): Promise<{ readonly subscriptionId: string }> {
  return withExecutor(options, "subscriptions.create", (executor) =>
    createWith(executor, input),
  );
}
