/**
 * The job registry (spec 002 §5.2, AC-21; TASK-024): registered versus declared-only exactly as
 * the brief's Binding lists them, a versioned envelope per registered name, and refusal of an
 * invalid payload on both sides of the queue — with no payload value in what a refusal reports.
 */
import { describe, expect, it } from "vitest";

import {
  BackupVerifyPayload,
  DECLARED_JOBS,
  JOB_NAMES,
  JobPayloadError,
  MediaDeriveVariantsPayload,
  NeonUsageProbePayload,
  OrderCloseSweepPayload,
  REGISTERED_JOBS,
  REGISTERED_JOB_NAMES,
  RetentionSweepPayload,
  buildJobData,
  isDeclaredJob,
  isRegisteredJob,
  jobQueuePolicy,
  OrderRoutePayload,
  AssignmentJobPayload,
  jobRetryLimit,
  parseJobData,
} from "../../src/jobs/index";

const REQUEST_ID = "3f2a1c64-9b7e-4d21-8f0a-5c6d7e8f9a0b";

describe("registered versus declared-only (TASK-024 Binding, spec 002 §5.2)", () => {
  it("registers exactly the four queues the Binding names, spec 013's outbox.dispatch, payments.production_start, payments.monitor and webhook.process, spec 022a's order.close_sweep, spec 016's six routing jobs (TASK-328, TASK-329), spec 030a's payouts.prepaid_ready, payouts.close, payouts.watch and payouts.statement_email, spec 018's three invoice jobs (TASK-342), spec 020a's notifications.resend (TASK-360) spec 030b's payments.balance_fetch and payments.balance_sweep (TASK-439), partners.contract_reminders (TASK-442) spec 012b's catalogue.publish and cache.invalidate (TASK-295) and spec 049's three subscription jobs (TASK-481)", () => {
    expect([...REGISTERED_JOB_NAMES].sort()).toEqual([
      // spec 025 (TASK-488, TASK-489): founder alerts.
      "alerts.daily_summary",
      "alerts.dispatch",
      "alerts.escalate",
      "alerts.monitor",
      "assignment.photo_remind",
      "assignment.remind",
      "assignment.timeout",
      // spec 034 (TASK-450): the basket reminder's scan and send.
      "basket-reminders.scan",
      "basket-reminders.send",
      "cache.invalidate",
      // spec 024 §5.2 (TASK-499): the capacity watch, the cutoff purges, the peak digests.
      "capacity.watch",
      "catalogue.publish",
      "db.backup_verify",
      "delivery.cutoff_purge",
      "invoice.email",
      "invoice.render",
      "invoice.render_sweep",
      "media.derive_variants",
      // spec 046 §5.2 (TASK-454): the daily feed parity check.
      "merchant.feed.verify",
      "neon.usage_probe",
      // spec 020a (TASK-360): one admin resend row.
      "notifications.resend",
      "order.close_sweep",
      "order.no_partner_expire",
      "order.route",
      "outbox.dispatch",
      // spec 030b §14.5 (TASK-442): the hourly contract review reminders.
      "partners.contract_reminders",
      // spec 022a §5.2 (TASK-372): the 90-day rating refresh.
      "partners.rating_refresh",
      // spec 013 §11 (TASK-264): the paid-not-routed and webhook-silence monitors.
      // spec 030b (TASK-439): the balance facts and their hourly sweep.
      "payments.balance_fetch",
      "payments.balance_sweep",
      // spec 014 (TASK-501): the daily ledger check.
      "payments.ledger_check",
      "payments.monitor",
      "payments.production_start",
      "payouts.close",
      "payouts.prepaid_ready",
      "payouts.statement_email",
      "payouts.watch",
      "peak.readiness",
      // spec 018 §5.2 (TASK-345): the privacy requests and their deadline check.
      "privacy.erase",
      "privacy.export",
      "privacy.resume",
      "privacy.sla_check",
      // spec 018 §14 C.7.4 (TASK-353): one day's occasion reminders.
      "referrals.credit_expiry",
      "reminders.daily",
      "retention.sweep",
      // spec 022a §5.2 (TASK-370): the review invitation, now registered.
      "review.request",
      "risk.monitor",
      "routing.sla_watch",
      // spec 045 §5.2 (TASK-405): the margin bands per destination.
      "search.rank_signals",
      // spec 049 §5.2 (TASK-481): monthly flowers.
      "subscription.complete",
      "subscription.expire_unpaid",
      "subscription.materialise",
      "subscription.notify",
      "webhook.process",
      // spec 016 (TASK-335): one stored Resend webhook.
      "webhook.resend.process",
    ]);
  });

  it("declares exactly the five names later specs implement", () => {
    expect([...DECLARED_JOBS].sort()).toEqual([
      "fx.refresh",
      "notification.deliver",
      "occasion.reminders",
      "payout.accrue",
      "sitemap.regenerate",
    ]);
  });

  it("spec 016's keyed routing jobs and spec 018's invoice.email are short queues (one waiting job per key); invoice.render is exclusive (one queued or running per invoice, 5 attempts); every other queue is standard", () => {
    const short = REGISTERED_JOB_NAMES.filter(
      (name) => jobQueuePolicy(name) === "short",
    ).sort();
    expect(short).toEqual([
      // spec 025: keyed by alert and kind, and by date.
      "alerts.daily_summary",
      "alerts.dispatch",
      "assignment.photo_remind",
      "assignment.remind",
      "assignment.timeout",
      // spec 034 (TASK-450): keyed by the reminder.
      "basket-reminders.send",
      // spec 024 (TASK-499): one planned purge per destination and instant.
      "delivery.cutoff_purge",
      "invoice.email",
      // spec 020a (TASK-360): keyed by the resend row.
      "notifications.resend",
      "order.no_partner_expire",
      "order.route",
      // spec 030b (TASK-439): one fetch per balance source, keyed `{kind}:{ref}`.
      "payments.balance_fetch",
      // spec 030a (TASK-363): F1, keyed by payout; (TASK-365) the statement email, likewise.
      "payouts.prepaid_ready",
      "payouts.statement_email",
      // spec 045 (TASK-405): one waiting run per destination.
      "search.rank_signals",
    ]);
    expect(
      REGISTERED_JOB_NAMES.filter(
        (name) => jobQueuePolicy(name) === "exclusive",
      ),
    ).toEqual(["invoice.render"]);
    expect(jobRetryLimit("invoice.render")).toBe(4);
    expect(jobRetryLimit("invoice.render_sweep")).toBeUndefined();
    // Spec 016 §5.2 (TASK-334): B8's retries, one per minute tick, outlast `B1_INVOICE_WAIT`.
    expect(jobRetryLimit("invoice.email")).toBe(15);
    // Spec 016 §5.2 (TASK-335): 7 retries, so the eighth attempt is the one that marks `dead`.
    expect(jobRetryLimit("webhook.resend.process")).toBe(7);
    expect(jobQueuePolicy("webhook.resend.process")).toBe("standard");
    // Spec 020a §5.2 (TASK-360): held while `notifications.email` is off, retried.
    expect(jobRetryLimit("notifications.resend")).toBe(7);
    expect(jobQueuePolicy("routing.sla_watch")).toBe("standard");
    expect(OrderRoutePayload.parse({ orderId: REQUEST_ID })).toEqual({
      orderId: REQUEST_ID,
    });
    expect(OrderRoutePayload.safeParse({ orderId: "nope" }).success).toBe(
      false,
    );
    expect(
      AssignmentJobPayload.safeParse({ assignmentId: REQUEST_ID, extra: 1 })
        .success,
    ).toBe(false);
  });

  it("keeps the two sets disjoint and JOB_NAMES their union", () => {
    for (const name of DECLARED_JOBS) {
      expect(isRegisteredJob(name), name).toBe(false);
      expect(isDeclaredJob(name), name).toBe(true);
    }
    for (const name of REGISTERED_JOB_NAMES) {
      expect(isDeclaredJob(name), name).toBe(false);
      expect(isRegisteredJob(name), name).toBe(true);
    }
    expect([...JOB_NAMES].sort()).toEqual(
      [...REGISTERED_JOB_NAMES, ...DECLARED_JOBS].sort(),
    );
    // 40, plus spec 012b's `catalogue.publish` and `cache.invalidate` (TASK-295), plus spec 018's
    // `reminders.daily` (TASK-353), plus spec 022a's `partners.rating_refresh` (TASK-372), plus
    // spec 018's four `privacy.*` jobs (TASK-345), plus spec 046's `merchant.feed.verify`
    // (TASK-454), spec 050's `referrals.credit_expiry` (TASK-484) and spec 049's
    // `subscription.notify` (TASK-483), plus spec 024's `capacity.watch`, `peak.readiness` and
    // `delivery.cutoff_purge` (TASK-499), plus spec 014's `payments.ledger_check` (TASK-501),
    // plus spec 045's `search.rank_signals` (TASK-405).
    expect(new Set(JOB_NAMES).size).toBe(59);
    expect(isRegisteredJob("toString")).toBe(false);
  });

  it("gives each registered name its spec'd payload schema at version 1", () => {
    expect(REGISTERED_JOBS["media.derive_variants"]).toEqual({
      version: 1,
      payload: MediaDeriveVariantsPayload,
    });
    expect(REGISTERED_JOBS["retention.sweep"]).toEqual({
      version: 1,
      payload: RetentionSweepPayload,
    });
    expect(REGISTERED_JOBS["neon.usage_probe"]).toEqual({
      version: 1,
      payload: NeonUsageProbePayload,
    });
    expect(REGISTERED_JOBS["db.backup_verify"]).toEqual({
      version: 1,
      payload: BackupVerifyPayload,
    });
    expect(REGISTERED_JOBS["order.close_sweep"]).toEqual({
      version: 1,
      payload: OrderCloseSweepPayload,
    });
  });

  it("OrderCloseSweepPayload takes nothing (spec 022a §5.2: `{}`)", () => {
    expect(OrderCloseSweepPayload.parse({})).toEqual({});
    expect(OrderCloseSweepPayload.safeParse({ limit: 5 }).success).toBe(false);
  });
});

