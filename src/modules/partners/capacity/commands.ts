/**
 * A florist's capacity per date and days off, set by the florist or by admin (spec 024 §5.2
 * "Commands", AC-23; TASK-496).
 *
 * A florist acts in its own partner context, so row-level security keeps it to its own rows; an
 * admin needs `capacity.edit` and acts in an admin transaction (audit by trigger). Each command
 * serialises on the florist (a transaction lock: the florist role may not lock the partner row)
 * and counts what the florist has **committed** on the date: accepted assignments plus open
 * offers. A capacity below that is refused with the count; a day off on a date with committed
 * orders is refused for the florist, and allowed for an admin with a reason, which gets the
 * affected assignments back for spec 020's reroute. Nothing is withdrawn here and no buyer
 * message changes (founder rule 2026-10-14).
 */
import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { z } from "zod";

import {
  type AdminContextInput,
  type DbContextInput,
  type DbTransaction,
  withAdminContext,
  withDbContext,
  withSystemContext,
} from "@/lib/db";
import { can } from "@/modules/admin";

import { regularDeliveryDay } from "./capacity.ts";
import type { DayForm } from "./days-form.ts";

export const FloristDayCapacityInputSchema = z
  .object({ date: z.iso.date(), capacity: z.number().int().min(0).max(500) })
  .strict();

export const dayOffReasons = [
  "day_off",
  "holiday",
  "illness",
  "other",
] as const;

export const FloristDayOffInputSchema = z
  .object({ date: z.iso.date(), reason: z.enum(dayOffReasons) })
  .strict();

/** Who is acting: the florist itself, or an admin user with its roles. */
export type CapacityActor =
  | {
      readonly kind: "florist";
      readonly userId: string;
      readonly partnerIds: readonly string[];
    }
  | {
      readonly kind: "admin";
      readonly userId: string;
      readonly roles: readonly string[];
      /** Why an admin adds a day off on a date with committed orders. */
      readonly reason?: string;
    };

export interface CapacityRunners {
  readonly florist: <T>(
    context: DbContextInput,
    fn: (db: DbTransaction) => Promise<T>,
  ) => Promise<T>;
  readonly admin: <T>(
    context: AdminContextInput,
    fn: (db: DbTransaction) => Promise<T>,
  ) => Promise<T>;
  /** The cache purge after commit (spec 024 AC-24); `invalidate()` unless a test injects one. */
  readonly invalidate?: (tags: readonly string[]) => Promise<unknown>;
  /** The clock the 21-day purge window is read from (tests). */
  readonly now?: () => Date;
}

const defaultRunners: CapacityRunners = {
  florist: withDbContext,
  admin: withAdminContext,
};

/** A capacity edit this many days ahead or nearer purges the destination's pages (AC-24). */
export const CAPACITY_PURGE_DAYS = 21;

/** The florist's destination, read in the command's transaction. */
async function partnerCountry(
  db: DbTransaction,
  partnerId: string,
): Promise<string | null> {
  const [row] = await db.execute(sql`
    SELECT c.iso2 FROM fulfillment_partner p JOIN country c ON c.id = p.country_id
     WHERE p.id = ${partnerId}`);
  const parsed = z.object({ iso2: z.string() }).safeParse(row);
  return parsed.success ? parsed.data.iso2 : null;
}

/**
 * Spec 024 §5.4 (AC-24): a saved capacity edit for a date in the next 21 days purges the
 * destination's `delivery:{iso2}` once, after commit; a later date purges nothing (the pages do
 * not show it). A failed purge never undoes the edit.
 */
async function purgeAfterEdit(
  iso2: string | null,
  date: string,
  runners: CapacityRunners,
): Promise<void> {
  if (iso2 === null) return;
  const today = (runners.now ?? (() => new Date()))();
  const until = new Date(today.getTime() + CAPACITY_PURGE_DAYS * 86_400_000)
    .toISOString()
    .slice(0, 10);
  if (date > until) return;
  try {
    const run = runners.invalidate ?? (await import("@/lib/cache")).invalidate;
    await run([`delivery:${iso2}`]);
  } catch {
    // The next revalidate (300 s on a live page) shows the change.
  }
}

export const CAPACITY_ACTIONS = Object.freeze({
  capacity: "partner.capacity.set",
  dayOff: "partner.blackout.add",
  usual: "partner.capacity.usual",
  clear: "partner.capacity.clear",
  dayOn: "partner.blackout.remove",
});

