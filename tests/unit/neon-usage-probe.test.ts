/**
 * T-24 (unit half) — `neon.usage_probe` against a mocked Neon API at 50, 70 and 90 % of the free
 * plan's cap, and with no key (spec 002 AC-24; TASK-029). The idempotent-per-day write is the
 * integration half (`tests/integration/neon-usage-probe.test.ts`).
 */
import { describe, expect, it, vi } from "vitest";

import {
  NEON_FREE_PLAN,
  runNeonUsageProbe,
  type UsageProbeDeps,
  type UsageSample,
} from "../../src/jobs/neon-usage-probe";

const NOW = new Date("2026-12-08T04:00:00.000Z");
const CAP = NEON_FREE_PLAN.computeSecondsCap;

function neonBody(computeSeconds: number, storageBytes = 50_000_000) {
  return {
    project: {
      id: "fo-project",
      compute_time_seconds: computeSeconds,
      synthetic_storage_size: storageBytes,
      consumption_period_start: "2026-12-01T00:00:00Z",
      unrelated: "ignored",
    },
  };
}

function harness(
  body: unknown,
  overrides: Partial<UsageProbeDeps> = {},
  status = 200,
) {
  const writes: UsageSample[] = [];
  const log = { info: vi.fn(), warn: vi.fn() };
  const captureWarning = vi.fn();
  const fetchMock = vi.fn(() =>
    Promise.resolve(new Response(JSON.stringify(body), { status })),
  );
  const deps: UsageProbeDeps = {
    apiKey: "neon-key",
    projectId: "fo-project",
    now: NOW,
    fetch: fetchMock as unknown as typeof fetch,
    writeSample: (sample) => {
      writes.push(sample);
      return Promise.resolve();
    },
    log,
    captureWarning,
    ...overrides,
  };
  return { deps, writes, log, captureWarning, fetchMock };
}

describe("neon.usage_probe (AC-24, T-24)", () => {
  it("at 50 % writes one sample and logs info only", async () => {
    const h = harness(neonBody(180_000));
    const result = await runNeonUsageProbe(h.deps);
    expect(result).toMatchObject({
      status: "sampled",
      percent: 50,
      level: "ok",
    });
    expect(h.writes).toEqual([
      {
        capturedAt: NOW,
        periodStart: "2026-12-01",
        computeSecondsUsed: 180_000,
        computeSecondsCap: 360_000,
        storageBytes: 50_000_000,
      },
    ]);
    expect(h.log.info).toHaveBeenCalledTimes(1);
    expect(h.log.warn).not.toHaveBeenCalled();
    expect(h.captureWarning).not.toHaveBeenCalled();
  });

  it("at 70 % warns and sends the 70 signal", async () => {
    const h = harness(neonBody(252_000));
    const result = await runNeonUsageProbe(h.deps);
    expect(result).toMatchObject({ level: "warn_70", percent: 70 });
    expect(h.writes).toHaveLength(1);
    expect(h.log.warn).toHaveBeenCalledTimes(1);
    expect(h.captureWarning).toHaveBeenCalledTimes(1);
    expect(h.captureWarning.mock.calls[0]?.[0]).toBe("neon.usage_70");
  });

  it("just under 70 % stays ok", async () => {
    const h = harness(neonBody(248_400));
    expect(await runNeonUsageProbe(h.deps)).toMatchObject({ level: "ok" });
    expect(h.log.warn).not.toHaveBeenCalled();
  });

  it("at 90 % warns and sends the 90 signal", async () => {
    const h = harness(neonBody(324_000));
    const result = await runNeonUsageProbe(h.deps);
    expect(result).toMatchObject({ level: "warn_90", percent: 90 });
    expect(h.captureWarning.mock.calls[0]?.[0]).toBe("neon.usage_90");
  });

  it("storage near its cap warns even when compute is low", async () => {
    const h = harness(neonBody(36_000, 950_000_000));
    expect(await runNeonUsageProbe(h.deps)).toMatchObject({
      level: "warn_90",
      percent: 95,
    });
  });

  it("calls the project endpoint with the bearer key", async () => {
    const h = harness(neonBody(0));
    await runNeonUsageProbe(h.deps);
    const [url, init] = h.fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://console.neon.tech/api/v2/projects/fo-project");
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer neon-key",
    );
  });

  it.each([
    ["NEON_API_KEY", { apiKey: undefined }],
    ["NEON_API_KEY empty", { apiKey: "" }],
    ["NEON_PROJECT_ID", { projectId: undefined }],
  ] as const)(
    "without %s logs one info line, calls nothing, writes nothing, and succeeds",
    async (_name, missing) => {
      const h = harness(neonBody(CAP), missing);
      await expect(runNeonUsageProbe(h.deps)).resolves.toEqual({
        status: "skipped",
        reason: "no_api_key",
      });
      expect(h.log.info).toHaveBeenCalledTimes(1);
      expect(h.log.warn).not.toHaveBeenCalled();
      expect(h.fetchMock).not.toHaveBeenCalled();
      expect(h.writes).toEqual([]);
    },
  );

  it("an API error throws (pg-boss retries) and writes nothing", async () => {
    const h = harness({ message: "unauthorized" }, {}, 401);
    await expect(runNeonUsageProbe(h.deps)).rejects.toThrow("401");
    expect(h.writes).toEqual([]);
  });

  it("a body without the usage fields throws and writes nothing", async () => {
    const h = harness({ project: { id: "fo-project" } });
    await expect(runNeonUsageProbe(h.deps)).rejects.toThrow();
    expect(h.writes).toEqual([]);
  });
});
