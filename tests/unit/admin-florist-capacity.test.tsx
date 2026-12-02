/**
 * The admin florist Capacity tab (spec 024 §5.3 last row; AC-23, AC-29; TASK-498 carry-forward;
 * artboards `admin-florist-capacity-*`).
 *
 *  - `adminDayRowView`: each state in admin words, the Peak chip and occasion name, "Set by
 *    florist" or "Set by admin" (days off too, from `daysOffBy`), and an editor only with
 *    `capacity.edit`.
 *  - The rendered editor: the number's floor at what is booked, the audit note, and the day-off
 *    question with a reason field only on a day with orders.
 *  - `dayFormOf` and `dayOutcomeOf` for an admin's day off with and without a reason.
 *  - `runDayForm` refuses a role without `capacity.edit` before any transaction opens.
 *  - The tab's words: the usual weekdays, a date named on the DST night, no em or en dash.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  adminDayLabel,
  adminDayRowView,
  usualWeekdays,
} from "../../src/app/admin/(signed-in)/partners/[code]/capacity/rows.tsx";
import { adminMessages, adminT } from "../../src/modules/admin/index.ts";
import {
  type CapacityRunners,
  runDayForm,
} from "../../src/modules/partners/capacity/commands.ts";
import {
  dayFormOf,
  dayOutcomeOf,
  dayStatusOf,
} from "../../src/modules/partners/capacity/days-form.ts";
import {
  type FloristDaysFacts,
  floristDayRows,
} from "../../src/modules/partners/capacity/view.ts";
import { DayRow } from "../../src/modules/partners/ui/portal/DayList.tsx";

const ZONE = "Europe/Warsaw";

const FACTS: FloristDaysFacts = {
  today: "2027-02-01",
  timeZone: ZONE,
  usual: 12,
  rule: { deliveryDays: [1, 2, 3, 4, 5, 6], sundayDelivery: "peak" },
  hasCoverage: true,
  overrides: new Map([
    ["2027-02-13", { capacity: 30, setBy: "florist" as const }],
    ["2027-03-08", { capacity: 35, setBy: "admin" as const }],
  ]),
  daysOff: new Set(["2027-02-15", "2027-02-06"]),
  daysOffBy: new Map([
    ["2027-02-15", "florist" as const],
    ["2027-02-06", "admin" as const],
  ]),
  committed: new Map([
    ["2027-02-13", 24],
    ["2027-03-08", 9],
  ]),
  busy: new Map([
    ["2027-02-14", "valentines"],
    ["2027-03-08", "womens_day"],
  ]),
  closedDays: new Set(),
  closedHolidays: new Set(["2027-03-29"]),
};

const rows = floristDayRows(FACTS);
const row = (date: string) => {
  const found = rows.find((candidate) => candidate.date === date);
  if (found === undefined) throw new Error(`no row on ${date}`);
  return found;
};
const action = async () => ({ status: "idle" as const, message: "" });
const view = (date: string, canEdit = true) =>
  adminDayRowView(row(date), { action, zone: ZONE, usual: 12, canEdit });
const html = (date: string, canEdit = true) =>
  renderToStaticMarkup(<DayRow row={view(date, canEdit)} />);

describe("adminDayRowView: the florist's rows in admin words", () => {
  it("names the count and who set the number", () => {
    expect(view("2027-02-13")).toMatchObject({
      weekday: "Sat",
      day: "13",
      status: "24 of 30 booked",
      badge: "Set by florist",
      tone: "plain",
    });
    expect(view("2027-03-08").badge).toBe("Set by admin");
    expect(view("2027-02-01").badge).toBeUndefined();
  });

  it("says who set a day off, from the audit-backed map", () => {
    expect(row("2027-02-15").setBy).toBe("florist");
    expect(row("2027-02-06").setBy).toBe("admin");
    expect(view("2027-02-06")).toMatchObject({
      status: "Day off",
      badge: "Set by admin",
      tone: "off",
    });
    expect(html("2027-02-15")).toContain(
      "This florist marked the day as a day off.",
    );
    expect(html("2027-02-06")).not.toContain("marked the day as a day off");
  });

  it("puts the calendar's Peak chip beside the occasion name", () => {
    const markup = html("2027-03-08");
    expect(markup).toContain(">Peak<");
    expect(markup).toContain("Women&#x27;s Day");
    expect(markup).toContain("9 of 35 booked");
  });

  it("says a peak Sunday with no number brings no orders, and offers to set one", () => {
    expect(view("2027-02-14")).toMatchObject({
      status: "No number for this day, so no orders come to this florist.",
    });
    expect(view("2027-02-14").edit?.summary).toBe("Set a number");
  });

  it("uses the calendar's words, and no editor, on days nobody delivers", () => {
    expect(view("2027-02-07")).toMatchObject({
      status: "Not a delivery day",
      tone: "na",
    });
    expect(view("2027-02-07").edit).toBeUndefined();
    expect(view("2027-03-29")).toMatchObject({
      status: "Public holiday, closed",
    });
    expect(view("2027-03-29").edit).toBeUndefined();
  });

  it("has no editor anywhere without capacity.edit", () => {
    expect(
      rows.filter((candidate) => candidate.editable).length,
    ).toBeGreaterThan(0);
    for (const candidate of rows) {
      expect(
        adminDayRowView(candidate, {
          action,
          zone: ZONE,
          usual: 12,
          canEdit: false,
        }).edit,
      ).toBeUndefined();
    }
    expect(html("2027-02-13", false)).not.toContain("<form");
  });
});

describe("the Capacity tab's editor", () => {
  it("floors the number at what is booked and names the date for assistive technology", () => {
    const markup = html("2027-02-13");
    expect(markup).toContain('min="24"');
    expect(markup).toContain("Committed now: 24 · From 24 to 500.");
    expect(markup).toContain("Edit Sat 13 Feb 2027");
    expect(markup).toContain("Use the usual number (12)");
  });

  it("carries the audit note under every editor", () => {
    expect(html("2027-02-13")).toContain(
      "Saved changes go to the audit log under your account.",
    );
    expect(html("2027-02-15")).toContain(
      "Saved changes go to the audit log under your account.",
    );
  });

  it("asks for a reason before a day with orders becomes a day off, and only then", () => {
    const withOrders = html("2027-02-13");
    expect(withOrders).toContain("<dialog");
    expect(withOrders).toContain("Make Sat 13 Feb 2027 a day off?");
    expect(withOrders).toContain(
      "This florist has 24 orders for this day. They stay with the florist until you reroute each one. Nothing changes for the buyers.",
    );
    expect(withOrders).toContain('name="reason"');
    expect(html("2027-02-01")).not.toContain("<dialog");
  });
});

describe("an admin's day-off post", () => {
  const post = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return dayFormOf(data);
  };

  it("keeps a trimmed reason, drops a blank one, refuses an overlong one", () => {
    expect(
      post({ intent: "off", date: "2027-02-06", reason: "  ill  " }),
    ).toEqual({ intent: "off", date: "2027-02-06", reason: "ill" });
    expect(post({ intent: "off", date: "2027-02-06", reason: " " })).toEqual({
      intent: "off",
      date: "2027-02-06",
    });
    expect(
      post({ intent: "off", date: "2027-02-06", reason: "x".repeat(501) }),
    ).toBeNull();
  });

  it("turns a missing reason into its own state, not an error", () => {
    const outcome = dayOutcomeOf(
      { intent: "off", date: "2027-02-06" },
      { ok: false, reason: "reason_required" },
    );
    expect(outcome).toEqual({ kind: "reasonRequired" });
    expect(dayStatusOf(outcome)).toBe("reasonRequired");
  });
});

describe("runDayForm", () => {
  it("refuses a role without capacity.edit before any transaction opens", async () => {
    const opened: string[] = [];
    const runners: CapacityRunners = {
      admin: async () => {
        opened.push("admin");
        throw new Error("no transaction expected");
      },
      florist: async () => {
        opened.push("florist");
        throw new Error("no transaction expected");
      },
    };
    const actor = { kind: "admin", userId: "u", roles: ["content"] } as const;
    for (const form of [
      { intent: "set", date: "2027-02-13", capacity: 40 },
      { intent: "usual", date: "2027-02-13" },
      { intent: "off", date: "2027-02-13" },
      { intent: "on", date: "2027-02-15" },
      { intent: "default", capacity: 20 },
    ] as const) {
      expect(await runDayForm(actor, "p", form, runners)).toEqual({
        ok: false,
        reason: "forbidden",
      });
    }
    expect(opened).toEqual([]);
  });
});

describe("the tab's words", () => {
  it("names the usual weekdays as a range, a list, or one day", () => {
    expect(usualWeekdays(FACTS.rule)).toBe("Monday to Saturday");
    expect(
      usualWeekdays({
        deliveryDays: [1, 2, 3, 4, 5, 6, 7],
        sundayDelivery: "always",
      }),
    ).toBe("Monday to Sunday");
    expect(
      usualWeekdays({ deliveryDays: [1, 3, 5], sundayDelivery: "none" }),
    ).toBe("Monday, Wednesday and Friday");
  });

  it("names a date on the spring DST night as that date", () => {
    expect(adminDayLabel("2027-03-28", ZONE)).toBe("Sun 28 Mar 2027");
    expect(adminDayLabel("2027-10-31", ZONE)).toBe("Sun 31 Oct 2027");
  });

  it("says the reroute banner and the refusal with their counts", () => {
    expect(
      adminT("admin.partners.capacity.reroute.banner", {
        date: "Sat 6 Feb 2027",
        count: 3,
      }),
    ).toBe(
      "Sat 6 Feb 2027 is now a day off. These 3 orders are still with this florist: reroute each one.",
    );
    expect(
      adminT("admin.partners.capacity.refused.belowCommitted", {
        committed: 12,
      }),
    ).toBe(
      "This florist already has 12 orders for this day, so the number cannot be lower than 12.",
    );
    expect(adminT("admin.partners.tab.capacity")).toBe("Capacity");
  });

  it("has no em or en dash in any Capacity string", () => {
    const flat = (value: unknown): string[] =>
      typeof value === "string"
        ? [value]
        : Object.values(value as Record<string, unknown>).flatMap(flat);
    const strings = flat(adminMessages.admin.partners.capacity);
    expect(strings.length).toBeGreaterThan(40);
    expect(strings.filter((text) => /[–—]/u.test(text))).toEqual([]);
  });
});