export type CapacityCommandResult =
  | { readonly ok: true; readonly affectedAssignmentIds: readonly string[] }
  | {
      readonly ok: false;
      readonly reason: "forbidden" | "invalid" | "reason_required";
    }
  | {
      readonly ok: false;
      readonly reason: "CAPACITY_BELOW_COMMITTED" | "DAY_OFF_HAS_ORDERS";
      readonly committed: number;
    };

/** Runs `fn` as the actor, for `partnerId`, or answers `forbidden`. */
async function runAs(
  actor: CapacityActor,
  partnerId: string,
  action: string,
  fn: (db: DbTransaction) => Promise<CapacityCommandResult>,
  runners: CapacityRunners,
): Promise<CapacityCommandResult> {
  if (actor.kind === "florist") {
    if (!actor.partnerIds.includes(partnerId))
      return { ok: false, reason: "forbidden" };
    return runners.florist(
      {
        role: "partner",
        userId: actor.userId,
        partnerIds: [...actor.partnerIds],
        requestId: randomUUID(),
      },
      fn,
    );
  }
  if (!can(actor.roles, "capacity.edit"))
    return { ok: false, reason: "forbidden" };
  return runners.admin(
    {
      userId: actor.userId,
      action,
      ...(actor.reason === undefined ? {} : { reason: actor.reason }),
    },
    fn,
  );
}

/**
 * The florist's open and accepted assignments on the date, under its lock. The florist reads
 * orders through `partner_order` and admin through `order`, so the date is matched in both.
 */
