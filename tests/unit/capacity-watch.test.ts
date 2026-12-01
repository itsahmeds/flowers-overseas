/**
 * Spec 024 TASK-499, unit layer: the capacity jobs' pure rules and the founder's A2 and A3.
 *
 *  - `thresholdsReached` / `watchVerdict` (AC-25, AC-21): 80 % is reached at exactly 8 of 10,
 *    nothing without effective capacity; a recorded threshold is never new again; a reopening is
 *    a state change.
 *  - `readinessLead` (AC-26): exactly 14 or 3 days, across a DST change.
 *  - `cutoffPurgeInstants` (§5.2 `delivery.cutoff_purge`): the spring-forward night in Warsaw
 *    (a 02:30 order-by that does not exist purges at 03:30 summer time), the autumn night (a
 *    02:30 order-by that exists twice purges at the first), strictly after `now`, inclusive at the
 *    horizon.
 *  - A2 and A3 (AC-25, AC-26, AC-33): the country, the date, the counts, the link; shop codes for
 *    florists; the flags; nothing about a person.
 */
import { describe, expect, it } from "vitest";

import { countryAdminHref } from "@/modules/admin/country-links";
import { adminT } from "@/modules/admin/messages";
import { orderDetailHref } from "@/modules/admin/orders";
import type { DayCapacity } from "@/modules/geo";
import {
  UNWATCHED,
  cutoffPurgeInstants,
  readinessLead,
  thresholdsReached,
  watchVerdict,
} from "@/modules/geo/delivery/watch";
import {
  renderCapacityThreshold,
  renderPeakReadiness,
} from "@/modules/notifications/emails";

const ORIGIN = "https://flowersoverseas.com";
const COPY = {
  t: adminT as unknown as (
    key: string,
    values?: Readonly<Record<string, string>>,
  ) => string,
  orderHref: orderDetailHref,
  countryHref: countryAdminHref,
};

function day(held: number, effective: number): DayCapacity {
  const remaining = Math.max(0, effective - held);
  return {
    date: "2027-02-14",
    floristCapacity: effective,
    orderCap: null,
    effective,
    held,
    remaining,
    state: effective === 0 ? "noFlorists" : remaining === 0 ? "full" : "open",
  };
}

describe("thresholdsReached (AC-25)", () => {
  it.each([
    [7, 10, []],
    [8, 10, [80]],
    [9, 10, [80]],
    [10, 10, [80, 100]],
    [11, 10, [80, 100]],
    [4, 5, [80]],
    [2, 3, []],
    [0, 0, []],
  ])("held %i of %i reaches %j", (held, effective, expected) => {
    expect(thresholdsReached({ held, effective })).toEqual(expected);
  });
});

describe("watchVerdict (AC-21, AC-25)", () => {
  it("a full date never recorded is a state change and both thresholds are new", () => {
    expect(watchVerdict(UNWATCHED, day(10, 10))).toEqual({
      date: "2027-02-14",
      state: "full",
      stateChanged: true,
      newThresholds: [80, 100],
    });
  });

  it("a release that reopens a full date is a state change and alerts nothing again", () => {
    expect(
      watchVerdict({ state: "full", alerted: [80, 100] }, day(9, 10)),
    ).toEqual({
      date: "2027-02-14",
      state: "open",
      stateChanged: true,
      newThresholds: [],
    });
  });

  it("80 % already alerted is not new; an unrecorded one is", () => {
    expect(
      watchVerdict({ state: "open", alerted: [80] }, day(8, 10)).newThresholds,
    ).toEqual([]);
    expect(watchVerdict({ state: "open", alerted: [] }, day(8, 10))).toEqual({
      date: "2027-02-14",
      state: "open",
      stateChanged: false,
      newThresholds: [80],
    });
  });
});

describe("readinessLead (AC-26)", () => {
  it.each([
    ["2027-01-31", "2027-02-14", 14],
    ["2027-02-11", "2027-02-14", 3],
    ["2027-03-14", "2027-03-28", 14],
    ["2027-02-01", "2027-02-14", null],
    ["2027-02-12", "2027-02-14", null],
    ["2027-02-14", "2027-02-14", null],
  ])("%s to %s is %j", (today, peak, expected) => {
    expect(readinessLead(today, peak)).toBe(expected);
  });
});

