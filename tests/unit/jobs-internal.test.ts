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

/**
 * The tick route's clock gates (TASK-655, JOBS-1): which of the four clock-gated jobs a tick at
 * one instant enqueues. Every other job is enqueued on every tick; three of them carry a
 * `startAfter` taken from the instant's UTC day.
 */
type TickGates = {
  /** `payments.ledger_check`: only in the 03:00 UTC hour (spec 014, TASK-501). */
  ledger: boolean;
  /** `partners.rating_refresh`: only in the 03:00 UTC hour (spec 022a, TASK-372). */
  rating: boolean;
  /** `delivery.cutoff_purge` plan: only on a quarter hour (spec 024, TASK-499). */
  cutoff: boolean;
  /** `merchant.feed.verify`: the Amsterdam date from 04:00 there, else `null` (spec 046). */
  feedDate: string | null;
};

const TICK_ID = "system:jobs.tick";

/** The exact ordered enqueue calls `(name, data, options)` of a tick on UTC day `utcDay`. */
function expectedTick(utcDay: string, gates: TickGates): unknown[][] {
  const at = (time: string): Date => new Date(`${utcDay}T${time}:00.000Z`);
  const keyed = (name: string): unknown[] => [
    name,
    {},
    { requestId: TICK_ID, singletonKey: name },
  ];
  const hourly = (name: string): unknown[] => [
    name,
    {},
    { requestId: TICK_ID, singletonKey: name, singletonSeconds: 3600 },
  ];
  const daily = (name: string): unknown[] => [
    name,
    {},
    { requestId: TICK_ID, singletonKey: name, singletonSeconds: 86_400 },
  ];
  return [
    // Spec 013 §5.2 (TASK-254, TASK-258, TASK-264), spec 022a (TASK-369, TASK-370): a minute.
    ["outbox.dispatch", {}, { requestId: TICK_ID }],
    ["payments.production_start", {}, { requestId: TICK_ID }],
    keyed("payments.monitor"),
    keyed("order.close_sweep"),
    keyed("review.request"),
    // Spec 014 §5.2 (TASK-501): the payment ledger check, in the 03:00 UTC hour only.
    ...(gates.ledger
      ? [
          [
            "payments.ledger_check",
            {},
            {
              requestId: TICK_ID,
              singletonKey: "payments.ledger_check:daily",
              singletonSeconds: 86_400,
            },
          ],
        ]
      : []),
    // Spec 022a §5.2 (TASK-372): every florist's rating, in the 03:00 UTC hour only.
    ...(gates.rating
      ? [
          [
            "partners.rating_refresh",
            {},
            {
              requestId: TICK_ID,
              singletonKey: "partners.rating_refresh:nightly",
              singletonSeconds: 86_400,
            },
          ],
        ]
      : []),
    // Spec 016 §5.2 (TASK-328), spec 049 (TASK-483), spec 018 §11 (TASK-342): a minute.
    keyed("routing.sla_watch"),
    keyed("subscription.notify"),
    keyed("invoice.render_sweep"),
    // Spec 030a (TASK-364), 030b (TASK-439, TASK-442), 049 (TASK-481), 045 (TASK-405): hourly.
    hourly("payouts.close"),
    hourly("payouts.watch"),
    hourly("payments.balance_sweep"),
    hourly("partners.contract_reminders"),
    hourly("subscription.materialise"),
    hourly("subscription.expire_unpaid"),
    hourly("search.rank_signals"),
    // Spec 025 §5.2 (TASK-489), spec 021 §5.2 (TASK-493), spec 024 (TASK-499): a minute.
    keyed("alerts.monitor"),
    keyed("alerts.escalate"),
    keyed("risk.monitor"),
    keyed("capacity.watch"),
    // Spec 024 §5.2 (TASK-499): the peak digests, once per UTC day, from 07:00 UTC.
    [
      "peak.readiness",
      {},
      {
        requestId: TICK_ID,
        singletonKey: "peak.readiness",
        singletonSeconds: 86_400,
        startAfter: at("07:00"),
      },
    ],
    // Spec 024 §5.2 (TASK-499): the cutoff purge plan, on a quarter hour only.
    ...(gates.cutoff
      ? [
          [
            "delivery.cutoff_purge",
            {},
            { requestId: TICK_ID, singletonKey: "plan" },
          ],
        ]
      : []),
    // Spec 034 §5.2 (TASK-450): the basket reminder scan, every 10 minutes.
    [
      "basket-reminders.scan",
      {},
      {
        requestId: TICK_ID,
        singletonKey: "basket-reminders.scan",
        singletonSeconds: 600,
      },
    ],
    // Spec 018 §14 C.7.4 (TASK-353): the occasion reminders, once per UTC day, from 07:00.
    [
      "reminders.daily",
      {},
      {
        requestId: TICK_ID,
        singletonKey: "reminders.daily",
        singletonSeconds: 86_400,
        startAfter: at("07:00"),
      },
    ],
    // Spec 018 §5.2 (TASK-345): the waiting erasures hourly, the privacy deadlines daily.
    hourly("privacy.resume"),
    daily("privacy.sla_check"),
    // Spec 049 §5.2 (TASK-481): finished plans complete, once per UTC day.
    daily("subscription.complete"),
    // Spec 046 §5.2 (TASK-454): the feed parity check, once per Amsterdam date from 04:00 there.
    ...(gates.feedDate === null
      ? []
      : [
          [
            "merchant.feed.verify",
            { date: gates.feedDate },
            {
              requestId: TICK_ID,
              singletonKey: `merchant.feed.verify:${gates.feedDate}`,
              singletonSeconds: 86_400,
            },
          ],
        ]),
    // Spec 002 §5.2, AC-24 (TASK-029): the Neon usage sample, once per UTC day.
    daily("neon.usage_probe"),
    // Spec 050 §5.2 (TASK-484): store credit expiry, once per UTC day from 00:05.
    [
      "referrals.credit_expiry",
      {},
      {
        requestId: TICK_ID,
        singletonKey: "referrals.credit_expiry",
        singletonSeconds: 86_400,
        startAfter: at("00:05"),
      },
    ],
  ];
}