describe("the payload schemas (spec 002 §5.2, spec 006 §5.2)", () => {
  it("RetentionSweepPayload defaults dryRun to false and refuses a non-boolean", () => {
    expect(RetentionSweepPayload.parse({})).toEqual({ dryRun: false });
    expect(RetentionSweepPayload.parse({ dryRun: true })).toEqual({
      dryRun: true,
    });
    expect(RetentionSweepPayload.safeParse({ dryRun: "yes" }).success).toBe(
      false,
    );
  });

  it("NeonUsageProbePayload takes nothing", () => {
    expect(NeonUsageProbePayload.parse({})).toEqual({});
    expect(NeonUsageProbePayload.safeParse({ extra: 1 }).success).toBe(false);
  });

  it("BackupVerifyPayload needs a non-empty objectKey", () => {
    expect(
      BackupVerifyPayload.parse({ objectKey: "backups/2026/10/14/fo.dump" }),
    ).toEqual({
      objectKey: "backups/2026/10/14/fo.dump",
    });
    expect(BackupVerifyPayload.safeParse({ objectKey: "" }).success).toBe(
      false,
    );
    expect(BackupVerifyPayload.safeParse({}).success).toBe(false);
  });

  it("MediaDeriveVariantsPayload's reasons are exactly spec 006's three (breaker hole 8)", () => {
    expect([...MediaDeriveVariantsPayload.shape.reason.options].sort()).toEqual(
      ["backfill", "reencode", "upload"],
    );
    expect(Object.keys(MediaDeriveVariantsPayload.shape).sort()).toEqual([
      "assetId",
      "reason",
    ]);
  });

  it("MediaDeriveVariantsPayload is spec 006's: assetId and one of three reasons", () => {
    expect(
      MediaDeriveVariantsPayload.parse({ assetId: "a1", reason: "upload" }),
    ).toEqual({ assetId: "a1", reason: "upload" });
    for (const reason of ["upload", "backfill", "reencode"]) {
      expect(
        MediaDeriveVariantsPayload.safeParse({ assetId: "a1", reason }).success,
        reason,
      ).toBe(true);
    }
    expect(
      MediaDeriveVariantsPayload.safeParse({ assetId: "a1", reason: "manual" })
        .success,
    ).toBe(false);
  });
});

