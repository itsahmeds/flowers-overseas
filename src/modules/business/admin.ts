/**
 * The enquiries in admin: the list, one enquiry, its status moves and the nav count (spec 048 §2
 * "Admin", §5.2 `listBusinessEnquiries`, `getBusinessEnquiry`, `setBusinessEnquiryStatus`; AC-15,
 * AC-16; TASK-479).
 *
 * Every read and write runs in one admin transaction carrying its audit action. A status move is
 * recorded by spec 012's `audit_row_change()` trigger, with the personal columns masked
 * (`0054_business_enquiry`); opening the detail is recorded by the page through `logAdminRead`
 * (`business_enquiry.viewed`). The list row carries no email and no phone.
 *
 * The moves (§2, §5.2): `new → contacted`, `contacted → won | lost`, `lost → contacted` (they came
 * back), `spam → new` (a mistake), and any status `→ spam`. `lost` and `spam` need a reason.
 * Anything else is `BUSINESS_ENQUIRY_STATUS_ILLEGAL` and writes nothing.
 */
import { and, arrayContains, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { BUSINESS_ENQUIRY } from "@/config/business";
import type { AdminContextInput, DbActor, DbTransaction } from "@/lib/db";

import { businessEnquiry } from "../../../db/schema/business";
import { auditLog } from "../../../db/schema/ops";

import {
  type BusinessEnquiryStatus,
  BusinessEnquiryStatusSchema,
} from "./schemas.ts";

/** The audit actions these transactions carry. */
export const BUSINESS_ADMIN_ACTIONS = Object.freeze({
  list: "business_enquiry.list",
  read: "business_enquiry.read",
  status: (status: BusinessEnquiryStatus) =>
    `business_enquiry.status.${status}` as const,
});

/** Runs `fn` in one admin transaction carrying `context.action`. */
export type BusinessAdminRunner = <T>(
  context: AdminContextInput,
  fn: (db: DbTransaction) => Promise<T>,
) => Promise<T>;

export const businessAdminRunner: BusinessAdminRunner = async (context, fn) => {
  const { withAdminContext } = await import("@/lib/db");
  return withAdminContext(context, fn);
};

/** The legal moves, as data (§2, §5.2). */
const MOVES: Readonly<
  Record<BusinessEnquiryStatus, readonly BusinessEnquiryStatus[]>
> = {
  new: ["contacted", "spam"],
  contacted: ["won", "lost", "spam"],
  won: ["spam"],
  lost: ["contacted", "spam"],
  spam: ["new"],
};

/** The statuses that need a reason. */
const NEEDS_REASON: readonly BusinessEnquiryStatus[] = ["lost", "spam"];

/** Whether `from → to` is a legal move. */
export function isLegalMove(
  from: BusinessEnquiryStatus,
  to: BusinessEnquiryStatus,
): boolean {
  return MOVES[from].includes(to);
}

/** The moves the detail page offers from `status`. */
export function nextStatuses(
  status: BusinessEnquiryStatus,
): readonly BusinessEnquiryStatus[] {
  return MOVES[status];
}

/** Whether moving to `status` needs a reason. */
export function needsReason(status: BusinessEnquiryStatus): boolean {
  return NEEDS_REASON.includes(status);
}

/** One row of the list: no email, no phone (AC-15). */
export const AdminBusinessEnquiryListItemSchema = z
  .object({
    id: z.uuid(),
    createdAt: z.date(),
    companyName: z.string(),
    volumeBand: z.string(),
    destinationCountries: z.array(z.string()),
    status: BusinessEnquiryStatusSchema,
  })
  .strict();
export type AdminBusinessEnquiryListItem = z.infer<
  typeof AdminBusinessEnquiryListItemSchema
>;

/** The list's query string: every key optional, a value that does not parse is dropped. */
export const BusinessEnquiryFilterSchema = z.object({
  status: BusinessEnquiryStatusSchema.optional().catch(undefined),
  destination: z
    .string()
    .regex(/^(?:[A-Z]{2}|other)$/u)
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});
export type BusinessEnquiryFilter = z.output<
  typeof BusinessEnquiryFilterSchema
>;

export interface BusinessEnquiryPage {
  readonly items: readonly AdminBusinessEnquiryListItem[];
  /** True when a further page exists. */
  readonly more: boolean;
}

export async function listBusinessEnquiries(
  actor: DbActor,
  filter: BusinessEnquiryFilter,
  run: BusinessAdminRunner = businessAdminRunner,
): Promise<BusinessEnquiryPage> {
  const size = BUSINESS_ENQUIRY.adminPageSize;
  return run({ ...actor, action: BUSINESS_ADMIN_ACTIONS.list }, async (db) => {
    const rows = await db
      .select({
        id: businessEnquiry.id,
        createdAt: businessEnquiry.createdAt,
        companyName: businessEnquiry.companyName,
        volumeBand: businessEnquiry.volumeBand,
        destinationCountries: businessEnquiry.destinationCountries,
        status: businessEnquiry.status,
      })
      .from(businessEnquiry)
      .where(
        and(
          filter.status === undefined
            ? undefined
            : eq(businessEnquiry.status, filter.status),
          filter.destination === undefined
            ? undefined
            : arrayContains(businessEnquiry.destinationCountries, [
                filter.destination,
              ]),
        ),
      )
      .orderBy(desc(businessEnquiry.createdAt), desc(businessEnquiry.id))
      .limit(size + 1)
      .offset((filter.page - 1) * size);
    return {
      items: rows
        .slice(0, size)
        .map((row) => AdminBusinessEnquiryListItemSchema.parse(row)),
      more: rows.length > size,
    };
  });
}

/** How many enquiries wait for a first answer: the nav item's count. */
export async function countNewBusinessEnquiries(
  actor: DbActor,
  run: BusinessAdminRunner = businessAdminRunner,
): Promise<number> {
  return run({ ...actor, action: BUSINESS_ADMIN_ACTIONS.list }, async (db) => {
    const [row] = await db
      .select({ n: count() })
      .from(businessEnquiry)
      .where(eq(businessEnquiry.status, "new"));
    return row?.n ?? 0;
  });
}

/** One enquiry, every field, and its status moves, oldest first. */
export interface AdminBusinessEnquiry {
  readonly id: string;
  readonly localeCode: string;
  readonly companyName: string;
  readonly contactName: string;
  readonly email: string;
  readonly phone: string | null;
  readonly companyCountry: string;
  readonly destinationCountries: readonly string[];
  readonly volumeBand: string;
  readonly needs: readonly string[];
  readonly firstDate: string | null;
  readonly message: string | null;
  readonly status: BusinessEnquiryStatus;
  readonly statusReason: string | null;
  readonly privacyNoticeVersion: string;
  readonly createdAt: Date;
  readonly history: readonly {
    readonly status: BusinessEnquiryStatus;
    readonly at: Date;
    readonly actor: string;
  }[];
}

export async function getBusinessEnquiry(
  actor: DbActor,
  id: string,
  run: BusinessAdminRunner = businessAdminRunner,
): Promise<AdminBusinessEnquiry | undefined> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return undefined;
  return run({ ...actor, action: BUSINESS_ADMIN_ACTIONS.read }, async (db) => {
    const [row] = await db
      .select()
      .from(businessEnquiry)
      .where(eq(businessEnquiry.id, parsed.data));
    if (row === undefined) return undefined;
    const moves = await db
      .select({
        action: auditLog.action,
        at: auditLog.at,
        actor: auditLog.actorLabel,
      })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.entityTable, "business_enquiry"),
          eq(auditLog.entityId, parsed.data),
          sql`${auditLog.action} LIKE 'business_enquiry.status.%'`,
        ),
      )
      .orderBy(auditLog.at);
    return {
      id: row.id,
      localeCode: row.localeCode,
      companyName: row.companyName,
      contactName: row.contactName,
      email: row.email,
      phone: row.phone,
      companyCountry: row.companyCountry,
      destinationCountries: row.destinationCountries,
      volumeBand: row.volumeBand,
      needs: row.needs,
      firstDate: row.firstDate,
      message: row.message,
      status: row.status,
      statusReason: row.statusReason,
      privacyNoticeVersion: row.privacyNoticeVersion,
      createdAt: row.createdAt,
      history: moves.map((move) => ({
        status: BusinessEnquiryStatusSchema.parse(
          move.action.split(".").at(-1),
        ),
        at: move.at,
        actor: move.actor,
      })),
    };
  });
}

