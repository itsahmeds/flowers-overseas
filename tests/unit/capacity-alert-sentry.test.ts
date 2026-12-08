/**
 * Spec 024 TASK-499, TASK-527, unit layer: the capacity alerter (AC-25, AC-33; spec 025's
 * registry). A2 goes once per (country, date, threshold); only an A2 this call sent raises the
 * threshold's registered alert, `capacity.threshold_80` or `capacity.threshold_100`, with the
 * country and date as its sub-key and counts only. Through the real `raiseAlert`, its Sentry event
 * carries the same counts and survives `beforeSend` unchanged because none of it is personal.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@sentry/nextjs", () => ({
  captureMessage: vi.fn(),
  getCurrentScope: () => ({ setTag: () => undefined }),
}));
vi.mock("@/modules/notifications", () => ({
  sendOpsJobNotification: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  withSystemContext: (_job: string, fn: (db: unknown) => unknown) =>
    fn({ execute: () => Promise.resolve([]) }),
}));

const { CAPACITY_ALERT_NAMES, capacityAlertInput, capacityAlerter } =
  await import("../../src/jobs/capacity.ts");
const { beforeSend } = await import("../../src/lib/sentry.ts");
const { ALERT_REGISTRY, baseSeverity, raiseAlert } =
  await import("../../src/modules/ops/index.ts");
const { createLogger } = await import("../../src/lib/logger.ts");

const CROSSED = {
  iso2: "PL",
  date: "2027-02-14",
  threshold: 80,
  held: 8,
  effective: 10,
} as const;

describe("capacityAlerter (AC-25, AC-33; TASK-527)", () => {
  const sendA2 = vi.fn<(jobId: string) => Promise<number>>();
  const raise = vi.fn<(name: string, input: unknown) => Promise<void>>(() =>
    Promise.resolve(),
  );
  const alert = capacityAlerter({ sendA2, raise });

  beforeEach(() => {
    sendA2.mockReset();
    raise.mockClear();
  });

  it("sends A2 keyed by country, date and threshold, then raises the threshold's alert", async () => {
    sendA2.mockResolvedValueOnce(1);
    expect(await alert(CROSSED)).toBe(true);
    expect(sendA2).toHaveBeenCalledWith("PL:2027-02-14:80");
    expect(raise).toHaveBeenCalledTimes(1);
    expect(raise).toHaveBeenCalledWith("capacity.threshold_80", {
      subKey: "pl:2027-02-14",
      context: {
        country: "PL",
        delivery_date: "2027-02-14",
        percent: 80,
        held: 8,
        effective: 10,
      },
    });
  });

  it("raises `capacity.threshold_100` for a full date", async () => {
    sendA2.mockResolvedValueOnce(1);
    await alert({ ...CROSSED, threshold: 100, held: 10 });
    expect(sendA2).toHaveBeenCalledWith("PL:2027-02-14:100");
    expect(raise.mock.calls[0]?.[0]).toBe("capacity.threshold_100");
  });

  it("a repeat the pipeline already sent raises nothing", async () => {
    sendA2.mockResolvedValueOnce(0);
    expect(await alert(CROSSED)).toBe(false);
    expect(raise).not.toHaveBeenCalled();
  });

  it("an A2 that could not leave raises nothing and throws, so the next run tries again", async () => {
    sendA2.mockRejectedValueOnce(new Error("email held"));
    await expect(alert(CROSSED)).rejects.toThrow("email held");
    expect(raise).not.toHaveBeenCalled();
  });
});

describe("the capacity alerts in the registry (spec 025 §5.2; TASK-527)", () => {
  it("registers both thresholds as P3 site alerts with the peak-day runbook", () => {
    expect(CAPACITY_ALERT_NAMES).toEqual({
      80: "capacity.threshold_80",
      100: "capacity.threshold_100",
    });
    expect(baseSeverity("capacity.threshold_80", "site")).toBe("P3");
    expect(baseSeverity("capacity.threshold_100", "site")).toBe("P3");
    expect(ALERT_REGISTRY["capacity.threshold_80"].runbook).toBe(
      "docs/runbooks/peak-day.md#capacity-threshold-80",
    );
    expect(ALERT_REGISTRY["capacity.threshold_100"].runbook).toBe(
      "docs/runbooks/peak-day.md#capacity-threshold-100",
    );
  });

  it("the real raiseAlert accepts the input and sends one Sentry event with counts only", async () => {
    const sentry = vi.fn();
    const result = await raiseAlert(
      "capacity.threshold_80",
      capacityAlertInput(CROSSED),
      {
        transaction: () => Promise.reject(new Error("db down")),
        sentry,
        enqueue: () => Promise.resolve(),
        environment: "test",
        log: createLogger({ write: () => undefined }),
        strict: true,
      },
    );
    expect(result.outcome).toBe("record_failed");
    expect(result.fingerprint).toBe("capacity.threshold_80:site:pl:2027-02-14");
    expect(sentry).toHaveBeenCalledTimes(1);
    const [name, extra] = sentry.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    expect(name).toBe("capacity.threshold_80");
    expect(beforeSend({ extra }).extra).toEqual({
      component: "site",
      country: "PL",
      delivery_date: "2027-02-14",
      percent: 80,
      held: 8,
      effective: 10,
    });
  });
});