describe("buildJobData — the enqueuing half", () => {
  it("wraps a valid payload in the versioned envelope, defaults applied", () => {
    expect(buildJobData("retention.sweep", {}, REQUEST_ID)).toEqual({
      v: 1,
      requestId: REQUEST_ID,
      payload: { dryRun: false },
    });
  });

  it("throws payload_invalid naming the path, never the value", () => {
    let caught: unknown;
    try {
      buildJobData("db.backup_verify", { objectKey: 42 } as never, REQUEST_ID);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(JobPayloadError);
    const error = caught as JobPayloadError;
    expect(error.reason).toBe("payload_invalid");
    expect(error.issues).toEqual(["payload.objectKey:invalid_type"]);
    expect(error.message).not.toContain("42");
  });

  it("throws not_registered for every declared-only name", () => {
    for (const name of DECLARED_JOBS) {
      expect(() => buildJobData(name, {}, REQUEST_ID), name).toThrow(
        JobPayloadError,
      );
      try {
        buildJobData(name, {}, REQUEST_ID);
      } catch (error) {
        expect((error as JobPayloadError).reason).toBe("not_registered");
      }
    }
  });

  it("refuses a request id that could carry free text into a log line", () => {
    expect(() => buildJobData("neon.usage_probe", {}, "two words")).toThrow(
      JobPayloadError,
    );
    expect(
      buildJobData("neon.usage_probe", {}, "system:neon.usage_probe"),
    ).toEqual({
      v: 1,
      requestId: "system:neon.usage_probe",
      payload: {},
    });
  });
});

describe("parseJobData — the consuming half (T-21: refused before the handler runs)", () => {
  const valid = { v: 1, requestId: REQUEST_ID, payload: { objectKey: "k" } };

  it("accepts the envelope buildJobData writes", () => {
    expect(parseJobData("db.backup_verify", valid)).toEqual({
      ok: true,
      envelope: valid,
    });
  });

  it("refuses another version, a missing envelope, an extra key and a bad payload", () => {
    const cases: [string, unknown, string[]][] = [
      ["version 0", { ...valid, v: 0 }, ["v:invalid_value"]],
      ["version 2", { ...valid, v: 2 }, ["v:invalid_value"]],
      [
        "bare payload",
        { objectKey: "k" },
        [
          "v:invalid_value",
          "requestId:invalid_type",
          "payload:invalid_type",
          "(root):unrecognized_keys",
        ],
      ],
      ["extra key", { ...valid, extra: true }, ["(root):unrecognized_keys"]],
      [
        "bad payload",
        { ...valid, payload: { objectKey: 7 } },
        ["payload.objectKey:invalid_type"],
      ],
      ["null", null, ["(root):invalid_type"]],
    ];
    for (const [label, data, issues] of cases) {
      const parsed = parseJobData("db.backup_verify", data);
      expect(parsed, label).toEqual({
        ok: false,
        reason: "payload_invalid",
        issues,
      });
    }
  });

  it("refuses a name that is not registered", () => {
    expect(parseJobData("payout.accrue" as never, valid)).toEqual({
      ok: false,
      reason: "not_registered",
      issues: [],
    });
  });
});
