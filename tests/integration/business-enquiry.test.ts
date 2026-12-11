/**
 * The business enquiry against a migrated scratch database (spec 048 §5.1, §5.2, §9; TASK-479):
 * T-08's integration half (one `business_enquiry` row with every submitted column, written under
 * the **public** role with no `RETURNING`), T-17 (RLS: the public role inserts and reads nothing; a
 * florist sees nothing; staff read), T-16 (the status moves: the audit row written by the trigger,
 * masked; the reason; an illegal move; the `viewed` row), T-18 (the retention sweep at 366 and 364
 * days) and T-19 (`0055` up, down, up).
 *
 * Runs on a disposable local Postgres only (`support/scratch-db.ts`); skips with the reason when
 * none answers.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runRetentionSweep } from "../../src/jobs/retention.ts";
import { logAdminRead } from "../../src/modules/admin/audit.ts";
import {
  type BusinessAdminRunner,
  getBusinessEnquiry,
  listBusinessEnquiries,
  setBusinessEnquiryStatus,
} from "../../src/modules/business/admin.ts";
import {
  type PublicRunner,
  dbBusinessEnquirySink,
} from "../../src/modules/business/sink.ts";
import type { BusinessEnquiry } from "../../src/modules/business/submit.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import {
  asApp,
  pgFailure,
  probeLocalServer,
  reinserted,
  runner,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

const server = await probeLocalServer();

/**
 * The migrate walk's budget (TASK-645, INT-3). The migrate round trip below runs the real migration runner two runs (down to 0051, up). Each run is a child process
 * that first waits for the runner lock behind any other file's migrate, so its time is mostly the
 * queue: 1 847 ms at most when green on the shared CI runner (seven runs), and past Vitest's 5 000 ms
 * default on a busy one (`referrals-credit-cap`, run 48658066370, 1.2 s on every other run). The
 * walk is the assertion, so it keeps its size and gets a budget that fits it: 120 s, the runner's
 * own limit for one child (`tests/integration/support/scratch-db.ts`), so a hung run or a lock
 * that never frees still fails here rather than at the job's timeout.
 */
const MIGRATE_WALK_TIMEOUT_MS = 120_000;
const DAY = 86_400_000;
const NOW = new Date("2026-12-01T12:00:00.000Z");
const NOTICE = "business-notice-0123456789abcdef";

function enquiry(overrides: Partial<BusinessEnquiry> = {}): BusinessEnquiry {
  return {
    companyName: "Acme Gifts Ltd",
    contactName: "Ola Testowa",
    email: "ola@example.test",
    phone: "+44 20 7946 0000",
    companyCountry: "GB",
    destinations: ["PL", "other"],
    volumeBand: "11-50",
    needs: ["employees", "clients"],
    firstDate: "2027-03-08",
    message: "Women's Day for our team.",
    locale: "en",
    privacyNoticeVersion: NOTICE,
    status: "new",
    statusReason: null,
    ...overrides,
  };
}