async function committedOn(
  db: DbTransaction,
  partnerId: string,
  date: string,
): Promise<readonly string[]> {
  await db.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext('partner-capacity:' || ${partnerId}))`,
  );
  const rows = await db.execute(sql`
    SELECT a.id FROM order_assignment a
     WHERE a.partner_id = ${partnerId} AND a.withdrawn_at IS NULL
       AND (a.response IS NULL OR a.response = 'accept')
       AND a.order_id IN (SELECT o.id FROM "order" o WHERE o.delivery_date = ${date}::date
                          UNION ALL
                          SELECT p.id FROM partner_order p WHERE p.delivery_date = ${date}::date)
     ORDER BY a.id`);
  return rows.map((row) => z.object({ id: z.uuid() }).parse(row).id);
}

/** `setFloristDayCapacity`: the florist's capacity on one date, never below what it committed. */
export async function setFloristDayCapacity(
  actor: CapacityActor,
  partnerId: string,
  input: unknown,
  runners: CapacityRunners = defaultRunners,
): Promise<CapacityCommandResult> {
  const parsed = FloristDayCapacityInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { date, capacity } = parsed.data;
  let iso2: string | null = null;
  const result = await runAs(
    actor,
    partnerId,
    CAPACITY_ACTIONS.capacity,
    async (db) => {
      const committed = (await committedOn(db, partnerId, date)).length;
      if (capacity < committed) {
        return { ok: false, reason: "CAPACITY_BELOW_COMMITTED", committed };
      }
      await db.execute(sql`
        INSERT INTO partner_capacity_day (partner_id, date, capacity, set_by_role, set_by)
        VALUES (${partnerId}, ${date}::date, ${capacity}, ${actor.kind}, ${actor.userId})
        ON CONFLICT (partner_id, date) DO UPDATE
          SET capacity = EXCLUDED.capacity, set_by_role = EXCLUDED.set_by_role,
              set_by = EXCLUDED.set_by`);
      iso2 = await partnerCountry(db, partnerId);
      return { ok: true, affectedAssignmentIds: [] };
    },
    runners,
  );
  if (result.ok) await purgeAfterEdit(iso2, date, runners);
  return result;
}

/**
 * `addFloristDayOff`: a day the florist does not work. Refused for the florist on a date with
 * committed orders; an admin with a reason may add it and gets those assignments back.
 */
export async function addFloristDayOff(
  actor: CapacityActor,
  partnerId: string,
  input: unknown,
  runners: CapacityRunners = defaultRunners,
): Promise<CapacityCommandResult> {
  const parsed = FloristDayOffInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { date, reason } = parsed.data;
  let iso2: string | null = null;
  const result = await runAs(
    actor,
    partnerId,
    CAPACITY_ACTIONS.dayOff,
    async (db) => {
      const committed = await committedOn(db, partnerId, date);
      if (committed.length > 0) {
        if (actor.kind === "florist") {
          return {
            ok: false,
            reason: "DAY_OFF_HAS_ORDERS",
            committed: committed.length,
          };
        }
        if (actor.reason === undefined)
          return { ok: false, reason: "reason_required" };
      }
      await db.execute(sql`
        INSERT INTO partner_blackout (partner_id, date, reason)
        VALUES (${partnerId}, ${date}::date, ${reason})
        ON CONFLICT (partner_id, date) DO NOTHING`);
      iso2 = await partnerCountry(db, partnerId);
      return { ok: true, affectedAssignmentIds: committed };
    },
    runners,
  );
  if (result.ok) await purgeAfterEdit(iso2, date, runners);
  return result;
}

export const FloristDefaultCapacityInputSchema = z
  .object({ capacity: z.number().int().min(1).max(500) })
  .strict();

const DateOnlySchema = z.object({ date: z.iso.date() }).strict();

/** The florist's usual number and the country's weekday rule, read under the florist's lock. */
const UsualRow = z.object({
  capacity_per_day: z.coerce.number().int().nonnegative(),
  delivery_days: z.array(z.coerce.number().int()),
  sunday_delivery: z.enum(["none", "peak", "always"]),
});

async function usualOf(
  db: DbTransaction,
  partnerId: string,
): Promise<z.infer<typeof UsualRow> | undefined> {
  const [row] = await db.execute(sql`
    SELECT p.capacity_per_day, c.delivery_days, c.sunday_delivery
      FROM fulfillment_partner p JOIN country c ON c.id = p.country_id
     WHERE p.id = ${partnerId}`);
  return row === undefined ? undefined : UsualRow.parse(row);
}

/**
 * `clearFloristDayCapacity`: the date goes back to the florist's usual number (on a regular
 * delivery weekday; else 0). Refused when that falls below what the florist committed.
 */
export async function clearFloristDayCapacity(
  actor: CapacityActor,
  partnerId: string,
  input: unknown,
  runners: CapacityRunners = defaultRunners,
): Promise<CapacityCommandResult> {
  const parsed = DateOnlySchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { date } = parsed.data;
  let iso2: string | null = null;
  const result = await runAs(
    actor,
    partnerId,
    CAPACITY_ACTIONS.clear,
    async (db) => {
      const committed = (await committedOn(db, partnerId, date)).length;
      const usual = await usualOf(db, partnerId);
      if (usual === undefined) return { ok: false, reason: "forbidden" };
      const fallback = regularDeliveryDay(
        {
          deliveryDays: usual.delivery_days,
          sundayDelivery: usual.sunday_delivery,
        },
        date,
      )
        ? usual.capacity_per_day
        : 0;
      if (fallback < committed) {
        return { ok: false, reason: "CAPACITY_BELOW_COMMITTED", committed };
      }
      await db.execute(sql`
        DELETE FROM partner_capacity_day WHERE partner_id = ${partnerId} AND date = ${date}::date`);
      iso2 = await partnerCountry(db, partnerId);
      return { ok: true, affectedAssignmentIds: [] };
    },
    runners,
  );
  if (result.ok) await purgeAfterEdit(iso2, date, runners);
  return result;
}

/** `removeFloristDayOff`: the florist works the date again. Raising capacity is never refused. */
export async function removeFloristDayOff(
  actor: CapacityActor,
  partnerId: string,
  input: unknown,
  runners: CapacityRunners = defaultRunners,
): Promise<CapacityCommandResult> {
  const parsed = DateOnlySchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { date } = parsed.data;
  let iso2: string | null = null;
  const result = await runAs(
    actor,
    partnerId,
    CAPACITY_ACTIONS.dayOn,
    async (db) => {
      await db.execute(sql`
        DELETE FROM partner_blackout WHERE partner_id = ${partnerId} AND date = ${date}::date`);
      iso2 = await partnerCountry(db, partnerId);
      return { ok: true, affectedAssignmentIds: [] };
    },
    runners,
  );
  if (result.ok) await purgeAfterEdit(iso2, date, runners);
  return result;
}

/**
 * The highest count the florist committed on a future regular delivery day that follows the
 * usual number (no override, no day off): the floor a new usual number may not cross.
 */
async function committedOnUsualDays(
  db: DbTransaction,
  partnerId: string,
  from: string,
  usual: z.infer<typeof UsualRow>,
): Promise<number> {
  await db.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext('partner-capacity:' || ${partnerId}))`,
  );
  const rows = await db.execute(sql`
    SELECT to_char(d.delivery_date, 'YYYY-MM-DD') AS date, count(*)::int AS committed
      FROM order_assignment a
      JOIN (SELECT o.id, o.delivery_date FROM "order" o
            UNION SELECT p.id, p.delivery_date FROM partner_order p) d ON d.id = a.order_id
     WHERE a.partner_id = ${partnerId} AND a.withdrawn_at IS NULL
       AND (a.response IS NULL OR a.response = 'accept')
       AND d.delivery_date >= ${from}::date
       AND NOT EXISTS (SELECT 1 FROM partner_capacity_day k
                        WHERE k.partner_id = ${partnerId} AND k.date = d.delivery_date)
       AND NOT EXISTS (SELECT 1 FROM partner_blackout b
                        WHERE b.partner_id = ${partnerId} AND b.date = d.delivery_date)
     GROUP BY d.delivery_date`);
  const rule = {
    deliveryDays: usual.delivery_days,
    sundayDelivery: usual.sunday_delivery,
  };
  return rows
    .map((raw) =>
      z
        .object({ date: z.string(), committed: z.coerce.number().int() })
        .parse(raw),
    )
    .filter((row) => regularDeliveryDay(rule, row.date))
    .reduce((most, row) => Math.max(most, row.committed), 0);
}

