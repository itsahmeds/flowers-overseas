/**
 * The two internal routes (spec 002 §5.2, §6 "Crawl efficiency", AC-23; T-23 unit half;
 * TASK-024): 401 without the secret — before any database work — and, with it, 200 + `no-store`
 * + `X-Robots-Tag: noindex` + a body validating against `DbHealthResponse` / `TickResponse`. Both
 * paths are inside spec 001's `/api/` robots disallow. The route files themselves are imported
 * and driven, so the wiring (method, secret source, probe) is what is tested, not a copy of it.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  DbHealthResponse,
  INTERNAL_SECRET_HEADER,
  InternalError,
  TickResponse,
  dbHealthResponse,
  hasInternalSecret,
  tickResponse,
} from "../../src/jobs/internal";
import { createLogger } from "../../src/lib/logger";
import { DISALLOWED_PATHS } from "../../src/modules/seo/robots";

import { stubExampleEnv } from "./support/example-env";

const SECRET = "placeholder-cron-secret";
const quiet = () => createLogger({ level: "fatal", write: () => undefined });

function request(
  path: string,
  method: "GET" | "POST",
  secret?: string,
): Request {
  return new Request(`https://example.test${path}`, {
    method,
    headers: secret === undefined ? {} : { [INTERNAL_SECRET_HEADER]: secret },
  });
}

function expectInternalHeaders(response: Response): void {
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-robots-tag")).toBe("noindex");
  expect(response.headers.get("content-type")).toMatch(/^application\/json/);
}

describe("hasInternalSecret", () => {
  const with_ = (value: string | undefined) =>
    hasInternalSecret(request("/api/internal/db-health", "GET", value), SECRET);

  it("accepts exactly the configured secret", () => {
    expect(with_(SECRET)).toBe(true);
  });

  it("refuses a missing, empty, wrong, prefixed or extended value", () => {
    for (const value of [
      undefined,
      "",
      "wrong",
      SECRET.slice(0, -1),
      `${SECRET}x`,
      `${SECRET} x`,
      // Breaker hole 1 (PR 224, U2): the compare is exact, never case-insensitive.
      SECRET.toUpperCase(),
      `${SECRET.slice(0, 1).toUpperCase()}${SECRET.slice(1)}`,
    ]) {
      expect(with_(value), String(value)).toBe(false);
    }
  });

  it("compares the raw header value: surrounding whitespace is a different secret (hole 1, U3)", () => {
    // `Headers` already strips leading and trailing whitespace and refuses a newline, so the raw
    // value is handed in through a minimal request double: `hasInternalSecret` must not trim it.
    const raw = (value: string): Request =>
      ({
        headers: {
          get: (name: string) =>
            name === INTERNAL_SECRET_HEADER ? value : null,
        },
      }) as unknown as Request;
    for (const value of [
      ` ${SECRET}`,
      `${SECRET} `,
      `${SECRET}\n`,
      `\t${SECRET}`,
    ]) {
      expect(hasInternalSecret(raw(value), SECRET), JSON.stringify(value)).toBe(
        false,
      );
    }
    expect(hasInternalSecret(raw(SECRET), SECRET)).toBe(true);
  });

  it("never matches when the configured secret is empty", () => {
    expect(
      hasInternalSecret(request("/api/internal/db-health", "GET", ""), ""),
    ).toBe(false);
  });

  it("reads only its own header, not Authorization", () => {
    const r = new Request("https://example.test/api/internal/db-health", {
      headers: { authorization: `Bearer ${SECRET}` },
    });
    expect(hasInternalSecret(r, SECRET)).toBe(false);
  });
});

describe("GET /api/internal/db-health (AC-23)", () => {
  const data = {
    latency_ms: 3.21,
    latest_migration: "0012_pgboss",
    pending_jobs: 4,
  };

  it("401 without the secret header, no-store + noindex, and the probe never runs", async () => {
    for (const secret of [undefined, "wrong"]) {
      const probe = vi.fn(async () => data);
      const response = await dbHealthResponse(
        request("/api/internal/db-health", "GET", secret),
        { secret: SECRET, probe, log: quiet() },
      );
      expect(response.status).toBe(401);
      expectInternalHeaders(response);
      expect(InternalError.parse(await response.json())).toEqual({
        ok: false,
        error: "unauthorized",
      });
      expect(probe).not.toHaveBeenCalled();
    }
  });

  it("200 with the secret: no-store, noindex, a DbHealthResponse body carrying the probe's latest_migration", async () => {
    const response = await dbHealthResponse(
      request("/api/internal/db-health", "GET", SECRET),
      { secret: SECRET, probe: async () => data, log: quiet() },
    );
    expect(response.status).toBe(200);
    expectInternalHeaders(response);
    const body = DbHealthResponse.parse(await response.json());
    expect(body).toEqual({ ok: true, ...data });
  });

  it("503 with a closed-set error when the database is unreachable, logging the class only", async () => {
    const lines: string[] = [];
    const response = await dbHealthResponse(
      request("/api/internal/db-health", "GET", SECRET),
      {
        secret: SECRET,
        probe: async () => {
          throw new Error("connect ECONNREFUSED postgres://user:pass@host/db");
        },
        log: createLogger({
          level: "debug",
          write: (line) => lines.push(line),
        }),
      },
    );
    expect(response.status).toBe(503);
    expectInternalHeaders(response);
    expect(await response.json()).toEqual({
      ok: false,
      error: "database_unavailable",
    });
    expect(lines.join("\n")).not.toContain("user:pass");
  });
});

describe("POST /api/internal/jobs/tick (spec 002 §5.2: counts only)", () => {
  const counts = { fetched: 3, completed: 2, failed: 0, rejected: 1 };

  it("401 without the secret, and the tick never runs", async () => {
    const tick = vi.fn(async () => counts);
    const response = await tickResponse(
      request("/api/internal/jobs/tick", "POST"),
      {
        secret: SECRET,
        tick,
        log: quiet(),
      },
    );
    expect(response.status).toBe(401);
    expectInternalHeaders(response);
    expect(tick).not.toHaveBeenCalled();
  });

  it("200 with the secret: no-store, noindex, the counts and nothing else", async () => {
    const response = await tickResponse(
      request("/api/internal/jobs/tick", "POST", SECRET),
      { secret: SECRET, tick: async () => counts, log: quiet() },
    );
    expect(response.status).toBe(200);
    expectInternalHeaders(response);
    expect(TickResponse.parse(await response.json())).toEqual({
      ok: true,
      ...counts,
    });
  });

  it("503 with a closed-set error when the tick throws", async () => {
    const response = await tickResponse(
      request("/api/internal/jobs/tick", "POST", SECRET),
      {
        secret: SECRET,
        tick: async () => {
          throw new Error("pg-boss database requires migrations");
        },
        log: quiet(),
      },
    );
    expect(response.status).toBe(503);
    expectInternalHeaders(response);
    expect(await response.json()).toEqual({ ok: false, error: "tick_failed" });
  });
});

describe("robots (spec 001 §6, spec 002 §6 'Crawl efficiency')", () => {
  it("both internal paths sit inside the /api/ disallow", () => {
    expect(DISALLOWED_PATHS).toContain("/api/");
    for (const path of ["/api/internal/db-health", "/api/internal/jobs/tick"]) {
      expect(
        DISALLOWED_PATHS.some(
          (rule) => !rule.includes("*") && path.startsWith(rule),
        ),
        path,
      ).toBe(true);
    }
  });
});

const { probe, tick, ensure, enqueue, heartbeat, QUEUE_DB } = vi.hoisted(
  () => ({
    probe: vi.fn(),
    tick: vi.fn(),
    ensure: vi.fn(),
    enqueue: vi.fn(),
    heartbeat: vi.fn(),
    // Spec 025 AC-27 (TASK-489): the tick pings the heartbeat after `runTick`, over pg-boss's db.
    QUEUE_DB: { executeSql: () => Promise.resolve({ rows: [] }) },
  }),
);

vi.mock("server-only", () => ({}));
vi.mock("@/modules/ops", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/ops")>()),
  tickHeartbeat: (...args: unknown[]) => heartbeat(...args),
}));
vi.mock("@/jobs/runtime", () => ({
  withBoss: async (fn: (boss: unknown) => Promise<unknown>) =>
    fn({ boss: true, getDb: () => QUEUE_DB }),
  probeDbHealth: (...args: unknown[]) => probe(...args),
  ensureQueues: (...args: unknown[]) => ensure(...args),
  enqueue: (...args: unknown[]) => enqueue(...args),
  runTick: (...args: unknown[]) => tick(...args),
}));

describe("the route files, as Next loads them", () => {
  beforeAll(() => {
    stubExampleEnv();
  });
  beforeEach(() => {
    probe.mockReset().mockResolvedValue({
      latency_ms: 1,
      latest_migration: "0012_pgboss",
      pending_jobs: 0,
    });
    tick
      .mockReset()
      .mockResolvedValue({ fetched: 0, completed: 0, failed: 0, rejected: 0 });
    ensure.mockReset().mockResolvedValue(undefined);
    enqueue.mockReset().mockResolvedValue("job-1");
  });

  it("db-health: GET only, force-dynamic, gated by INTERNAL_CRON_SECRET from the env contract", async () => {
    const route = await import("../../src/app/api/internal/db-health/route");
    expect(Object.keys(route).sort()).toEqual(["GET", "dynamic", "revalidate"]);
    expect(route.dynamic).toBe("force-dynamic");
    const denied = await route.GET(
      request("/api/internal/db-health", "GET", "nope"),
    );
    expect(denied.status).toBe(401);
    expect(probe).not.toHaveBeenCalled();
    const allowed = await route.GET(
      request("/api/internal/db-health", "GET", SECRET),
    );
    expect(allowed.status).toBe(200);
    expect(probe).toHaveBeenCalledTimes(1);
    expect(DbHealthResponse.parse(await allowed.json()).latest_migration).toBe(
      "0012_pgboss",
    );
  });

  it("tick: POST only, ensures the registered queues, then ticks with the production handlers", async () => {
    const route = await import("../../src/app/api/internal/jobs/tick/route");
    const { JOB_HANDLERS } = await import("../../src/jobs/handlers");
    expect(Object.keys(route).sort()).toEqual([
      "POST",
      "dynamic",
      "revalidate",
    ]);
    const denied = await route.POST(request("/api/internal/jobs/tick", "POST"));
    expect(denied.status).toBe(401);
    expect(tick).not.toHaveBeenCalled();
    const allowed = await route.POST(
      request("/api/internal/jobs/tick", "POST", SECRET),
    );
    expect(allowed.status).toBe(200);
    expect(ensure).toHaveBeenCalledTimes(1);
    // Spec 013 §5.2 (TASK-254, TASK-258): every tick enqueues one outbox.dispatch and one
    // payments.production_start, and spec 022a §5.2 (TASK-369) one order.close_sweep under its
    // singletonKey, spec 016 §5.2 (TASK-328) one routing.sla_watch under its own, and spec 018
    // §11 (TASK-342) one invoice.render_sweep under its own, before it ticks, so the same tick
    // consumes them; spec 030a §5.2 (TASK-364) adds payouts.close and payouts.watch, each under a
    // key unique for an hour; spec 013 §11 (TASK-264) one payments.monitor under its own key.
    // Spec 021 (TASK-493) adds one risk.monitor a minute; spec 022a (TASK-370) one review.request
    // a minute, and (TASK-372) partners.rating_refresh only in the 03:00 UTC hour, which this
    // real-clock test leaves out of the ordered list (TASK-522).
    // Spec 018 §5.2 (TASK-345) adds privacy.resume hourly and privacy.sla_check daily; spec 049
    // (TASK-481) subscription.materialise and subscription.expire_unpaid hourly, and
    // subscription.complete daily; (TASK-483) subscription.notify a minute; spec 045 (TASK-405)
    // search.rank_signals hourly.
    const nightly = enqueue.mock.calls.filter(
      (call) => call[1] === "partners.rating_refresh",
    );
    expect(nightly).toHaveLength(new Date().getUTCHours() === 3 ? 1 : 0);
    // Spec 046 (TASK-454): merchant.feed.verify only from 04:00 Amsterdam; the clock is pinned in
    // the next case.
    const feedCheck = enqueue.mock.calls.filter(
      (call) => call[1] === "merchant.feed.verify",
    );
    // Spec 024 (TASK-499): capacity.watch a minute, peak.readiness daily from 07:00 UTC, and the
    // cutoff purge plan only on a quarter hour, which this real-clock test leaves out of the list.
    const cutoffPlan = enqueue.mock.calls.filter(
      (call) => call[1] === "delivery.cutoff_purge",
    );
    expect(cutoffPlan).toHaveLength(
      new Date().getUTCMinutes() % 15 === 0 ? 1 : 0,
    );
    expect(enqueue).toHaveBeenCalledTimes(
      27 + nightly.length + feedCheck.length + cutoffPlan.length,
    );
    expect(
      enqueue.mock.calls
        .filter(
          (call) =>
            call[1] !== "partners.rating_refresh" &&
            call[1] !== "merchant.feed.verify" &&
            call[1] !== "delivery.cutoff_purge",
        )
        .map((call) => call.slice(1)),
    ).toEqual([
      ["outbox.dispatch", {}, { requestId: "system:jobs.tick" }],
      ["payments.production_start", {}, { requestId: "system:jobs.tick" }],
      [
        "payments.monitor",
        {},
        { requestId: "system:jobs.tick", singletonKey: "payments.monitor" },
      ],
      [
        "order.close_sweep",
        {},
        { requestId: "system:jobs.tick", singletonKey: "order.close_sweep" },
      ],
      [
        "review.request",
        {},
        { requestId: "system:jobs.tick", singletonKey: "review.request" },
      ],
      [
        "routing.sla_watch",
        {},
        { requestId: "system:jobs.tick", singletonKey: "routing.sla_watch" },
      ],
      [
        "subscription.notify",
        {},
        { requestId: "system:jobs.tick", singletonKey: "subscription.notify" },
      ],
      [
        "invoice.render_sweep",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "invoice.render_sweep",
        },
      ],
      [
        "payouts.close",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "payouts.close",
          singletonSeconds: 3600,
        },
      ],
      [
        "payouts.watch",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "payouts.watch",
          singletonSeconds: 3600,
        },
      ],
      // Spec 030b §5.2 (TASK-439): the balance-fact sweep, hourly.
      [
        "payments.balance_sweep",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "payments.balance_sweep",
          singletonSeconds: 3600,
        },
      ],
      // Spec 030b §14.5 (TASK-442): the contract review reminders, hourly.
      [
        "partners.contract_reminders",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "partners.contract_reminders",
          singletonSeconds: 3600,
        },
      ],
      // Spec 049 §5.2 (TASK-481): deliveries become orders, unpaid plans expire, hourly.
      [
        "subscription.materialise",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "subscription.materialise",
          singletonSeconds: 3600,
        },
      ],
      [
        "subscription.expire_unpaid",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "subscription.expire_unpaid",
          singletonSeconds: 3600,
        },
      ],
      // Spec 045 §5.2 (TASK-405): every country's margin bands, hourly.
      [
        "search.rank_signals",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "search.rank_signals",
          singletonSeconds: 3600,
        },
      ],
      // Spec 025 §5.2 (TASK-489): the alert monitors and the escalation pass.
      [
        "alerts.monitor",
        {},
        { requestId: "system:jobs.tick", singletonKey: "alerts.monitor" },
      ],
      [
        "alerts.escalate",
        {},
        { requestId: "system:jobs.tick", singletonKey: "alerts.escalate" },
      ],
      // Spec 021 §5.2 (TASK-493): the card-testing check, once a minute.
      [
        "risk.monitor",
        {},
        { requestId: "system:jobs.tick", singletonKey: "risk.monitor" },
      ],
      // Spec 024 §5.2 (TASK-499): the capacity watch a minute, the peak digests daily from 07:00.
      [
        "capacity.watch",
        {},
        { requestId: "system:jobs.tick", singletonKey: "capacity.watch" },
      ],
      [
        "peak.readiness",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "peak.readiness",
          singletonSeconds: 86_400,
          startAfter: expect.any(Date),
        },
      ],
      // Spec 034 §5.2 (TASK-450): the basket reminder scan, every 10 minutes.
      [
        "basket-reminders.scan",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "basket-reminders.scan",
          singletonSeconds: 600,
        },
      ],
      // Spec 018 §14 C.7.4 (TASK-353): the occasion reminders, once per UTC day, from 07:00.
      [
        "reminders.daily",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "reminders.daily",
          singletonSeconds: 86_400,
          startAfter: expect.any(Date),
        },
      ],
      // Spec 018 §5.2 (TASK-345): the waiting erasures hourly, the privacy deadlines daily.
      [
        "privacy.resume",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "privacy.resume",
          singletonSeconds: 3600,
        },
      ],
      [
        "privacy.sla_check",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "privacy.sla_check",
          singletonSeconds: 86_400,
        },
      ],
      // Spec 049 §5.2 (TASK-481): finished plans complete, once per UTC day.
      [
        "subscription.complete",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "subscription.complete",
          singletonSeconds: 86_400,
        },
      ],
      // Spec 002 §5.2, AC-24 (TASK-029): the Neon usage sample, once per UTC day.
      [
        "neon.usage_probe",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "neon.usage_probe",
          singletonSeconds: 86_400,
        },
      ],
      // Spec 050 §5.2 (TASK-484): store credit expiry, once per UTC day from 00:05.
      [
        "referrals.credit_expiry",
        {},
        {
          requestId: "system:jobs.tick",
          singletonKey: "referrals.credit_expiry",
          singletonSeconds: 86_400,
          startAfter: expect.any(Date),
        },
      ],
    ]);
    const daily = enqueue.mock.calls.find(
      (call) => call[1] === "reminders.daily",
    )?.[3] as { startAfter: Date } | undefined;
    const today = new Date().toISOString().slice(0, 10);
    expect(daily?.startAfter.toISOString()).toBe(`${today}T07:00:00.000Z`);
    for (const order of enqueue.mock.invocationCallOrder) {
      expect(order).toBeLessThan(tick.mock.invocationCallOrder[0] ?? 0);
    }
    expect(tick).toHaveBeenCalledTimes(1);
    // Identity, not deep equality: `JOB_HANDLERS` is `{}` today, so `toHaveBeenCalledWith` would
    // also pass for a route that ticked with a fresh `{}` (breaker hole 7, U39).
    const [boss, handlers] = tick.mock.calls[0] as [unknown, unknown];
    expect(boss).toMatchObject({ boss: true });
    // AC-27: one heartbeat after the tick, over the tick's own queue connection.
    expect(heartbeat).toHaveBeenCalledTimes(1);
    expect(heartbeat.mock.calls[0]?.[0]).toBe(QUEUE_DB);
    expect(heartbeat.mock.invocationCallOrder[0] ?? 0).toBeGreaterThan(
      tick.mock.invocationCallOrder[0] ?? 0,
    );
    expect(handlers).toBe(JOB_HANDLERS);
  });

  it("tick: enqueues merchant.feed.verify once per Amsterdam date, from 04:00 there (spec 046, TASK-454)", async () => {
    const route = await import("../../src/app/api/internal/jobs/tick/route");
    const feedChecks = async (instant: string): Promise<unknown[][]> => {
      enqueue.mockClear();
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(instant) });
      try {
        await route.POST(request("/api/internal/jobs/tick", "POST", SECRET));
      } finally {
        vi.useRealTimers();
      }
      return enqueue.mock.calls
        .filter((call) => call[1] === "merchant.feed.verify")
        .map((call) => call.slice(1));
    };
    const keyed = (date: string): unknown[][] => [
      [
        "merchant.feed.verify",
        { date },
        {
          requestId: "system:jobs.tick",
          singletonKey: `merchant.feed.verify:${date}`,
          singletonSeconds: 86_400,
        },
      ],
    ];
    // Winter (CET, UTC+1): 03:59 there is not yet, 04:00 is, 23:59 is still that date.
    expect(await feedChecks("2027-01-15T02:59:00.000Z")).toEqual([]);
    expect(await feedChecks("2027-01-15T03:00:00.000Z")).toEqual(
      keyed("2027-01-15"),
    );
    expect(await feedChecks("2027-01-15T22:59:00.000Z")).toEqual(
      keyed("2027-01-15"),
    );
    // Summer (CEST, UTC+2): 04:00 there is 02:00 UTC.
    expect(await feedChecks("2027-07-15T01:59:00.000Z")).toEqual([]);
    expect(await feedChecks("2027-07-15T02:00:00.000Z")).toEqual(
      keyed("2027-07-15"),
    );
  });
});