describe.skipIf(server.url === undefined)(
  `business enquiries${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let publicRun: PublicRunner;
    let adminRun: BusinessAdminRunner;
    const adminId = randomUUID();
    const actor = { userId: adminId, requestId: "it-business" };

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "business");
      await scratch.sql`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English') ON CONFLICT DO NOTHING`;
      await scratch.sql`INSERT INTO users (id, email) VALUES (${adminId}, 'founder@example.test')`;
      publicRun = (fn) =>
        scratch.sql.begin(async (tx) => {
          await asApp(tx, { role: "public" });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never;
      adminRun = (context, fn) =>
        scratch.sql.begin(async (tx) => {
          await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
          await asApp(tx, {
            role: "admin",
            ...(context.userId === undefined ? {} : { userId: context.userId }),
          });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never;
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-08: the public role stores exactly one row with every column, and reads nothing back", async () => {
      const id = await dbBusinessEnquirySink(publicRun).accept(enquiry());
      const rows = await scratch.sql<Record<string, unknown>[]>`
        SELECT id, locale_code, company_name, contact_name, email, phone, company_country,
               destination_countries, volume_band, needs, first_date::text AS first_date,
               message, status, status_reason, privacy_notice_version
        FROM business_enquiry`;
      expect(rows).toEqual([
        {
          id,
          locale_code: "en",
          company_name: "Acme Gifts Ltd",
          contact_name: "Ola Testowa",
          email: "ola@example.test",
          phone: "+44 20 7946 0000",
          company_country: "GB",
          destination_countries: ["PL", "other"],
          volume_band: "11-50",
          needs: ["employees", "clients"],
          first_date: "2027-03-08",
          message: "Women's Day for our team.",
          status: "new",
          status_reason: null,
          privacy_notice_version: NOTICE,
        },
      ]);
      const seen = await publicRun(async (db) =>
        db.execute("SELECT count(*)::int AS n FROM business_enquiry"),
      );
      expect(seen).toEqual([{ n: 0 }]);
      await scratch.sql`DELETE FROM business_enquiry`;
    });

    it("T-17: public may insert only `new` or `spam`/links; a florist sees nothing; staff read", async () => {
      await dbBusinessEnquirySink(publicRun).accept(enquiry());
      await scratch.sql.begin(async (tx) => {
        await asApp(tx, { role: "public" });
        const won = await pgFailure(
          tx,
          (sp) =>
            sp`INSERT INTO business_enquiry (locale_code, company_name, contact_name, email,
                 company_country, destination_countries, volume_band, status,
                 privacy_notice_version)
               VALUES ('en', 'A', 'B', 'c@example.test', 'GB', ARRAY['PL'], '1-10', 'won', 'v')`,
        );
        expect(won.code).toBe("42501");
        const update = await tx`UPDATE business_enquiry SET status = 'won'`;
        expect(update.count).toBe(0);
        const removed = await tx`DELETE FROM business_enquiry`;
        expect(removed.count).toBe(0);
      });
      const partnerSees = await scratch.sql.begin(async (tx) => {
        await asApp(tx, { role: "partner", partnerIds: [randomUUID()] });
        return tx<
          { n: number }[]
        >`SELECT count(*)::int AS n FROM business_enquiry`;
      });
      expect(partnerSees).toEqual([{ n: 0 }]);
      const listed = await listBusinessEnquiries(actor, { page: 1 }, adminRun);
      expect(listed.items.map((item) => item.companyName)).toEqual([
        "Acme Gifts Ltd",
      ]);
      await scratch.sql`DELETE FROM business_enquiry`;
    });

    it("T-16: a legal move writes one masked audit row; lost needs a reason; an illegal move is refused; a view is logged", async () => {
      const id = await dbBusinessEnquirySink(publicRun).accept(enquiry());

      expect(
        await setBusinessEnquiryStatus(actor, { id, status: "won" }, adminRun),
      ).toEqual({ ok: false, code: "BUSINESS_ENQUIRY_STATUS_ILLEGAL" });
      expect(
        await setBusinessEnquiryStatus(
          actor,
          { id, status: "contacted" },
          adminRun,
        ),
      ).toEqual({ ok: true });
      expect(
        await setBusinessEnquiryStatus(
          actor,
          { id, status: "lost", reason: " " },
          adminRun,
        ),
      ).toEqual({ ok: false, code: "BUSINESS_ENQUIRY_REASON_REQUIRED" });
      expect(
        await setBusinessEnquiryStatus(
          actor,
          { id, status: "lost", reason: "Went elsewhere" },
          adminRun,
        ),
      ).toEqual({ ok: true });

      const [row] = await scratch.sql<{ status: string; reason: string }[]>`
        SELECT status, status_reason AS reason FROM business_enquiry WHERE id = ${id}`;
      expect(row).toEqual({ status: "lost", reason: "Went elsewhere" });

      const audit = await scratch.sql<
        { action: string; after: Record<string, unknown> }[]
      >`
        SELECT action, after FROM audit_log
        WHERE entity_table = 'business_enquiry' AND entity_id = ${id} ORDER BY at, id`;
      expect(audit.map((entry) => entry.action)).toEqual([
        "business_enquiry.status.contacted",
        "business_enquiry.status.lost",
      ]);
      // An UPDATE logs only the changed columns; the reason is personal text, so it is masked.
      expect(audit[0]?.after["status"]).toBe("contacted");
      expect(audit[1]?.after["status"]).toBe("lost");
      expect(audit[1]?.after["status_reason"]).toBe("[masked]");
      expect(JSON.stringify(audit)).not.toContain("Went elsewhere");

      const read = await getBusinessEnquiry(actor, id, adminRun);
      expect(read?.history.map((move) => move.status)).toEqual([
        "contacted",
        "lost",
      ]);

      await logAdminRead(actor, "business_enquiry", id, adminRun);
      const viewed = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM audit_log
        WHERE action = 'business_enquiry.viewed' AND entity_id = ${id}`;
      expect(viewed).toEqual([{ n: 1 }]);
      await scratch.sql`DELETE FROM business_enquiry`;
    });

    it("T-18: the sweep deletes an enquiry untouched for 366 days and keeps one at 364", async () => {
      const oldId = await dbBusinessEnquirySink(publicRun).accept(enquiry());
      const recentId = await dbBusinessEnquirySink(publicRun).accept(
        enquiry({ companyName: "Recent Ltd" }),
      );
      // `set_updated_at` stamps every UPDATE with `now()`; an INSERT keeps the value it is given.
      await reinserted(scratch.sql, "business_enquiry", oldId, {
        updated_at: new Date(NOW.getTime() - 366 * DAY).toISOString(),
      });
      await reinserted(scratch.sql, "business_enquiry", recentId, {
        updated_at: new Date(NOW.getTime() - 364 * DAY).toISOString(),
      });

      const result = await scratch.sql.begin(async (tx) => {
        await asApp(tx, { role: "system" });
        return runRetentionSweep(runnerOf(tx), { now: NOW, dryRun: false });
      });
      expect(
        result.policies.find((policy) => policy.key === "business_enquiry"),
      ).toEqual({
        key: "business_enquiry",
        status: "applied",
        counts: { business_enquiry: 1 },
        skipped: {},
      });
      const left = await scratch.sql<
        { id: string }[]
      >`SELECT id FROM business_enquiry`;
      expect(left).toEqual([{ id: recentId }]);
      await scratch.sql`DELETE FROM business_enquiry`;
    });

    it(
      "T-19: 0055 down drops the table, the flag and the policy; up restores them",
      { timeout: MIGRATE_WALK_TIMEOUT_MS },
      async () => {
        const present = async () => {
          const [state] = await scratch.sql<
            { table: string | null; flags: number; policies: number }[]
          >`
          SELECT to_regclass('public.business_enquiry')::text AS table,
                 (SELECT count(*)::int FROM feature_flag WHERE key = 'business.enquiry_form') AS flags,
                 (SELECT count(*)::int FROM retention_policy WHERE key = 'business_enquiry') AS policies`;
          return state;
        };
        expect(await present()).toEqual({
          table: "business_enquiry",
          flags: 1,
          policies: 1,
        });
        await runner(scratch.url, ["--down", "--to", "0051"]);
        expect(await present()).toEqual({ table: null, flags: 0, policies: 0 });
        await runner(scratch.url);
        expect(await present()).toEqual({
          table: "business_enquiry",
          flags: 1,
          policies: 1,
        });
        const [flag] = await scratch.sql<{ on: boolean }[]>`
        SELECT enabled_default AS on FROM feature_flag WHERE key = 'business.enquiry_form'`;
        expect(flag?.on).toBe(false);
      },
    );
  },
);
