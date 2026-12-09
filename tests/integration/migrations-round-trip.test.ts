/**
 * T-01 and T-02 — the full round trip on an empty Postgres 16 (spec 002 AC-4; TASK-022).
 *
 * `pnpm db:migrate` against an empty database creates every table of §5.1 (the Drizzle mirror's
 * set, which `db:check` holds equal to the migrations), every trigger function, both roles and
 * schema `pgboss` (`0012`, TASK-024: its tables and functions, every object `app_owner`'s);
 * `pnpm db:rollback --to 0000` returns it to zero — no table, type, function, trigger, role or
 * schema of ours left, only the runner's own `schema_migrations` — and the pair runs twice more.
 * Both directions go through the real runner (`scripts/db-migrate.ts`).
 *
 * Roles are cluster-wide, so this suite takes the roles lock exclusively: it runs when no other
 * scratch database owns objects through `app_owner` (`support/scratch-db.ts`). Local disposable
 * server only — CI's service container, or a throwaway Postgres 16.
 */
import { resolve } from "node:path";

import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  CUSTOMER_VIEWS,
  PARTNER_VIEWS,
  PUBLIC_VIEWS,
  STAFF_VIEWS,
} from "../../db/rls.ts";
import * as schema from "../../db/schema/index.ts";
import { readMigrations } from "../../scripts/db-migrate.ts";
import { MIGRATIONS_DIR } from "../../scripts/db-migration-set.ts";
import {
  probeLocalServer,
  runner,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

/** The committed migration set, read as the runner reads it. */
const MIGRATIONS_PATH = resolve(import.meta.dirname, "../..", MIGRATIONS_DIR);

const MIRROR_TABLES = Object.values(schema)
  .filter(
    (value) =>
      value !== null &&
      typeof value === "object" &&
      Symbol.for("drizzle:IsDrizzleTable") in value,
  )
  .map((table) => getTableConfig(table as PgTable).name)
  .sort();

/** The column-limited read paths of `0011` (`db/rls.ts`). */
const VIEWS = [
  ...Object.keys(PARTNER_VIEWS),
  ...Object.keys(CUSTOMER_VIEWS),
  // 0024 (TASK-321): the public author view (spec 044 §5.1 item 7).
  ...Object.keys(PUBLIC_VIEWS),
  // 0039 (TASK-439): the two finance views (spec 030b §5.1), staff only.
  ...STAFF_VIEWS,
];

/** Functions the migrations create (trigger functions and `set_updated_at`). */
const FUNCTIONS = [
  // 0031 (TASK-359): admin_order_action is append-only (spec 020a §5.1).
  "admin_order_action_append_only",
  "app_current_partner_ids",
  "app_current_role",
  "app_current_user_id",
  "app_customer_owns",
  "app_customer_owns_order",
  "app_customer_owns_payment",
  "app_customer_owns_recipient",
  "app_is_customer_user",
  "app_is_partner_of",
  "app_is_self",
  "app_is_staff",
  "app_partner_owns_payout",
  // 0022 (TASK-211): the partner's view of its own delivery photo (spec 011 §5.1).
  "app_partner_sees_media",
  "app_partner_sees_order",
  "audit_log_append_only",
  // 0016 (TASK-218): the audit trail and the status-flip guard (spec 012 §5.1).
  "audit_mark_real",
  "audit_mask",
  "audit_mask_columns",
  "audit_record_view",
  "audit_row_change",
  "audit_write",
  // 0024 (TASK-321): the blog's hash, freeze, publish guard, slug lock and author rules (spec 044
  // §5.1 item 5).
  "blog_author_follow_profile",
  "blog_author_guard",
  "blog_post_rehash_drafts",
  "blog_publish_guard",
  "blog_revision_approved",
  "blog_revision_freeze",
  "blog_revision_hash",
  "blog_slug_lock",
  // 0053 (TASK-496): the calendar day guard.
  "country_calendar_day_guard",
  // 0044 (TASK-294): `first_live_at`, `first_active_at` and the price-row guard (spec 012b §5.1
  // item 3).
  "country_first_live_at",
  "country_price_guard",
  "customer_self_update_guard",
  "delivery_proof_asset_check",
  // 0037 (TASK-445): a discount code's shape (spec 047 §5.1).
  "discount_code_shape_check",
  "email_match_key",
  "fulfillment_partner_coverage_country_guard",
  // 0021 (TASK-337): an issued invoice never changes (spec 018 §5.1, AC-16).
  "invoice_immutable",
  "media_asset_delivery_proof_guard",
  "media_asset_partner_application_guard",
  // 0045 (TASK-352): at most N occasion reminders and saved recipients per buyer (spec 018).
  "occasion_reminder_limit",
  "order_assignment_mode_check",
  "order_event_append_only",
  "order_insert_guard",
  // 0035 (TASK-363): the amount a florist accepted is final (spec 030a §5.1).
  "order_line_payout_write_once",
  "order_mode_immutable",
  // 0013 (TASK-245): the reference function `order_reference_idx` reads (spec 010 §14 A2.2).
  "order_reduction_total_check",
  "order_reference",
  "order_status_guard",
  // 0017 (TASK-254): the `AFTER INSERT ON outbox` fan-out to one delivery per target (spec 002
  // §14 A7.7).
  "outbox_delivery_fanout",
  // 0041 (TASK-442): a florist goes active only with a signed agreement, and the register's
  // guard (spec 030b).
  "partner_activation_requires_agreement",
  "partner_application_media_check",
  "partner_contract_guard",
  "partner_coverage_country_check",
  // 0039 (TASK-439): the retention clock of the CRM rows (spec 030b §5.1).
  "partner_offboarded_at",
  // 0039 (TASK-439): a provider balance fact is never changed (spec 030b §5.1, AC-9).
  "payment_balance_txn_immutable",
  // 0052 (TASK-481): no payment for a plan-funded order (spec 049 §5.1).
  "payment_for_plan_order",
  "payout_currency_check",
  // 0035 (TASK-363): the payout lifecycle (spec 030a §5.1).
  "payout_line_frozen",
  "payout_status_guard",
  "payout_total_sync",
  "product_first_active_at",
  // 0019 (TASK-347): the deferred check that a purchase totals its orders (spec 010 §14
  // A-founder-2026-10-22 item 2 A).
  "purchase_total_check",
  // 0026 (TASK-350): an order's refunds never exceed its total, under the payment lock (spec 013
  // §14 A-founder-2026-10-22 item 2).
  "refund_order_ceiling",
  // 0023 (TASK-293): the review ledger (spec 012b §5.1 item 2).
  "review_attestation_append_only",
  "review_blog_revision_current_hash",
  "review_blog_revision_hash",
  // 0029 (TASK-368): a review's stars and words never change (spec 022a §5.1). In `name` (C)
  // order, as the catalogue returns it.
  "review_content_immutable",
  // 0068 (TASK-304): the copy review hash and its write guard on the catalogue's
  // translation tables.
  "review_copy_hash",
  "review_copy_write_guard",
  // 0057 (TASK-302): the build's read of the ledger for repository text (spec 012b §2.9).
  "review_file_heads",
  "review_hash_part",
  "review_product_copy_hash",
  "review_row_is_own",
  "review_subject_hash",
  "review_write_guard",
  // 0045 (TASK-352).
  "saved_recipient_limit",
  "set_updated_at",
  "status_flip_guard",
  // 0052 (TASK-481): the plan's sum, its append-only history and its status guard.
  "store_credit_balance_check",
  "store_credit_immutable",
  "subscription_delivery_sum",
  "subscription_event_append_only",
  "subscription_status_guard",
];

/**
 * Schema `pgboss` as `0012` creates it (pg-boss 12.37.1, schema version 45; TASK-024): its tables
 * — `queue_stats`'s two dated partitions (today and tomorrow, named by date) are counted, not
 * named — and its functions. Every object in it is owned by `app_owner`.
 */
const PGBOSS_TABLES = [
  "bam",
  "instance",
  "job",
  "job_common",
  "job_dependency",
  "queue",
  "queue_stats",
  "schedule",
  "subscription",
  "version",
  "warning",
];
const PGBOSS_FUNCTIONS = [
  "create_queue",
  "delete_queue",
  "job_now",
  "job_table_format",
  "job_table_run",
  "job_table_run_async",
];
const DATED_PARTITION = /^queue_stats_\d{8}$/;

interface Census {
  tables: string[];
  functions: string[];
  triggers: number;
  types: string[];
  roles: string[];
  schemas: string[];
  /** AC-7, from the catalogue: every enum type outside the system schemas, `schema.name`. */
  enums: string[];
  pgboss: {
    tables: string[];
    datedPartitions: number;
    functions: string[];
    /** Owners of the schema and of every relation, function and type in it. */
    owners: string[];
  };
}

describe.skipIf(server.url === undefined)(
  `T-01 / T-02 — migrate, roll back to 0000, twice${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "roundtrip", {
        migrate: false,
        rolesLock: "exclusive",
      });
    }, 600_000);
    afterAll(async () => {
      await scratch.drop();
    });

    async function census(): Promise<Census> {
      const sql = scratch.sql;
      const tables = await sql<{ name: string }[]>`
        SELECT relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm') ORDER BY 1`;
      const functions = await sql<{ name: string }[]>`
        SELECT proname AS name FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' ORDER BY 1`;
      const [triggers] = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM pg_trigger WHERE NOT tgisinternal`;
      const types = await sql<{ name: string }[]>`
        SELECT t.typname AS name FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE n.nspname = 'public' ORDER BY 1`;
      const roles = await sql<{ name: string }[]>`
        SELECT rolname AS name FROM pg_roles
        WHERE rolname IN ('app_owner', 'app_web', 'app_build') ORDER BY 1`;
      const schemas = await sql<{ name: string }[]>`
        SELECT nspname AS name FROM pg_namespace
        WHERE nspname NOT LIKE 'pg\\_%' AND nspname NOT IN ('information_schema', 'public')
        ORDER BY 1`;
      const pgbossTables = (
        await sql<{ name: string }[]>`
          SELECT relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'pgboss' AND c.relkind IN ('r', 'p', 'v', 'm') ORDER BY 1`
      ).map((r) => r.name);
      const pgbossFunctions = await sql<{ name: string }[]>`
        SELECT proname AS name FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'pgboss' ORDER BY 1`;
      const owners = await sql<{ owner: string }[]>`
        SELECT DISTINCT owner FROM (
          SELECT pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname = 'pgboss'
          UNION ALL
          SELECT pg_get_userbyid(c.relowner) FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'pgboss'
          UNION ALL
          SELECT pg_get_userbyid(p.proowner) FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'pgboss'
          UNION ALL
          SELECT pg_get_userbyid(t.typowner) FROM pg_type t
            JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = 'pgboss'
        ) o ORDER BY 1`;
      const enums = await sql<{ name: string }[]>`
        SELECT n.nspname || '.' || t.typname AS name FROM pg_type t
        JOIN pg_namespace n ON n.oid = t.typnamespace
        WHERE t.typtype = 'e' AND n.nspname NOT IN ('pg_catalog', 'information_schema')
          AND n.nspname NOT LIKE 'pg\\_%'
        ORDER BY 1`;
      return {
        tables: tables.map((r) => r.name),
        enums: enums.map((r) => r.name),
        functions: functions.map((r) => r.name),
        triggers: triggers?.n ?? -1,
        types: types.map((r) => r.name),
        roles: roles.map((r) => r.name),
        schemas: schemas.map((r) => r.name),
        pgboss: {
          tables: pgbossTables.filter((name) => !DATED_PARTITION.test(name)),
          datedPartitions: pgbossTables.filter((name) =>
            DATED_PARTITION.test(name),
          ).length,
          functions: pgbossFunctions.map((r) => r.name),
          owners: owners.map((r) => r.owner),
        },
      };
    }

    const EMPTY: Census = {
      tables: ["schema_migrations"],
      functions: [],
      triggers: 0,
      types: ["_schema_migrations", "schema_migrations"],
      roles: [],
      schemas: [],
      enums: [],
      pgboss: { tables: [], datedPartitions: 0, functions: [], owners: [] },
    };

    it("AC-4: migrate creates every table of §5.1, the functions and both roles; rollback to 0000 leaves nothing; three times", async () => {
      const rounds: { up: Census; down: Census }[] = [];
      for (let round = 0; round < 3; round += 1) {
        await runner(scratch.url);
        const up = await census();
        await runner(scratch.url, ["--down", "--to", "0000"]);
        const down = await census();
        rounds.push({ up, down });
      }
      for (const { up, down } of rounds) {
        expect(up.tables).toEqual(
          [...MIRROR_TABLES, ...VIEWS, "schema_migrations"].sort(),
        );
        expect(up.functions).toEqual(FUNCTIONS);
        // 0018 (TASK-292): the build's read-only role (spec 012b §5.1 item 1).
        expect(up.roles).toEqual(["app_build", "app_owner", "app_web"]);
        expect(up.triggers).toBeGreaterThan(0);
        // 0012 (TASK-024): schema pgboss, all of it app_owner's.
        expect(up.schemas).toEqual(["pgboss"]);
        expect(up.pgboss.tables).toEqual(PGBOSS_TABLES);
        expect(up.pgboss.datedPartitions).toBe(2);
        expect(up.pgboss.functions).toEqual(PGBOSS_FUNCTIONS);
        expect(up.pgboss.owners).toEqual(["app_owner"]);
        // AC-7 on the catalogue, run here because this suite runs on every local server and in
        // CI (breaker hole 5, PR 224): pg-boss's own enum and nothing else — an enum created in
        // `pgboss` and moved into `public` shows up as `public.…`.
        expect(up.enums).toEqual(["pgboss.job_state"]);
        expect(down).toEqual(EMPTY);
      }
      // And forward once more: the pair is re-runnable from a rolled-back database.
      await runner(scratch.url);
      expect((await census()).tables).toHaveLength(
        MIRROR_TABLES.length + VIEWS.length + 1,
      );
      // End to end (TASK-558): every committed migration is recorded, the newest included. A
      // file that sets `app_owner` and never resets it fails the runner's own bookkeeping insert.
      const recorded = await scratch.sql<{ version: string }[]>`
        SELECT version FROM public.schema_migrations ORDER BY version`;
      expect(recorded.map((row) => row.version)).toEqual(
        readMigrations(MIGRATIONS_PATH).map((migration) => migration.version),
      );
      // AC-7, the extension half, on the catalogue of a fully migrated database: none created.
      const extensions = await scratch.sql<{ name: string }[]>`
        SELECT extname AS name FROM pg_extension ORDER BY 1`;
      expect(extensions.map((r) => r.name)).toEqual(["plpgsql"]);
    }, 600_000);
  },
);