/** Every gate open: 03:00 UTC on 2027-01-15 is 04:00 in Amsterdam (CET) and a quarter hour. */
const ALL_GATES_OPEN: TickGates = {
  ledger: true,
  rating: true,
  cutoff: true,
  feedDate: "2027-01-15",
};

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
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-15T03:00:00.000Z"));
    const allowed = await route
      .POST(request("/api/internal/jobs/tick", "POST", SECRET))
      .finally(() => vi.useRealTimers());
    expect(allowed.status).toBe(200);
    expect(ensure).toHaveBeenCalledTimes(1);
    // Every enqueue, in order, at an instant that opens every clock gate (TASK-655): the clock is
    // pinned, so the list never depends on when CI runs. The gate case below closes each gate.
    expect(enqueue.mock.calls.map((call) => call.slice(1))).toEqual(
      expectedTick("2027-01-15", ALL_GATES_OPEN),
    );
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

  it("tick: enqueues exactly the jobs each clock gate opens, at pinned instants (TASK-655)", async () => {
    const route = await import("../../src/app/api/internal/jobs/tick/route");
    const tickAt = async (instant: string): Promise<unknown[][]> => {
      enqueue.mockClear();
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(instant));
      try {
        const response = await route.POST(
          request("/api/internal/jobs/tick", "POST", SECRET),
        );
        expect(response.status, instant).toBe(200);
      } finally {
        vi.useRealTimers();
      }
      return enqueue.mock.calls.map((call) => call.slice(1));
    };
    const none = { ledger: false, rating: false, cutoff: false };
    const nightly = { ledger: true, rating: true };
    // [instant, UTC day, the gates it opens, the literal count]. The gates: the 03:00 UTC hour
    // (ledger check, rating refresh), a quarter hour (cutoff plan), 04:00 Amsterdam and later
    // (feed check). peak.readiness and reminders.daily are enqueued on every tick with a
    // startAfter of 07:00 on the UTC day, so 06:59, 07:00 and 07:01 change only the payload.
    const cases: [string, string, TickGates, number][] = [
      // Winter (CET, UTC+1).
      [
        "2027-01-15T02:59:00.000Z",
        "2027-01-15",
        { ...none, feedDate: null },
        27,
      ],
      [
        "2027-01-15T02:45:00.000Z",
        "2027-01-15",
        { ...none, cutoff: true, feedDate: null },
        28,
      ],
      ["2027-01-15T03:00:00.000Z", "2027-01-15", ALL_GATES_OPEN, 31],
      // The instant of main run 48705962084's red: 03:30 UTC opens every gate.
      ["2027-01-15T03:30:00.000Z", "2027-01-15", ALL_GATES_OPEN, 31],
      [
        "2027-01-15T03:37:00.000Z",
        "2027-01-15",
        { ...nightly, cutoff: false, feedDate: "2027-01-15" },
        30,
      ],
      [
        "2027-01-15T03:59:00.000Z",
        "2027-01-15",
        { ...nightly, cutoff: false, feedDate: "2027-01-15" },
        30,
      ],
      [
        "2027-01-15T04:00:00.000Z",
        "2027-01-15",
        { ...none, cutoff: true, feedDate: "2027-01-15" },
        29,
      ],
      [
        "2027-01-15T06:59:00.000Z",
        "2027-01-15",
        { ...none, feedDate: "2027-01-15" },
        28,
      ],
      [
        "2027-01-15T07:00:00.000Z",
        "2027-01-15",
        { ...none, cutoff: true, feedDate: "2027-01-15" },
        29,
      ],
      [
        "2027-01-15T07:01:00.000Z",
        "2027-01-15",
        { ...none, feedDate: "2027-01-15" },
        28,
      ],
      // 23:59 UTC is 00:59 on the next Amsterdam date: no feed check until 04:00 there.
      [
        "2027-01-15T23:59:00.000Z",
        "2027-01-15",
        { ...none, feedDate: null },
        27,
      ],
      [
        "2027-01-16T00:00:00.000Z",
        "2027-01-16",
        { ...none, cutoff: true, feedDate: null },
        28,
      ],
      // Summer (CEST, UTC+2): 04:00 Amsterdam is 02:00 UTC, an hour before the nightly jobs.
      [
        "2027-07-15T01:59:00.000Z",
        "2027-07-15",
        { ...none, feedDate: null },
        27,
      ],
      [
        "2027-07-15T02:00:00.000Z",
        "2027-07-15",
        { ...none, cutoff: true, feedDate: "2027-07-15" },
        29,
      ],
      [
        "2027-07-15T03:15:00.000Z",
        "2027-07-15",
        { ...nightly, cutoff: true, feedDate: "2027-07-15" },
        31,
      ],
      // The DST nights: spring forward 2027-03-28 and fall back 2027-10-31, both at 01:00 UTC.
      [
        "2027-03-28T01:59:00.000Z",
        "2027-03-28",
        { ...none, feedDate: null },
        27,
      ],
      [
        "2027-03-28T02:00:00.000Z",
        "2027-03-28",
        { ...none, cutoff: true, feedDate: "2027-03-28" },
        29,
      ],
      [
        "2027-10-31T02:59:00.000Z",
        "2027-10-31",
        { ...none, feedDate: null },
        27,
      ],
      [
        "2027-10-31T03:00:00.000Z",
        "2027-10-31",
        { ...nightly, cutoff: true, feedDate: "2027-10-31" },
        31,
      ],
    ];
    for (const [instant, utcDay, gates, count] of cases) {
      const calls = await tickAt(instant);
      expect(calls, instant).toHaveLength(count);
      expect(calls, instant).toEqual(expectedTick(utcDay, gates));
    }
  });
});
