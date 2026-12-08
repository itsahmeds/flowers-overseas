/**
 * Spec 025's admin half on a migrated PG16 scratch database (T-29 to T-32; AC-29 to AC-32;
 * TASK-490), never the shared database. Every admin command runs as `app_web` in an admin context
 * with its audit action, exactly as `withAdminContext` does, so migration `0061`'s trigger is what
 * writes (or does not write) each `audit_log` row asserted here. Alerts are seeded by the server's
 * own superuser (no `app.role`, so no audit row) in an environment of their own per case.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  type AdminRunner,
  acknowledgeAlertCommand,
  alertDetail,
  alertLogFacts,
  listAlerts,
  resolveAlertCommand,
  saveAlertSettings,
  sendTestAlert,
} from "../../src/modules/admin/index.ts";
import {
  type OpsTransaction,
  stripeGoLiveGaps,
} from "../../src/modules/ops/index.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import {
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

const ADMIN_ID = randomUUID();
const OTHER_ID = randomUUID();
const actorOf = (userId: string) => ({
  userId,
  roles: ["admin"],
  requestId: "it-alerts-admin",
});
const ADMIN = actorOf(ADMIN_ID);
const NOW = new Date("2027-03-10T12:00:00.000Z");
const minutesAgo = (minutes: number): Date =>
  new Date(NOW.getTime() - minutes * 60_000);

let envCounter = 0;
function freshEnv(): string {
  envCounter += 1;
  return `adm${"abcdefghijklmnopqrstuvwxyz"[envCounter % 26] ?? "a"}`;
}

describe.skipIf(server.url === undefined)(
  `spec 025 alert admin${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    /** `withAdminContext` on the scratch server: audit action, admin role, RLS on. */
    const run: AdminRunner = (context, fn) =>
      scratch.sql.begin(async (tx) => {
        await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
        await asApp(tx, { role: "admin", userId: context.userId ?? "" });
        return fn(drizzleOver(tx, scratch.sql));
      }) as never;

    /** The alert module's own `system` transaction. */
    const system: OpsTransaction = (fn) =>
      scratch.sql.begin(async (tx) => {
        await asApp(tx, { role: "system" });
        const db = drizzleOver(tx, scratch.sql);
        return fn({
          async execute(query) {
            const rows: unknown = await db.execute(query);
            return rows as readonly Record<string, unknown>[];
          },
        });
      }) as never;

    async function seed(
      environment: string,
      row: {
        name?: string;
        severity: "P1" | "P2" | "P3";
        status?: "open" | "acknowledged" | "resolved";
        lastSeen: Date;
        component?: string;
        acknowledgedAt?: Date;
      },
    ): Promise<string> {
      const id = randomUUID();
      const status = row.status ?? "open";
      const name = row.name ?? "site.down";
      await scratch.sql`
        INSERT INTO ops_alert (id, environment, name, severity, initial_severity, fingerprint,
                               component, status, first_seen_at, last_seen_at,
                               acknowledged_at, acknowledged_by, resolved_at, resolved_by, resolution)
        VALUES (${id}, ${environment}, ${name}, ${row.severity}, ${row.severity},
                ${`${name}:${id}`}, ${row.component ?? "site"}, ${status},
                ${minutesAgo(600).toISOString()}, ${row.lastSeen.toISOString()},
                ${status === "open" ? null : (row.acknowledgedAt ?? row.lastSeen).toISOString()},
                ${status === "open" ? null : "pushover"},
                ${status === "resolved" ? row.lastSeen.toISOString() : null},
                ${status === "resolved" ? "system:alerts.monitor" : null},
                ${status === "resolved" ? "condition_cleared" : null})`;
      return id;
    }

    async function auditRows(
      action: string,
      entityId?: string,
    ): Promise<number> {
      const [row] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM audit_log
         WHERE action = ${action}
           AND (${entityId ?? null}::text IS NULL OR entity_id = ${entityId ?? null})`;
      return row?.n ?? 0;
    }

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "alerts_admin");
      for (const id of [ADMIN_ID, OTHER_ID]) {
        await scratch.sql`INSERT INTO users (id, email) VALUES (${id}, ${`${id}@example.test`})`;
      }
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-29 (AC-29): open first, then newest last seen; the default hides resolved; filters narrow; another environment never shows", async () => {
      const env = freshEnv();
      const open = await seed(env, {
        severity: "P2",
        lastSeen: minutesAgo(30),
      });
      const acked = await seed(env, {
        severity: "P1",
        status: "acknowledged",
        lastSeen: minutesAgo(1),
      });
      const resolved = await seed(env, {
        name: "fx.aging",
        component: "fx",
        severity: "P3",
        status: "resolved",
        lastSeen: minutesAgo(2),
      });
      await seed(freshEnv(), { severity: "P1", lastSeen: minutesAgo(1) });
      const ids = async (filter: Parameters<typeof listAlerts>[1]) =>
        (await listAlerts(ADMIN, filter, { environment: env }, run)).map(
          (row) => row.id,
        );

      expect(await ids({ status: "notResolved" })).toEqual([open, acked]);
      expect(await ids({ status: "all" })).toEqual([open, acked, resolved]);
      expect(await ids({ status: "resolved" })).toEqual([resolved]);
      expect(await ids({ status: "all", severity: "P1" })).toEqual([acked]);
      expect(await ids({ status: "all", alert: "fx.aging" })).toEqual([
        resolved,
      ]);
      const facts = await alertLogFacts(ADMIN, { environment: env }, run);
      expect(facts.openUrgent).toBe(1);
      expect(await auditRows("alerts.list")).toBe(0);
    });

    it("T-29 (AC-29): acknowledge writes the actor and one audit row; a second press is stale and writes none", async () => {
      const env = freshEnv();
      const id = await seed(env, { severity: "P1", lastSeen: minutesAgo(5) });
      const deps = { environment: env, run, now: () => NOW };

      expect(await acknowledgeAlertCommand(ADMIN, id, deps)).toBe("done");
      const [row] = await scratch.sql<
        { status: string; acknowledged_by: string }[]
      >`SELECT status, acknowledged_by FROM ops_alert WHERE id = ${id}`;
      expect(row).toEqual({
        status: "acknowledged",
        acknowledged_by: `admin:${ADMIN_ID}`,
      });
      expect(await auditRows("alerts.acknowledge", id)).toBe(1);

      expect(await acknowledgeAlertCommand(ADMIN, id, deps)).toBe("stale");
      expect(await auditRows("alerts.acknowledge", id)).toBe(1);

      const detail = await alertDetail(ADMIN, id, { environment: env }, run);
      expect(detail?.acknowledgedBy).toBe(`admin:${ADMIN_ID}`);
      expect(detail?.runbook).toBe("docs/runbooks/site-down.md#site-down");
      expect(
        await alertDetail(ADMIN, randomUUID(), { environment: env }, run),
      ).toBeNull();
    });

    it("T-29 (AC-29): acknowledging an alert already resolved changes nothing and writes no audit row", async () => {
      const env = freshEnv();
      const id = await seed(env, {
        severity: "P2",
        status: "resolved",
        lastSeen: minutesAgo(5),
      });
      expect(
        await acknowledgeAlertCommand(ADMIN, id, { environment: env, run }),
      ).toBe("stale");
      const [row] = await scratch.sql<{ status: string }[]>`
        SELECT status FROM ops_alert WHERE id = ${id}`;
      expect(row?.status).toBe("resolved");
      expect(await auditRows("alerts.acknowledge", id)).toBe(0);
    });

    it("T-29 (AC-29): two admins resolving at once: one resolves, the other is stale; one audit row", async () => {
      const env = freshEnv();
      const id = await seed(env, { severity: "P1", lastSeen: minutesAgo(5) });
      const results = await Promise.all([
        resolveAlertCommand(
          ADMIN,
          { alertId: id, resolution: "fixed" },
          { environment: env, run },
        ),
        resolveAlertCommand(
          actorOf(OTHER_ID),
          { alertId: id, resolution: "false_alarm" },
          { environment: env, run },
        ),
      ]);
      expect([...results].sort()).toEqual(["done", "stale"]);
      expect(await auditRows("alerts.resolve", id)).toBe(1);
      const [row] = await scratch.sql<{ status: string; resolution: string }[]>`
        SELECT status, resolution FROM ops_alert WHERE id = ${id}`;
      expect(row?.status).toBe("resolved");
      expect(["fixed", "false_alarm"]).toContain(row?.resolution);
    });

    it("T-30 (AC-30): a refused save changes no row; a valid save updates the one row with one audit row", async () => {
      const before = await auditRows("alerts.settings");
      expect(
        await saveAlertSettings(
          ADMIN,
          { quietStart: "22:00", quietEnd: "06:00", timeZone: "Mars/Base" },
          run,
        ),
      ).toEqual({ ok: false, error: "zone" });
      expect(await auditRows("alerts.settings")).toBe(before);

      expect(
        await saveAlertSettings(
          ADMIN,
          { quietStart: "22:00", quietEnd: "06:00", timeZone: "Europe/Warsaw" },
          run,
        ),
      ).toEqual({ ok: true });
      const rows = await scratch.sql<
        { quiet_start: string; quiet_end: string; time_zone: string }[]
      >`SELECT to_char(quiet_start, 'HH24:MI') AS quiet_start,
               to_char(quiet_end, 'HH24:MI') AS quiet_end, time_zone
          FROM ops_alert_setting`;
      expect(rows).toEqual([
        {
          quiet_start: "22:00",
          quiet_end: "06:00",
          time_zone: "Europe/Warsaw",
        },
      ]);
      expect(await auditRows("alerts.settings")).toBe(before + 1);
    });

    it("T-31 (AC-31): Send test alert raises alerts.test at P1 with one audit row; after an acknowledgement a new press pages again", async () => {
      const env = freshEnv();
      const enqueue = vi.fn(() => Promise.resolve());
      const deps = { environment: env, run, system, enqueue, now: () => NOW };

      expect(await sendTestAlert(ADMIN, deps)).toBe("inserted");
      const [first] = await scratch.sql<
        { id: string; severity: string; component: string }[]
      >`SELECT id, severity, component FROM ops_alert
         WHERE environment = ${env} AND name = 'alerts.test'`;
      expect(first?.severity).toBe("P1");
      expect(first?.component).toBe("alerts");
      expect(enqueue).toHaveBeenCalledWith({
        alertId: first?.id,
        kind: "raise",
      });
      expect(await auditRows("alerts.test", first?.id)).toBe(1);

      // Still unacknowledged: a second press folds into the same row.
      expect(await sendTestAlert(ADMIN, deps)).toBe("deduplicated");

      // Acknowledged two hours ago: the next press closes it and inserts a new one.
      await scratch.sql`
        UPDATE ops_alert SET status = 'acknowledged', acknowledged_by = 'pushover',
               acknowledged_at = ${minutesAgo(120).toISOString()}
         WHERE id = ${first?.id ?? ""}`;
      expect(await sendTestAlert(ADMIN, deps)).toBe("inserted");
      const rows = await scratch.sql<{ status: string }[]>`
        SELECT status FROM ops_alert WHERE environment = ${env} AND name = 'alerts.test'
         ORDER BY first_seen_at, status`;
      expect(rows.map((row) => row.status).sort()).toEqual([
        "open",
        "resolved",
      ]);
      expect(await auditRows("alerts.test")).toBe(3);
      const facts = await alertLogFacts(ADMIN, { environment: env }, run);
      expect(facts.lastTestAcknowledgedAt?.toISOString()).toBe(
        minutesAgo(120).toISOString(),
      );
    });

    it("T-32 (AC-32): in production the gate reads the last acknowledged test: 6 days passes, 8 days refuses", async () => {
      const source = {
        PUSHOVER_APP_TOKEN: "a".repeat(30),
        PUSHOVER_USER_KEY: "u".repeat(30),
        OPS_ALERT_EMAIL: "ops@example.test",
        ALERT_HEARTBEAT_URL: "https://hc-ping.com/abc",
      };
      const gaps = () =>
        system((executor) =>
          stripeGoLiveGaps(executor, {
            environment: "production",
            source,
            now: NOW,
          }),
        );
      expect(await gaps()).toEqual(["test_acknowledged"]);
      const id = await seed("production", {
        name: "alerts.test",
        component: "alerts",
        severity: "P1",
        status: "acknowledged",
        lastSeen: minutesAgo(8 * 24 * 60),
      });
      expect(await gaps()).toEqual(["test_acknowledged"]);
      await scratch.sql`
        UPDATE ops_alert SET acknowledged_at = ${minutesAgo(6 * 24 * 60).toISOString()}
         WHERE id = ${id}`;
      expect(await gaps()).toEqual([]);
      expect(
        await system((executor) =>
          stripeGoLiveGaps(executor, {
            environment: "production",
            source: { ...source, ALERT_HEARTBEAT_URL: undefined },
            now: NOW,
          }),
        ),
      ).toEqual(["ALERT_HEARTBEAT_URL"]);
    });
  },
);
