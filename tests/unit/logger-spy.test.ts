/**
 * The AC-32 logger spy itself (spec 018 AC-32; TASK-343): fed each kind of datum AC-32 forbids, it
 * reports it, so a green spy run over T-08, T-25, T-28 and the account flows means the logger
 * received none, not that the spy saw nothing. Calls go through the spied module exactly as
 * `src/` reaches it (`logger`, `createLogger`, `child`), before the real logger's redaction.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createLogger, logger } from "@/lib/logger";

import {
  loggedCalls,
  piiFindings,
  resetLoggedCalls,
} from "../integration/support/logger-spy.ts";

vi.mock("@/lib/logger", async (importOriginal) => {
  const { spiedLoggerModule } =
    await import("../integration/support/logger-spy.ts");
  const real = await importOriginal<typeof import("@/lib/logger")>();
  return spiedLoggerModule({
    ...real,
    logger: real.createLogger({ write: () => undefined }),
  });
});

const MARKERS = {
  values: ["Zxqmarkername", "Zxqmarkerstreet 17", '"00-001"'],
};

describe("the AC-32 logger spy", () => {
  beforeEach(() => {
    resetLoggedCalls();
  });

  const cases: readonly [string, () => void][] = [
    ["an email", () => logger.info({ to: "zxq@example.test" }, "sent")],
    ["a phone", () => logger.warn({ contact: "+48 555 019 283" }, "x")],
    ["a name", () => logger.info({ recipient_name: "Zxqmarkername" }, "x")],
    ["a street", () => logger.error({ line: "Zxqmarkerstreet 17" }, "x")],
    ["a postcode", () => logger.info({ postcode: "00-001" }, "x")],
    [
      "a signed-link token",
      () =>
        logger.info(
          {
            link: "https://x.test/pl/track/eyJwdWJsaWNUb2tlbiI6IngifQ.AAAAAAAAAAAAAAAAAAAAAA",
          },
          "x",
        ),
    ],
    [
      "a sign-in token",
      () => logger.info({ value: `buyer.${"A".repeat(43)}` }, "x"),
    ],
    [
      "an email in the message, through a child",
      () =>
        logger
          .child({ request_id: crypto.randomUUID() })
          .info({}, "to zxq@example.test"),
    ],
    [
      "a name in a created logger's bindings",
      () =>
        createLogger({
          bindings: { who: "Zxqmarkername" },
          write: () => undefined,
        }).info({}, "x"),
    ],
  ];

  for (const [name, leak] of cases) {
    it(`reports ${name}`, () => {
      leak();
      expect(loggedCalls()).toHaveLength(1);
      expect(piiFindings(loggedCalls(), MARKERS)).not.toEqual([]);
    });
  }

  it("reports nothing for a clean line with ids, outcomes and dates", () => {
    logger.info(
      {
        order_id: "6f1d3c2a-8b4e-4c1d-9a7f-2e5b8c9d0a11",
        outcome: "sent",
        at: new Date("2026-10-25T05:00:00Z"),
        amount_minor: 18_900,
      },
      "tracking.lookup",
    );
    expect(loggedCalls()).toHaveLength(1);
    expect(piiFindings(loggedCalls(), MARKERS)).toEqual([]);
  });
});
