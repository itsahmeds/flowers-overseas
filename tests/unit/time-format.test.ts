/**
 * The countdown's clock helpers (spec 004 §14 A-founder-2026-10-24a item 10, AC-110; TASK-393):
 * `formatDuration()` in hours and minutes, or minutes under an hour, the same text through
 * `Intl.DurationFormat` and through its `NumberFormat` + `ListFormat` fallback, the server's and
 * the browser's entry alike; and `isoDayIn()`, the calendar day in a zone across DST nights.
 */
import { afterEach, describe, expect, it } from "vitest";

import { formatDuration } from "../../src/modules/i18n/format.ts";
import {
  formatDuration as formatDurationClient,
  isoDayIn,
} from "../../src/modules/i18n/client.ts";

const LOCALES = ["en", "en-gb", "de", "pl"] as const;

/** `Intl.DurationFormat` taken away for one test, so the fallback runs. */
const intl = Intl as { DurationFormat?: unknown };
const engineDurationFormat = intl.DurationFormat;
afterEach(() => {
  intl.DurationFormat = engineDurationFormat;
});

describe("formatDuration (item 10's duration)", () => {
  it("speaks AC-110's four hours in `en` as the hours alone", () => {
    expect(formatDuration(240, "en")).toBe("4 hrs");
  });

  it("joins hours and minutes, and gives minutes alone under an hour", () => {
    expect(formatDuration(200, "en")).toBe("3 hrs, 20 mins");
    expect(formatDuration(45, "en")).toBe("45 mins");
    expect(formatDuration(1, "en")).toBe("1 min");
    expect(formatDuration(200, "de")).toBe("3 Std., 20 Min.");
    expect(formatDuration(200, "pl")).toBe("3 godz. i 20 min");
  });

  it("renders the same text without `Intl.DurationFormat` (the fallback)", () => {
    const cases = [1, 45, 60, 200, 1439];
    const engine = LOCALES.flatMap((locale) =>
      cases.map((minutes) => formatDuration(minutes, locale)),
    );
    intl.DurationFormat = undefined;
    expect(
      LOCALES.flatMap((locale) =>
        cases.map((minutes) => formatDuration(minutes, locale)),
      ),
    ).toEqual(engine);
  });

  it("is the same string from the browser's entry", () => {
    for (const locale of LOCALES) {
      expect(formatDurationClient(200, locale), locale).toBe(
        formatDuration(200, locale),
      );
    }
  });

  it("refuses less than a minute and a fraction", () => {
    expect(() => formatDuration(0, "en")).toThrow(RangeError);
    expect(() => formatDuration(1.5, "en")).toThrow(RangeError);
    expect(() => formatDurationClient(5, "xx")).toThrow(/unknown locale/u);
  });
});

describe("isoDayIn (the calendar day in a zone)", () => {
  it("reads the day in the named zone, not the process's", () => {
    const instant = new Date("2026-11-28T23:30:00Z");
    expect(isoDayIn(instant, "Europe/Warsaw")).toBe("2026-11-29");
    expect(isoDayIn(instant, "America/New_York")).toBe("2026-11-28");
    expect(isoDayIn(instant, "Pacific/Auckland")).toBe("2026-11-29");
  });

  it("holds the day on both DST nights in Warsaw", () => {
    // 00:30 CEST on the autumn Sunday, before the clocks go back, is still the 25th.
    expect(isoDayIn(new Date("2026-10-24T22:30:00Z"), "Europe/Warsaw")).toBe(
      "2026-10-25",
    );
    // 23:30 CET the same Sunday, after the extra hour, is still the 25th.
    expect(isoDayIn(new Date("2026-10-25T22:30:00Z"), "Europe/Warsaw")).toBe(
      "2026-10-25",
    );
    // 23:30 CEST on the spring Sunday (a 23-hour day) is still the 29th.
    expect(isoDayIn(new Date("2026-03-29T21:30:00Z"), "Europe/Warsaw")).toBe(
      "2026-03-29",
    );
  });
});