describe("cutoffPurgeInstants (delivery.cutoff_purge)", () => {
  it("Warsaw's spring-forward night: midnights, 14:00 cutoffs and a 02:30 order-by at 03:30 summer time", () => {
    const instants = cutoffPurgeInstants(
      {
        ianaZone: "Europe/Warsaw",
        sameDayCutoffLocal: "14:00",
        orderBys: [{ date: "2027-03-28", localTime: "02:30" }],
      },
      new Date("2027-03-27T12:00:00.000Z"),
      48,
    );
    expect(instants.map((at) => at.toISOString())).toEqual([
      "2027-03-27T13:00:00.000Z",
      "2027-03-27T23:00:00.000Z",
      "2027-03-28T01:30:00.000Z",
      "2027-03-28T12:00:00.000Z",
      "2027-03-28T22:00:00.000Z",
      "2027-03-29T12:00:00.000Z",
    ]);
  });

  it("Warsaw's autumn night: a 02:30 order-by purges at its first occurrence only", () => {
    const instants = cutoffPurgeInstants(
      {
        ianaZone: "Europe/Warsaw",
        sameDayCutoffLocal: null,
        orderBys: [{ date: "2026-10-25", localTime: "02:30" }],
      },
      new Date("2026-10-25T00:00:00.000Z"),
      1,
    );
    expect(instants.map((at) => at.toISOString())).toEqual([
      "2026-10-25T00:30:00.000Z",
    ]);
  });

  it("an instant equal to now is not scheduled again", () => {
    const instants = cutoffPurgeInstants(
      { ianaZone: "Europe/Warsaw", sameDayCutoffLocal: null, orderBys: [] },
      new Date("2027-02-13T23:00:00.000Z"),
      2,
    );
    expect(instants).toEqual([]);
  });
});

describe("A2 capacity-threshold (AC-25, AC-33)", () => {
  it("names the country, the date, held, capacity and the admin link, and nothing else", () => {
    const mail = renderCapacityThreshold(
      { iso2: "PL", date: "2027-02-14", threshold: 80, held: 8, effective: 10 },
      COPY,
      ORIGIN,
    );
    expect(mail.subject).toBe("Poland · 14 Feb 2027: 80 % of capacity booked");
    expect(mail.text).toContain(
      [
        "Country: Poland",
        "Delivery date: 14 Feb 2027",
        "Orders taking a slot: 8",
        "Capacity: 10",
      ].join("\n"),
    );
    expect(mail.text).toContain(`${ORIGIN}/admin/countries/PL`);
    expect(mail.html).toContain(`${ORIGIN}/admin/countries/PL`);
  });

  it("at 100 % says the date is full", () => {
    const mail = renderCapacityThreshold(
      {
        iso2: "PL",
        date: "2027-02-14",
        threshold: 100,
        held: 10,
        effective: 10,
      },
      COPY,
      ORIGIN,
    );
    expect(mail.subject).toBe("Poland · 14 Feb 2027: 100 % of capacity booked");
    expect(mail.text).toContain("This date is full");
  });
});

describe("A3 peak-readiness (AC-26)", () => {
  const base = {
    iso2: "PL",
    date: "2027-02-14",
    occasionKey: "valentines",
    orderCap: null,
    held: 3,
  };

  it("lists each florist by shop code, its capacity and whether it set it; no flag when ready", () => {
    const mail = renderPeakReadiness(
      {
        ...base,
        effective: 52,
        florists: [
          { code: "PL-WAW-01", capacity: 40, overrideSet: true },
          { code: "PL-KRK-02", capacity: 12, overrideSet: false },
        ],
        flagged: false,
      },
      14,
      COPY,
      ORIGIN,
    );
    expect(mail.subject).toBe(
      "Peak readiness: Poland · 14 Feb 2027, 14 days to go",
    );
    expect(mail.text).toContain(
      [
        "Order cap: None",
        "Orders taking a slot: 3",
        "Capacity: 52",
        "PL-WAW-01: 40 orders, set for this date",
        "PL-KRK-02: 12 orders, from the daily default",
      ].join("\n"),
    );
    expect(mail.text).not.toContain("No florist");
  });

  it("flags no capacity and no florist override, and says when no florist covers the country", () => {
    const mail = renderPeakReadiness(
      { ...base, effective: 0, florists: [], flagged: true },
      3,
      COPY,
      ORIGIN,
    );
    expect(mail.text).toContain(
      "No florist can take an order for this date: its capacity is 0.",
    );
    expect(mail.text).toContain(
      "No florist has set its own capacity for this date yet.",
    );
    expect(mail.text).toContain(
      "Florists: No active florist covers this country.",
    );
  });
});
