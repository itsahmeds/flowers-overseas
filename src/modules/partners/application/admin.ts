/**
 * The admin queries over florist applications, for spec 012 (spec 011 §5.2 "Admin queries for
 * spec 012"; TASK-213). The only application queries in the codebase: spec 012's admin pages use
 * these and define none of their own.
 *
 *  - `listFloristApplications(adminCtx, { status? }, run?, window?)` — the applications, newest
 *    first, or those with one status; `window` reads one page of them.
 *  - `floristApplicationById(adminCtx, id)` and `floristApplicationCounts(adminCtx)` — one
 *    application, and how many hold each status (TASK-596: the detail page, each move and the
 *    list's tabs read no more than they need).
 *  - `setFloristApplicationStatus(adminCtx, id, status, options?)` — moves one application. It
 *    sets `decided_at` for `rejected` and `converted` and clears it otherwise; `converted` needs
 *    the partner the applicant became (`0005`'s `partner_application_converted_check` ties the two
 *    together), and every other status clears it. Spec 012 (TASK-221) adds two options: `from`,
 *    the status the row must still have (the update changes nothing otherwise, so two admins
 *    cannot both decide one application), and `statusReason`, the reason a rejection carries,
 *    written to `status_reason` (`0033`) in the same statement; every other status clears it.
 *
 * Both run inside spec 012's `withAdminContext`, whose `audit_row_change()` trigger writes the
 * `audit_log` row of a status change, so this module writes no audit row itself. The runner is a
 * parameter (the `AdminRunner` shape of `src/modules/admin/users.ts`) so the integration suite runs
 * them against a scratch database; the application passes nothing and gets `withAdminContext`,
 * imported at the first call.
 */
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { AdminContextInput, DbActor, DbTransaction } from "@/lib/db";

import { partnerApplication } from "../../../../db/schema/partners";

export const FLORIST_APPLICATION_STATUSES = [
  "new",
  "contacted",
  "rejected",
  "converted",
] as const;
export const FloristApplicationStatusSchema = z.enum(
  FLORIST_APPLICATION_STATUSES,
);
export type FloristApplicationStatus = z.infer<
  typeof FloristApplicationStatusSchema
>;

/** The statuses that are a decision and stamp `decided_at` (§5.2). */
const DECIDED: readonly FloristApplicationStatus[] = ["rejected", "converted"];

/** The audit actions these queries carry (lowercase and dotted, `audit_log_action_check`). */
export const APPLICATION_ACTIONS = Object.freeze({
  list: "applications.list",
  status: (status: FloristApplicationStatus) =>
    `applications.status.${status}` as const,
});

/** Runs `fn` in one admin transaction carrying `context.action`. */
export type ApplicationAdminRunner = <T>(
  context: AdminContextInput,
  fn: (db: DbTransaction) => Promise<T>,
) => Promise<T>;

export const applicationAdminRunner: ApplicationAdminRunner = async (
  context,
  fn,
) => {
  const { withAdminContext } = await import("@/lib/db");
  return withAdminContext(context, fn);
};

/** One application as the admin list shows it. */
export const FloristApplicationRowSchema = z
  .object({
    id: z.uuid(),
    status: FloristApplicationStatusSchema,
    businessName: z.string(),
    contactName: z.string(),
    contactEmail: z.string(),
    contactPhone: z.string(),
    countryIso2: z.string().length(2),
    city: z.string(),
    coverageNote: z.string().nullable(),
    capacityPerDay: z.number().int().nullable(),
    weekendDelivery: z.enum(["yes", "sometimes", "no"]).nullable(),
    registrationNumber: z.string().nullable(),
    instagramUrl: z.string().nullable(),
    websiteUrl: z.string().nullable(),
    preferredChannel: z.enum(["email", "whatsapp", "phone"]).nullable(),
    languageCode: z.string(),
    privacyNoticeVersion: z.string(),
    convertedPartnerId: z.uuid().nullable(),
    decidedAt: z.date().nullable(),
    statusReason: z.string().nullable(),
    createdAt: z.date(),
    updatedAt: z.date(),
  })
  .strict();
export type FloristApplicationRow = z.infer<typeof FloristApplicationRowSchema>;

const ListFilterSchema = z
  .object({ status: FloristApplicationStatusSchema.optional() })
  .strict();

/** The columns of one application row, shared by the list and the by-id read. */
const ROW = {
  id: partnerApplication.id,
  status: partnerApplication.status,
  businessName: partnerApplication.businessName,
  contactName: partnerApplication.contactName,
  contactEmail: partnerApplication.contactEmail,
  contactPhone: partnerApplication.contactPhone,
  countryIso2: sql<string>`(SELECT c.iso2 FROM public.country c WHERE c.id = ${partnerApplication.countryId})`,
  city: partnerApplication.city,
  coverageNote: partnerApplication.coverageNote,
  capacityPerDay: partnerApplication.capacityPerDay,
  weekendDelivery: partnerApplication.weekendDelivery,
  registrationNumber: partnerApplication.registrationNumber,
  instagramUrl: partnerApplication.instagramUrl,
  websiteUrl: partnerApplication.websiteUrl,
  preferredChannel: partnerApplication.preferredChannel,
  languageCode: partnerApplication.languageCode,
  privacyNoticeVersion: partnerApplication.privacyNoticeVersion,
  convertedPartnerId: partnerApplication.convertedPartnerId,
  decidedAt: partnerApplication.decidedAt,
  statusReason: partnerApplication.statusReason,
  createdAt: partnerApplication.createdAt,
  updatedAt: partnerApplication.updatedAt,
};

