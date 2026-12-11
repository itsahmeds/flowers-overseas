/**
 * Migration `0009` as a database holds it (spec 002 §5.1 "`notifications`" and "platform / ops",
 * §8, §12; spec 010 §5.1 A; TASK-021): the seeded flags and retention rows read back, and the
 * constraints that make the outbox idempotent, a flag scope well-formed and the usage probe
 * one-row-per-day refusing what they exist to refuse. Rolled back; scratch database only.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  LINK_OVERLAY_FLAGS,
  LOCALE_OVERLAY_FLAGS,
  overlayFileValue,
} from "../../src/config/feature-flags.ts";
import { insertPlacedOrder } from "../fixtures/order-state.ts";
import { orderParents } from "./support/rows.ts";
import {
  pgFailure,
  probeLocalServer,
  rolledBack,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

describe.skipIf(server.url === undefined)(
  `migration 0009 applied — notifications and ops${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "ops");
    }, 300_000);
    afterAll(async () => {
      await scratch.drop();
    });

    it("§12: checkout.demo_guard and spec 016's two rollback switches are on; checkout.open has its PL scope row, off", async () => {
      const on = await scratch.sql<{ key: string }[]>`
        SELECT key FROM feature_flag WHERE enabled_default ORDER BY key`;
      // Spec 016 §5.1 (`0030`, TASK-327): `notifications.email` and `routing.auto`, default on.
      // Every registered flag's seed is held one by one in `flags.test.ts`; here, the on set:
      // the authored switches later migrations seed on, and `0068`'s locale and link switches
      // that mirror a file value of true (TASK-434 caught the list up).
      const overlaysOn = [...LOCALE_OVERLAY_FLAGS, ...LINK_OVERLAY_FLAGS]
        .map((flag) => flag.key)
        .filter((key) => overlayFileValue(key) === true);
      expect(on.map((row) => row.key)).toEqual(
        [
          "catalogue.placeholder_window",
          "checkout.demo_guard",
          "notifications.email",
          "payments.balance_fetch",
          "payouts.accrue",
          "ranking.margin_preference",
          "risk.gate",
          "routing.auto",
          "subscriptions.materialise",
          ...overlaysOn,
        ].sort(),
      );
      const [count] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM feature_flag`;
      // The 75 registered flags (`0069` seeds `link.account`, TASK-555) and ten rows no reader
      // asks for: 0009's eight `corridor.*`, its `payments.mollie`, and `0068`'s `locale.en`, the
      // x-default locale's row; and `0073`'s 21 `link.corridor-*` rows of spec 051's destinations.
      expect(count?.n).toBe(106);
      const scopes = await scratch.sql`
        SELECT flag_key, scope, scope_ref, enabled FROM feature_flag_scope ORDER BY flag_key`;
      expect([...scopes]).toEqual([
        {
          flag_key: "checkout.open",
          scope: "country",
          scope_ref: "PL",
          enabled: false,
        },
        {
          flag_key: "invoice.issue",
          scope: "country",
          scope_ref: "PL",
          enabled: false,
        },
      ]);
    });

    it("§8: retention_policy carries every row the migrations seed, each with a basis and a legal note (spec 010 §14 A-founder-2026-10-22 item 2 C: 30 days and checkout_draft_personal; spec 011 §8's three in 0022; spec 012b's review_attestation in 0023; spec 020a's admin_order_action in 0031)", async () => {
      const rows = await scratch.sql<
        { key: string; retention_days: number | null; action: string }[]
      >`SELECT key, retention_days, action FROM retention_policy ORDER BY key`;
      // Fourteen through 0031; the later rows are each set by their own migration and listed in
      // the RoPA (TASK-434 caught the list up through 0068). `occasion_reminder` has no period.
      expect(
        rows.map((r) => `${r.key}:${String(r.retention_days)}:${r.action}`),
      ).toEqual([
        "admin_order_action:1095:delete",
        "audit_log:1095:delete",
        "auth_email_send:7:delete",
        "auth_pending_link:1:delete",
        "auth_session:1:delete",
        "auth_verification_token:1:delete",
        "basket_reminder:395:delete",
        "basket_reminder_tokens:60:pseudonymise",
        "business_enquiry:365:delete",
        "buyer_account_inactive:730:pseudonymise",
        "buyer_email_claim:1:delete",
        "buyer_personal:1095:pseudonymise",
        "card_fingerprint_hmac:395:pseudonymise",
        "catalogue_import_payload:1:pseudonymise",
        "checkout_draft:30:delete",
        "checkout_draft_personal:1:pseudonymise",
        "consent_records:1825:delete",
        "delivery_photo:730:delete",
        "demo_order_personal:1:pseudonymise",
        "email_suppression:1825:delete",
        "fraud_signals:365:delete",
        "invoice_archive:3650:keep",
        "merchant_feed_check:90:delete",
        "occasion_reminder:null:keep",
        "ops_alert:365:delete",
        "order_analytics_ga_ids:60:pseudonymise",
        "partner_application:365:delete",
        "partner_contact_log:730:delete",
        "partner_contract:3650:delete",
        "partner_note:730:delete",
        "payment_balance_txn:3650:keep",
        "privacy_export:7:delete",
        "privacy_request:1095:delete",
        "recipient_contact:90:pseudonymise",
        "referral_chain:1095:delete",
        "review_attestation:1095:pseudonymise",
        "risk_assessment:365:delete",
        "risk_blocklist:365:delete",
        "risk_identity_email_card:365:delete",
        "risk_identity_recipient_address:90:delete",
        "risk_pause:30:delete",
        "risk_review:365:delete",
        "saved_recipient:730:delete",
        "search_day_total:400:delete",
        "search_query_daily:90:delete",
        "subscription_recipient:90:pseudonymise",
        "subscription_unpaid:7:pseudonymise",
        "waitlist_confirmed:730:delete",
        "waitlist_notified:30:delete",
        "waitlist_unconfirmed:7:delete",
      ]);
    });

    it("refuses what its constraints exist to refuse", async () => {
      const refused = await rolledBack(scratch.sql, async (tx) => {
        const orderId = await insertPlacedOrder(tx, await orderParents(tx));
        const eventId = "00000000-0000-4000-8000-000000000001";
        await tx`INSERT INTO outbox (event_id, order_id, targets, payload, payload_version)
                 VALUES (${eventId}, ${orderId}, '{crm}', '{}', 1)`;
        const out: Record<string, string | undefined> = {};
        out.duplicateEvent = (
          await pgFailure(
            tx,
            (
              sp,
            ) => sp`INSERT INTO outbox (event_id, targets, payload, payload_version)
                       VALUES (${eventId}, '{crm}', '{}', 1)`,
          )
        ).constraint;
        out.noTarget = (
          await pgFailure(
            tx,
            (
              sp,
            ) => sp`INSERT INTO outbox (event_id, targets, payload, payload_version)
                       VALUES (gen_random_uuid(), '{}', '{}', 1)`,
          )
        ).constraint;
        out.badScope = (
          await pgFailure(
            tx,
            (
              sp,
            ) => sp`INSERT INTO feature_flag_scope (flag_key, scope, scope_ref, enabled)
                       VALUES ('checkout.open', 'country', 'Poland', true)`,
          )
        ).constraint;
        out.unknownFlag = (
          await pgFailure(
            tx,
            (
              sp,
            ) => sp`INSERT INTO feature_flag_scope (flag_key, scope, scope_ref, enabled)
                       VALUES ('checkout.nope', 'global', '*', true)`,
          )
        ).constraint;
        await tx`INSERT INTO db_usage_sample (captured_at, period_start, compute_seconds_used,
                   compute_seconds_cap, storage_bytes, source)
                 VALUES ('2026-10-12T01:00:00Z', '2026-10-01', 45000, 690840, 1024, 'neon_api')`;
        out.secondSampleSameDay = (
          await pgFailure(
            tx,
            (
              sp,
            ) => sp`INSERT INTO db_usage_sample (captured_at, period_start, compute_seconds_used,
                         compute_seconds_cap, storage_bytes, source)
                       VALUES ('2026-10-12T23:00:00Z', '2026-10-01', 46800, 690840, 1024, 'neon_api')`,
          )
        ).constraint;
        await tx`INSERT INTO db_usage_sample (captured_at, period_start, compute_seconds_used,
                   compute_seconds_cap, storage_bytes, source)
                 VALUES ('2026-10-13T00:30:00Z', '2026-10-01', 46800, 690840, 1024, 'neon_api')`;
        out.auditWithoutChange = (
          await pgFailure(
            tx,
            (
              sp,
            ) => sp`INSERT INTO audit_log (actor_label, action, entity_table, entity_id, request_id)
                       VALUES ('founder', 'country.status_changed', 'country', 'PL', 'req-1')`,
          )
        ).constraint;
        await tx`INSERT INTO audit_log (actor_label, action, entity_table, entity_id, after, request_id)
                 VALUES ('founder', 'country.status_changed', 'country', 'PL', '{"status": "live"}', 'req-2')`;
        out.auditUpdate = (
          await pgFailure(
            tx,
            (sp) => sp`UPDATE audit_log SET actor_label = 'someone else'`,
          )
        ).raised;
        out.auditDelete = (
          await pgFailure(tx, (sp) => sp`DELETE FROM audit_log`)
        ).raised;
        out.auditTruncate = (
          await pgFailure(tx, (sp) => sp.unsafe("TRUNCATE audit_log"))
        ).raised;
        return out;
      });
      expect(refused).toEqual({
        auditUpdate: "AUDIT_LOG_APPEND_ONLY",
        auditDelete: "AUDIT_LOG_APPEND_ONLY",
        auditTruncate: "AUDIT_LOG_APPEND_ONLY",
        duplicateEvent: "outbox_event_id_key",
        noTarget: "outbox_targets_check",
        badScope: "feature_flag_scope_scope_ref_check",
        unknownFlag: "feature_flag_scope_flag_key_feature_flag_key_fk",
        secondSampleSameDay: "db_usage_sample_day_idx",
        auditWithoutChange: "audit_log_change_check",
      });
    });
  },
);