/** Runs `fn` in the system context named after `job` (`withSystemContext`). */
export type SystemRunner = <T>(
  job: string,
  fn: (db: DbTransaction) => Promise<T>,
) => Promise<T>;

/** The system context's name for a florist's own usual-number change. */
export const DEFAULT_CAPACITY_JOB = "florist.usual_capacity";

/**
 * `setFloristDefaultCapacity`: the florist's usual number (1 to 500), never below what it
 * committed on a coming day that follows it (§13 Q6). Row-level security lets a florist read its
 * partner row but not write it, so a florist's change runs in the system context once the
 * membership check has passed; an admin's runs in its audited admin context. "Coming" starts at
 * the UTC date, which is never later than the destination's date in Europe, so the floor is read
 * over the same days or one more.
 */
export async function setFloristDefaultCapacity(
  actor: CapacityActor,
  partnerId: string,
  input: unknown,
  runners: CapacityRunners & {
    readonly system?: SystemRunner;
  } = defaultRunners,
): Promise<CapacityCommandResult> {
  const parsed = FloristDefaultCapacityInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { capacity } = parsed.data;
  const today = (runners.now ?? (() => new Date()))()
    .toISOString()
    .slice(0, 10);
  let iso2: string | null = null;
  const write = async (db: DbTransaction): Promise<CapacityCommandResult> => {
    const usual = await usualOf(db, partnerId);
    if (usual === undefined) return { ok: false, reason: "forbidden" };
    const committed = await committedOnUsualDays(db, partnerId, today, usual);
    if (capacity < committed) {
      return { ok: false, reason: "CAPACITY_BELOW_COMMITTED", committed };
    }
    await db.execute(sql`
      UPDATE fulfillment_partner SET capacity_per_day = ${capacity} WHERE id = ${partnerId}`);
    iso2 = await partnerCountry(db, partnerId);
    return { ok: true, affectedAssignmentIds: [] };
  };
  let result: CapacityCommandResult;
  if (actor.kind === "florist") {
    if (!actor.partnerIds.includes(partnerId))
      return { ok: false, reason: "forbidden" };
    result = await (runners.system ?? withSystemContext)(
      DEFAULT_CAPACITY_JOB,
      write,
    );
  } else {
    result = await runAs(
      actor,
      partnerId,
      CAPACITY_ACTIONS.usual,
      write,
      runners,
    );
  }
  if (result.ok) await purgeAfterEdit(iso2, today, runners);
  return result;
}

/**
 * The command a "Your days" or Capacity tab post names (`DayForm.intent`), for `partnerId`, as
 * `actor`. A day off's stored reason is `day_off` for both; an admin's own words travel as the
 * actor's audit reason.
 */
export function runDayForm(
  actor: CapacityActor,
  partnerId: string,
  form: DayForm,
  runners: CapacityRunners = defaultRunners,
): Promise<CapacityCommandResult> {
  switch (form.intent) {
    case "set":
      return setFloristDayCapacity(
        actor,
        partnerId,
        { date: form.date, capacity: form.capacity },
        runners,
      );
    case "usual":
      return clearFloristDayCapacity(
        actor,
        partnerId,
        { date: form.date },
        runners,
      );
    case "off":
      return addFloristDayOff(
        actor,
        partnerId,
        { date: form.date, reason: "day_off" },
        runners,
      );
    case "on":
      return removeFloristDayOff(
        actor,
        partnerId,
        { date: form.date },
        runners,
      );
    case "default":
      return setFloristDefaultCapacity(
        actor,
        partnerId,
        { capacity: form.capacity },
        runners,
      );
  }
}
