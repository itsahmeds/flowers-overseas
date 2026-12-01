/**
 * Spec 024 TASK-499, unit layer: `sendCapacityAlert`'s Sentry half (AC-25, AC-33; T-33's
 * `beforeSend` fixture). One warning per A2 actually sent, none for a repeat the pipeline
 * refused; its `extra` is the country, the date, the threshold and two counts, and survives
 * `beforeSend` unchanged because none of it is personal.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const captureMessage = vi.fn();
vi.mock("@sentry/nextjs", () => ({
  captureMessage,
  getCurrentScope: () => ({ setTag: () => undefined }),
}));

const sendOpsJobNotification = vi.fn();
vi.mock("@/modules/notifications", () => ({ sendOpsJobNotification }));
vi.mock("@/lib/db", () => ({
  withSystemContext: (_job: string, fn: (db: unknown) => unknown) =>
    fn({ execute: () => Promise.resolve([]) }),
}));

const { sendCapacityAlert } = await import("../../src/jobs/capacity.ts");
const { beforeSend } = await import("../../src/lib/sentry.ts");

const CROSSED = {
  iso2: "PL",
  date: "2027-02-14",
  threshold: 80,
  held: 8,
  effective: 10,
} as const;

describe("sendCapacityAlert (AC-25, AC-33)", () => {
  beforeEach(() => {
    captureMessage.mockClear();
    sendOpsJobNotification.mockReset();
  });

  it("sends A2 keyed by country, date and threshold, and one warning with counts only", async () => {
    sendOpsJobNotification.mockResolvedValueOnce({ sent: 1, skipped: 0 });
    expect(await sendCapacityAlert(CROSSED)).toBe(true);
    expect(sendOpsJobNotification).toHaveBeenCalledWith(expect.anything(), {
      job: "capacity.watch",
      jobId: "PL:2027-02-14:80",
    });
    expect(captureMessage).toHaveBeenCalledTimes(1);
    const [message, event] = captureMessage.mock.calls[0] as [
      string,
      { extra: Record<string, unknown> },
    ];
    expect(message).toBe("capacity.threshold_crossed");
    expect(beforeSend({ extra: event.extra }).extra).toEqual({
      iso2: "PL",
      date: "2027-02-14",
      threshold: 80,
      held: 8,
      effective: 10,
    });
  });

  it("a repeat the pipeline already sent raises no second warning", async () => {
    sendOpsJobNotification.mockResolvedValueOnce({ sent: 0, skipped: 1 });
    expect(await sendCapacityAlert(CROSSED)).toBe(false);
    expect(captureMessage).not.toHaveBeenCalled();
  });
});
