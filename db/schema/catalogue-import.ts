/**
 * `catalogue_import` (spec 012b §14.9; migration `0063_catalogue_import.sql`; TASK-319).
 *
 * The typed mirror of the hand-written migration: one bulk upload, its preview counts and plan
 * hash, and `payload`, the normalised cell text per row (never the file, never its name), which
 * `retention.sweep` sets to null 24 hours after `created_at`. RLS (staff only), the retention row
 * and the audit trigger (with `payload` masked) are the migration's; `db/rls.ts` lists the table
 * under `STAFF_ONLY_TABLES`.
 */
import { sql } from "drizzle-orm";
import {
  char,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth.ts";

export const catalogueImportFormats = ["csv", "xlsx"] as const;
export const catalogueImportStatuses = [
  "previewed",
  "applied",
  "expired",
] as const;

export const catalogueImport = pgTable(
  "catalogue_import",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdBy: uuid("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    format: text("format", { enum: catalogueImportFormats }).notNull(),
    fileSha256: char("file_sha256", { length: 64 }).notNull(),
    byteSize: integer("byte_size").notNull(),
    rowCount: integer("row_count").notNull(),
    skuCount: integer("sku_count").notNull(),
    createCount: integer("create_count").notNull(),
    updateCount: integer("update_count").notNull(),
    skipCount: integer("skip_count").notNull(),
    errorCount: integer("error_count").notNull(),
    warningCount: integer("warning_count").notNull(),
    planHash: char("plan_hash", { length: 64 }).notNull(),
    payload: jsonb("payload"),
    overrideReasons: jsonb("override_reasons"),
    status: text("status", { enum: catalogueImportStatuses })
      .notNull()
      .default("previewed"),
    appliedBy: uuid("applied_by"),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    applyRequestId: text("apply_request_id"),
  },
  (table) => [
    foreignKey({
      name: "catalogue_import_created_by_users_id_fk",
      columns: [table.createdBy],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "catalogue_import_applied_by_users_id_fk",
      columns: [table.appliedBy],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    check(
      "catalogue_import_format_check",
      sql`${table.format} in ('csv', 'xlsx')`,
    ),
    check(
      "catalogue_import_file_sha256_check",
      sql`${table.fileSha256} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "catalogue_import_plan_hash_check",
      sql`${table.planHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check("catalogue_import_byte_size_check", sql`${table.byteSize} > 0`),
    check(
      "catalogue_import_counts_check",
      sql`${table.rowCount} >= 0 and ${table.skuCount} >= 0 and ${table.createCount} >= 0 and ${table.updateCount} >= 0 and ${table.skipCount} >= 0 and ${table.errorCount} >= 0 and ${table.warningCount} >= 0 and ${table.createCount} + ${table.updateCount} + ${table.skipCount} + ${table.errorCount} = ${table.rowCount}`,
    ),
    check(
      "catalogue_import_status_check",
      sql`${table.status} in ('previewed', 'applied', 'expired')`,
    ),
    check(
      "catalogue_import_applied_check",
      sql`(${table.status} = 'applied') = (${table.appliedAt} is not null)`,
    ),
    index("catalogue_import_created_by_created_at_idx").on(
      table.createdBy,
      table.createdAt.desc(),
    ),
  ],
);
