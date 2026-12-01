/**
 * Spec 025's admin half, without a database (T-29, T-30, T-32, T-37 unit layers; AC-29, AC-30,
 * AC-32, AC-37; TASK-490): the go-live rule, the settings refusals, the closed resolution set,
 * the list filter's defaults and the row's accessible name. The database half (ordering, audit
 * rows, stale and concurrent actions, the test alert) is `tests/integration/alerts-admin.test.ts`;
 * the guards are `tests/unit/admin-permission-binding.test.ts`.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  AlertListFilterSchema,
  type AdminAlertRow,
  type AdminRunner,
  resolveAlertCommand,
  saveAlertSettings,
} from "../../src/modules/admin/index.ts";
import {
  configuredAlertKeys,
  goLiveGaps,
} from "../../src/modules/ops/index.ts";
import { AdminTableLink } from "../../src/modules/ui/admin/AdminData.tsx";
import { rowLabel } from "../../src/app/admin/(signed-in)/alerts/view.tsx";

const NOW = new Date("2027-03-10T12:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const ALL = new Set([
  "PUSHOVER_APP_TOKEN",
  "PUSHOVER_USER_KEY",
  "OPS_ALERT_EMAIL",
  "ALERT_HEARTBEAT_URL",
]);

describe("T-32 (AC-32) · payments.stripe waits for working alerts in production", () => {
  const facts = (
    configured: ReadonlySet<string>,
    ackDaysAgo: number | null,
    environment = "production",
  ) => ({
    environment,
    configured,
    lastTestAcknowledgedAt:
      ackDaysAgo === null ? null : new Date(NOW.getTime() - ackDaysAgo * DAY),
    now: NOW,
  });

  it.each([...ALL])("names %s when it alone is missing", (key) => {
    const configured = new Set([...ALL].filter((k) => k !== key));
    expect(goLiveGaps(facts(configured, 1))).toEqual([key]);
  });

  it("passes with every key and a test acknowledged 6 days ago", () => {
    expect(goLiveGaps(facts(ALL, 6))).toEqual([]);
  });

  it("refuses a test acknowledged 8 days ago, and none at all", () => {
    expect(goLiveGaps(facts(ALL, 8))).toEqual(["test_acknowledged"]);
    expect(goLiveGaps(facts(ALL, null))).toEqual(["test_acknowledged"]);
  });

  it("lists every gap in order when nothing is set", () => {
    expect(goLiveGaps(facts(new Set(), null))).toEqual([
      "PUSHOVER_APP_TOKEN",
      "PUSHOVER_USER_KEY",
      "OPS_ALERT_EMAIL",
      "ALERT_HEARTBEAT_URL",
      "test_acknowledged",
    ]);
  });

  it("asks nothing outside production", () => {
    expect(goLiveGaps(facts(new Set(), null, "staging"))).toEqual([]);
  });

  it("reads the keys by name and counts a malformed value as unset", () => {
    const token = "a".repeat(30);
    expect(
      [
        ...configuredAlertKeys({
          PUSHOVER_APP_TOKEN: token,
          PUSHOVER_USER_KEY: "u".repeat(30),
          OPS_ALERT_EMAIL: "ops@example.test",
          ALERT_HEARTBEAT_URL: "https://hc-ping.com/abc",
        }),
      ].sort(),
    ).toEqual([...ALL].sort());
    expect([
      ...configuredAlertKeys({
        PUSHOVER_APP_TOKEN: "short",
        PUSHOVER_USER_KEY: "u".repeat(30),
        ALERT_HEARTBEAT_URL: "http://not-https.example",
      }),
    ]).toEqual(["PUSHOVER_USER_KEY"]);
  });
});

const ACTOR = {
  userId: "7d3f2a1b-4c5d-4e6f-8a9b-0c1d2e3f4a5b",
  roles: ["admin"],
  requestId: "unit",
};

function spyRunner(): { run: AdminRunner; calls: string[] } {
  const calls: string[] = [];
  const run: AdminRunner = (context, fn) => {
    calls.push(context.action);
    return fn({ execute: vi.fn(() => Promise.resolve([])) } as never);
  };
  return { run, calls };
}

describe("T-30 (AC-30) · the quiet-hours save", () => {
  it("refuses an unknown zone with the zone's field error and writes nothing", async () => {
    const { run, calls } = spyRunner();
    expect(
      await saveAlertSettings(
        ACTOR,
        { quietStart: "23:00", quietEnd: "07:00", timeZone: "Mars/Base" },
        run,
      ),
    ).toEqual({ ok: false, error: "zone" });
    expect(calls).toEqual([]);
  });

  it("refuses an equal start and end with the end's field error and writes nothing", async () => {
    const { run, calls } = spyRunner();
    expect(
      await saveAlertSettings(
        ACTOR,
        { quietStart: "07:00", quietEnd: "07:00", timeZone: "Asia/Karachi" },
        run,
      ),
    ).toEqual({ ok: false, error: "equal" });
    expect(calls).toEqual([]);
  });

  it("saves a valid setting in one audited transaction", async () => {
    const { run, calls } = spyRunner();
    expect(
      await saveAlertSettings(
        ACTOR,
        { quietStart: "22:00", quietEnd: "06:00", timeZone: "Europe/Warsaw" },
        run,
      ),
    ).toEqual({ ok: true });
    expect(calls).toEqual(["alerts.settings"]);
  });
});

describe("T-29 (AC-29) · the resolve choices and the list filter", () => {
  it("refuses condition_cleared from a person: the monitor's alone", async () => {
    const { run, calls } = spyRunner();
    expect(
      await resolveAlertCommand(
        ACTOR,
        {
          alertId: "5c0f3a8e-2b1d-4e6f-9a7c-1d2e3f4a5b6c",
          resolution: "condition_cleared",
        },
        { environment: "test", run },
      ),
    ).toBe("invalid");
    expect(calls).toEqual([]);
  });

  it("defaults to not resolved and drops an unknown value or name", () => {
    expect(AlertListFilterSchema.parse({})).toEqual({
      status: "notResolved",
    });
    expect(
      AlertListFilterSchema.parse({
        status: "closed",
        severity: "P9",
        alert: "made.up",
      }),
    ).toEqual({ status: "notResolved" });
    expect(
      AlertListFilterSchema.parse({
        status: "resolved",
        severity: "P2",
        alert: "site.down",
      }),
    ).toEqual({ status: "resolved", severity: "P2", alert: "site.down" });
  });
});

describe("T-37 (AC-37) · severity is text in each row's accessible name", () => {
  const row: AdminAlertRow = {
    id: "5c0f3a8e-2b1d-4e6f-9a7c-1d2e3f4a5b6c",
    name: "order.not_accepted",
    severity: "P1",
    initialSeverity: "P2",
    orderId: null,
    component: "queue",
    mode: "test",
    status: "open",
    firstSeenAt: NOW,
    lastSeenAt: NOW,
    occurrences: 4,
    reopenCount: 0,
    actBy: null,
    destinationZone: null,
    resolution: null,
  };

  it("starts with the severity, then the title, subject and status", () => {
    expect(rowLabel(row)).toBe(
      "P1 [TEST] Order not accepted by a florist yet, Job queue, Open",
    );
  });

  it("is the row link's accessible name", () => {
    const html = renderToStaticMarkup(
      AdminTableLink({
        href: "/admin/alerts/x",
        label: rowLabel(row),
        children: "t",
      }),
    );
    expect(html).toContain('aria-label="P1 [TEST] Order not accepted');
  });
});