/** A slice of the list: `limit` rows after the first `offset` (TASK-596's pager). */
export interface ApplicationWindow {
  readonly limit: number;
  readonly offset: number;
}

/**
 * The applications, newest first, or those with one status; `window` reads one page of them
 * (the admin list), and without it every one (spec 026a's converted-language lookup).
 */
export async function listFloristApplications(
  adminCtx: DbActor,
  filter: { readonly status?: FloristApplicationStatus } = {},
  run: ApplicationAdminRunner = applicationAdminRunner,
  window?: ApplicationWindow,
): Promise<FloristApplicationRow[]> {
  const { status } = ListFilterSchema.parse(filter);
  return run({ ...adminCtx, action: APPLICATION_ACTIONS.list }, async (db) => {
    const query = db
      .select(ROW)
      .from(partnerApplication)
      .where(
        status === undefined
          ? undefined
          : eq(partnerApplication.status, status),
      )
      .orderBy(desc(partnerApplication.createdAt), desc(partnerApplication.id))
      .$dynamic();
    const rows =
      window === undefined
        ? await query
        : await query.limit(window.limit).offset(window.offset);
    return rows.map((row) => FloristApplicationRowSchema.parse(row));
  });
}

/**
 * One application by id, `undefined` when there is none: the detail page's read and each move's
 * check, so neither reads every application (TASK-596, ADM-16).
 */
export async function floristApplicationById(
  adminCtx: DbActor,
  id: string,
  run: ApplicationAdminRunner = applicationAdminRunner,
): Promise<FloristApplicationRow | undefined> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return undefined;
  return run({ ...adminCtx, action: APPLICATION_ACTIONS.list }, async (db) => {
    const [row] = await db
      .select(ROW)
      .from(partnerApplication)
      .where(eq(partnerApplication.id, parsed.data));
    return row === undefined
      ? undefined
      : FloristApplicationRowSchema.parse(row);
  });
}

/** How many applications hold each status, from one grouped read (the list's tabs). */
export async function floristApplicationCounts(
  adminCtx: DbActor,
  run: ApplicationAdminRunner = applicationAdminRunner,
): Promise<Readonly<Record<FloristApplicationStatus, number>>> {
  return run({ ...adminCtx, action: APPLICATION_ACTIONS.list }, async (db) => {
    const rows = await db
      .select({
        status: partnerApplication.status,
        count: sql<number>`count(*)::int`,
      })
      .from(partnerApplication)
      .groupBy(partnerApplication.status);
    const counts: Record<FloristApplicationStatus, number> = {
      new: 0,
      contacted: 0,
      rejected: 0,
      converted: 0,
    };
    for (const row of rows) {
      counts[FloristApplicationStatusSchema.parse(row.status)] = Number(
        row.count,
      );
    }
    return counts;
  });
}

const SetStatusSchema = z
  .object({
    id: z.uuid(),
    status: FloristApplicationStatusSchema,
    convertedPartnerId: z.uuid().optional(),
    from: FloristApplicationStatusSchema.optional(),
    statusReason: z.string().trim().min(1).max(500).optional(),
  })
  .strict()
  .refine(
    (input) =>
      (input.status === "converted") ===
      (input.convertedPartnerId !== undefined),
    { path: ["convertedPartnerId"] },
  )
  .refine(
    (input) => input.statusReason === undefined || input.status === "rejected",
    { path: ["statusReason"] },
  );

export type SetApplicationStatusResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "invalid" | "not_found" };

export async function setFloristApplicationStatus(
  adminCtx: DbActor,
  id: string,
  status: FloristApplicationStatus,
  options: {
    readonly convertedPartnerId?: string;
    readonly from?: FloristApplicationStatus;
    readonly statusReason?: string;
  } = {},
  run: ApplicationAdminRunner = applicationAdminRunner,
): Promise<SetApplicationStatusResult> {
  const parsed = SetStatusSchema.safeParse({
    id,
    status,
    ...(options.convertedPartnerId === undefined
      ? {}
      : { convertedPartnerId: options.convertedPartnerId }),
    ...(options.from === undefined ? {} : { from: options.from }),
    ...(options.statusReason === undefined
      ? {}
      : { statusReason: options.statusReason }),
  });
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const input = parsed.data;
  return run(
    { ...adminCtx, action: APPLICATION_ACTIONS.status(input.status) },
    async (db) => {
      const updated = await db
        .update(partnerApplication)
        .set({
          status: input.status,
          convertedPartnerId: input.convertedPartnerId ?? null,
          decidedAt: DECIDED.includes(input.status) ? sql`now()` : null,
          statusReason: input.statusReason ?? null,
        })
        .where(
          input.from === undefined
            ? eq(partnerApplication.id, input.id)
            : and(
                eq(partnerApplication.id, input.id),
                eq(partnerApplication.status, input.from),
              ),
        )
        .returning({ id: partnerApplication.id });
      return updated.length === 1
        ? { ok: true as const }
        : { ok: false as const, reason: "not_found" as const };
    },
  );
}