const StatusMoveSchema = z
  .object({
    id: z.uuid(),
    status: BusinessEnquiryStatusSchema,
    reason: z
      .string()
      .transform((value) => value.normalize("NFC").trim())
      .pipe(z.string().max(500))
      .optional(),
  })
  .strict();

export type StatusMoveResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code:
        | "BUSINESS_ENQUIRY_STATUS_ILLEGAL"
        | "BUSINESS_ENQUIRY_REASON_REQUIRED"
        | "BUSINESS_ENQUIRY_NOT_FOUND"
        | "BUSINESS_ENQUIRY_INVALID";
    };

export async function setBusinessEnquiryStatus(
  actor: DbActor,
  input: {
    readonly id: string;
    readonly status: string;
    readonly reason?: string;
  },
  run: BusinessAdminRunner = businessAdminRunner,
): Promise<StatusMoveResult> {
  const parsed = StatusMoveSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "BUSINESS_ENQUIRY_INVALID" };
  const { id, status } = parsed.data;
  const reason = parsed.data.reason === "" ? undefined : parsed.data.reason;
  if (needsReason(status) && reason === undefined) {
    return { ok: false, code: "BUSINESS_ENQUIRY_REASON_REQUIRED" };
  }
  return run(
    { ...actor, action: BUSINESS_ADMIN_ACTIONS.status(status) },
    async (db): Promise<StatusMoveResult> => {
      const [current] = await db
        .select({ status: businessEnquiry.status })
        .from(businessEnquiry)
        .where(eq(businessEnquiry.id, id))
        .for("update");
      if (current === undefined) {
        return { ok: false, code: "BUSINESS_ENQUIRY_NOT_FOUND" };
      }
      if (!isLegalMove(current.status, status)) {
        return { ok: false, code: "BUSINESS_ENQUIRY_STATUS_ILLEGAL" };
      }
      await db
        .update(businessEnquiry)
        .set({
          status,
          statusReason: needsReason(status) ? (reason ?? null) : null,
        })
        .where(eq(businessEnquiry.id, id));
      return { ok: true };
    },
  );
}
