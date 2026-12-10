/**
 * "I cannot deliver this order" without a database (spec 011 §14 A-orchestrator-2026-12-10h;
 * AC-38, and the unit halves of AC-39 and AC-40; TASK-629).
 *
 *  - AC-38: over the seeded machine (`tests/fixtures/order-machine.ts`, row 41 included) the
 *    action is offered for an accepted, live assignment in exactly `accepted`, `paid`,
 *    `in_production` and `out_for_delivery`; never for an open, declined, timed-out or withdrawn
 *    one. The order page docks the quiet link; the reason step draws that state's four reasons,
 *    none chosen, each required, and after a post with no reason the error first in the
 *    fieldset.
 *  - The boundary: the form takes one code of the two closed lists and nothing else; the event
 *    schemas take a reason only from their own list.
 *  - The command over a fake runtime: exactly one `transition` call per post, the right event and
 *    reason for the state, the assignment withdrawn only before delivery, and a refusal for the
 *    other state's reason, an illegal state or a repeated post.
 *  - The after-steps (frames 6 and 7): no recipient, no payout, no action.
 */
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { FLORIST_PATHS } from "../../src/config/florists.ts";
import {
  CANNOT_DELIVER_BEFORE_REASONS,
  CANNOT_DELIVER_OUT_REASONS,
  CannotDeliverInputSchema,
  type ActionFacts,
  type FloristCommandRuntime,
  FloristActionError,
  floristActionsFor,
  reportCannotDeliver,
} from "../../src/modules/orders/florist-actions/index.ts";
import {
  eventSchema,
  type OrderExecutor,
} from "../../src/modules/orders/index.ts";
import {
  loadMessages,
  MESSAGE_NAMESPACES,
} from "../../src/modules/i18n/messages.ts";
import {
  exampleFloristOrderView,
  type FloristOrderView,
  FloristOrderViewSchema,
} from "../../src/modules/partners/index.ts";
import { floristTranslator } from "../../src/modules/partners/auth/copy.ts";
import { FIXTURE_FLORIST_CONTEXT } from "../../src/app/(dev)/dev/components/spec-011/fixtures.ts";
import {
  CannotDeliverView,
  cannotDeliverListOf,
  cannotDeliverOptions,
} from "../../src/app/vendor/orders/[assignmentId]/cannot-deliver/CannotDeliverView.tsx";
import { OrderView } from "../../src/app/vendor/orders/[assignmentId]/OrderView.tsx";
import { STATES, TRANSITIONS } from "../fixtures/order-machine.ts";

const NOW = new Date("2026-10-24T09:00:00Z");
const LATER = new Date("2026-10-24T10:00:00Z");
const ORDER = "4b1e2c3d-5a6f-4789-8abc-def012345678";
const ASSIGNMENT = "6f1c2e0a-3b7d-4c55-9a1e-2d8f0b7c4e91";
const PARTNER = "9a4e2c70-1b5d-4f3e-8a26-0c7d5e9f1b38";
const USER = "3d0c6a1e-8f2b-4e7a-9c51-6b2e0f4d8a17";
const t = floristTranslator("en");

function partnerEvents(status: string): Set<string> {
  return new Set(
    TRANSITIONS.filter(
      (row) => row.from === status && row.allowedActors.includes("partner"),
    ).map((row) => row.event),
  );
}

function facts(over: Partial<ActionFacts>): ActionFacts {
  return {
    response: "accept",
    withdrawn: false,
    hasPhoto: false,
    slaExpiresAt: LATER,
    mode: "live",
    partnerStatus: "active",
    status: "in_production",
    deliveryDate: "2026-10-26",
    zone: "Europe/Warsaw",
    ...over,
  };
}

function statusesOffering(over: Partial<ActionFacts>): string[] {
  return STATES.map((state) => state.key)
    .filter((status) =>
      floristActionsFor(
        facts({ ...over, status }),
        partnerEvents(status),
        NOW,
      ).includes("cannotDeliver"),
    )
    .sort();
}

function render(node: ReactElement): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale="en"
      messages={loadMessages("en", [...MESSAGE_NAMESPACES])}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

async function accepted(): Promise<FloristOrderView> {
  return exampleFloristOrderView("en", "accepted");
}

describe("AC-38: where the action is offered", () => {
  it("is offered exactly in accepted, paid, in_production and out_for_delivery", () => {
    expect(statusesOffering({})).toEqual([
      "accepted",
      "in_production",
      "out_for_delivery",
      "paid",
    ]);
  });

  it("is never offered for an open, declined, timed-out or withdrawn assignment", () => {
    expect(statusesOffering({ response: null })).toEqual([]);
    expect(statusesOffering({ response: "decline" })).toEqual([]);
    expect(statusesOffering({ response: "timeout" })).toEqual([]);
    expect(statusesOffering({ withdrawn: true })).toEqual([]);
  });

  it("comes after the step the dock leads with", () => {
    expect(
      floristActionsFor(facts({}), partnerEvents("in_production"), NOW),
    ).toEqual(["outForDelivery", "cannotDeliver"]);
    expect(
      floristActionsFor(
        facts({ status: "out_for_delivery" }),
        partnerEvents("out_for_delivery"),
        NOW,
      ),
    ).toEqual(["delivered", "cannotDeliver"]);
    expect(
      floristActionsFor(
        facts({ status: "accepted" }),
        partnerEvents("accepted"),
        NOW,
      ),
    ).toEqual(["cannotDeliver"]);
  });

  it("the reason list follows the page's stage; no other stage has one", () => {
    expect(cannotDeliverListOf("accepted")).toBe("before");
    expect(cannotDeliverListOf("outForDelivery")).toBe("out");
    for (const stage of [
      "offer",
      "expired",
      "delivered",
      "photoReceived",
      "withdrawn",
      "deliveryFailed",
    ] as const) {
      expect(cannotDeliverListOf(stage), stage).toBeNull();
    }
    expect(cannotDeliverOptions(t, "before")).toEqual([
      { value: "no_flowers", label: "We cannot get these flowers" },
      { value: "closed", label: "We are closed that day" },
      { value: "cannot_reach", label: "We cannot reach that address" },
      { value: "other", label: "Another reason" },
    ]);
    expect(cannotDeliverOptions(t, "out")).toEqual([
      { value: "nobody_home", label: "Nobody was there to take it" },
      { value: "address_wrong", label: "The address is wrong or incomplete" },
      { value: "refused", label: "The recipient would not take it" },
      { value: "other", label: "Another reason" },
    ]);
  });
});

describe("AC-38: the order page and the reason step", () => {
  it("docks the quiet link to the reason step when offered, and not otherwise", async () => {
    const view = await accepted();
    const href = FLORIST_PATHS.cannotDeliver(view.assignmentId);
    const offered = render(
      OrderView({
        t,
        context: FIXTURE_FLORIST_CONTEXT,
        view,
        actions: ["outForDelivery", "cannotDeliver"],
        notice: undefined,
      }),
    );
    expect(offered).toContain(`href="${href}"`);
    expect(offered).toContain("I cannot deliver this order");
    expect(offered).toContain("Out for delivery");
    const without = render(
      OrderView({
        t,
        context: FIXTURE_FLORIST_CONTEXT,
        view,
        actions: ["outForDelivery"],
        notice: undefined,
      }),
    );
    expect(without).not.toContain(href);
    expect(without).not.toContain("I cannot deliver this order");
  });

  it("the reason step: four required reasons of the state, none chosen, posted to the command's route", async () => {
    const view = await accepted();
    for (const [list, reasons] of [
      ["before", CANNOT_DELIVER_BEFORE_REASONS],
      ["out", CANNOT_DELIVER_OUT_REASONS],
    ] as const) {
      const html = render(
        CannotDeliverView({
          t,
          context: FIXTURE_FLORIST_CONTEXT,
          view,
          list,
          error: false,
        }),
      );
      const values = [
        ...html.matchAll(/name="reason" value="([a-z_]+)"/gu),
      ].map((match) => match[1]);
      expect(values, list).toEqual([...reasons]);
      expect(html.match(/required=""/gu)?.length, list).toBe(4);
      expect(html, list).not.toMatch(/checked=""/u);
      expect(html).toContain(
        `action="${FLORIST_PATHS.cannotDeliverPost(view.assignmentId)}"`,
      );
      expect(html).toContain("<h1>Why can you not deliver it?</h1>");
      expect(html).toContain("Yes, I cannot deliver it");
      expect(html).not.toContain('role="alert"');
    }
  });

  it("after a post with no reason: the error first in the fieldset, announced and described", async () => {
    const html = render(
      CannotDeliverView({
        t,
        context: FIXTURE_FLORIST_CONTEXT,
        view: await accepted(),
        list: "before",
        error: true,
      }),
    );
    expect(html).toMatch(
      /<fieldset[^>]*aria-describedby="cannot-deliver-error"/u,
    );
    expect(html).toMatch(
      /<p[^>]*id="cannot-deliver-error"[^>]*role="alert"[^>]*>Choose a reason first\.<\/p>/u,
    );
    expect(html.indexOf("Choose a reason first.")).toBeLessThan(
      html.indexOf('name="reason"'),
    );
  });
});

describe("the after-steps (frames 6 and 7): no recipient, no payout, no action", () => {
  it("a failed delivery thanks the florist; a hand-back is withdrawn; our withdrawal keeps spec 016's stage", async () => {
    const view = await accepted();
    if (view.stage !== "accepted") throw new Error("the example is accepted");
    const { recipient, ...rest } = view;
    const failed = FloristOrderViewSchema.parse({
      ...rest,
      stage: "deliveryFailed",
    });
    const handedBack = FloristOrderViewSchema.parse({
      stage: "withdrawn",
      assignmentId: view.assignmentId,
      product: view.product,
      delivery: view.delivery,
      handedBack: true,
    });
    const ours = FloristOrderViewSchema.parse({
      stage: "withdrawn",
      assignmentId: view.assignmentId,
      product: view.product,
      delivery: view.delivery,
    });
    const page = (v: FloristOrderView) =>
      render(
        OrderView({
          t,
          context: FIXTURE_FLORIST_CONTEXT,
          view: v,
          actions: [],
          notice: undefined,
        }),
      );
    const thanks = page(failed);
    expect(thanks).toMatch(
      /<h1[^>]*>Thank you\. We will call you about a new delivery\.<\/h1>/u,
    );
    const back = page(handedBack);
    expect(back).toMatch(/<h1[^>]*>This order is no longer yours\.<\/h1>/u);
    expect(back).toContain("Please do not make it.");
    for (const html of [thanks, back]) {
      expect(html).toContain(`${view.product.name} · `);
      expect(html).not.toContain("You receive");
      expect(html).not.toContain("data-fo-inbox-dock");
      expect(html).not.toContain(recipient.fullName);
      expect(html).not.toContain(recipient.phoneE164);
    }
    const usual = page(ours);
    expect(usual).toContain('data-fo-order-screen="withdrawn"');
    expect(usual).not.toContain("data-fo-order-after");
  });
});

describe("the boundary and the event payloads", () => {
  it("the form takes one code of either closed list and nothing else", () => {
    for (const reason of [
      ...CANNOT_DELIVER_BEFORE_REASONS,
      ...CANNOT_DELIVER_OUT_REASONS,
    ]) {
      expect(
        CannotDeliverInputSchema.safeParse({ reason }).success,
        reason,
      ).toBe(true);
    }
    for (const input of [
      {},
      { reason: "" },
      { reason: "busy" },
      { reason: "capacity" },
      { reason: "other", note: "Anna was out" },
    ]) {
      expect(CannotDeliverInputSchema.safeParse(input).success).toBe(false);
    }
  });

  it("order.delivery_failed takes an out reason or none (an admin's record); order.no_partner_available a before reason or none", () => {
    const failed = eventSchema("order.delivery_failed");
    const base = { mode: "live", assignment_id: ASSIGNMENT, by_user_id: USER };
    expect(failed?.version).toBe(1);
    expect(failed?.schema.safeParse({ mode: "live" }).success).toBe(true);
    expect(failed?.schema.safeParse({ ...base, reason: "Anna" }).success).toBe(
      false,
    );
    expect(
      failed?.schema.safeParse({ ...base, reason: "address_wrong" }).success,
    ).toBe(true);
    expect(
      failed?.schema.safeParse({ ...base, reason: "no_flowers" }).success,
    ).toBe(false);
    const none = eventSchema("order.no_partner_available")?.schema;
    expect(none?.safeParse({ mode: "test" }).success).toBe(true);
    expect(none?.safeParse({ mode: "demo", demo: true }).success).toBe(true);
    expect(none?.safeParse({ ...base, reason: "cannot_reach" }).success).toBe(
      true,
    );
    expect(none?.safeParse({ ...base, reason: "nobody_home" }).success).toBe(
      false,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* The command over a fake runtime                                            */
/* -------------------------------------------------------------------------- */

const dialect = new PgDialect();

interface World {
  status: string;
  mode: "demo" | "test" | "live";
  withdrawn: boolean;
  writes: string[];
}

function fake(world: World): FloristCommandRuntime {
  const executor = {
    execute: (query: SQL) => {
      const text = dialect.sqlToQuery(query).sql;
      if (text.includes("FROM order_assignment a LEFT JOIN partner_order o")) {
        return Promise.resolve([
          {
            id: ASSIGNMENT,
            order_id: ORDER,
            partner_id: PARTNER,
            response: "accept",
            status: world.status,
          },
        ]);
      }
      if (text.includes('SELECT id, status, mode FROM "order"')) {
        return Promise.resolve([
          { id: ORDER, status: world.status, mode: world.mode },
        ]);
      }
      if (
        text.includes(
          "SELECT id, order_id, partner_id, response, sla_expires_at",
        )
      ) {
        return Promise.resolve([
          {
            id: ASSIGNMENT,
            order_id: ORDER,
            partner_id: PARTNER,
            response: "accept",
            sla_expires_at: LATER,
            withdrawn_at: world.withdrawn ? NOW : null,
          },
        ]);
      }
      if (text.includes("AS latest")) {
        return Promise.resolve([{ latest: true, has_photo: false }]);
      }
      if (text.trimStart().startsWith("SELECT")) return Promise.resolve([]);
      world.writes.push(text.replace(/\s+/gu, " ").trim());
      return Promise.resolve([]);
    },
  } as unknown as OrderExecutor;
  return {
    asPartner: (_ctx, fn) => fn(executor),
    asSystem: (_job, fn) => fn(executor),
  };
}

function run(world: World, reason: string) {
  const transition = vi.fn(() => Promise.resolve({}));
  const alert = vi.fn();
  const schedule = vi.fn(() => Promise.resolve());
  const result = reportCannotDeliver(
    { userId: USER, partnerIds: [PARTNER] },
    ASSIGNMENT,
    { reason },
    {
      runtime: fake(world),
      transition: transition as never,
      alert,
      schedule,
    },
  );
  return { result, transition, alert, schedule };
}

describe("reportCannotDeliver: one transition, the right one", () => {
  it("out for delivery: one order.delivery_failed with the reason; the assignment stays the florist's", async () => {
    const world: World = {
      status: "out_for_delivery",
      mode: "live",
      withdrawn: false,
      writes: [],
    };
    const { result, transition, alert } = run(world, "address_wrong");
    await expect(result).resolves.toMatchObject({ outcome: "deliveryFailed" });
    expect(transition).toHaveBeenCalledTimes(1);
    expect(transition.mock.calls[0]?.slice(0, 4)).toEqual([
      ORDER,
      "order.delivery_failed",
      `partner:${PARTNER}`,
      {
        mode: "live",
        assignment_id: ASSIGNMENT,
        by_user_id: USER,
        reason: "address_wrong",
      },
    ]);
    expect(world.writes).toEqual([]);
    expect(alert).not.toHaveBeenCalled();
  });

  it("before delivery: one order.no_partner_available, the assignment withdrawn in the same transaction, the alert raised", async () => {
    for (const status of ["accepted", "paid", "in_production"]) {
      const world: World = {
        status,
        mode: "live",
        withdrawn: false,
        writes: [],
      };
      const { result, transition, alert } = run(world, "no_flowers");
      await expect(result, status).resolves.toMatchObject({
        outcome: "withdrawn",
      });
      expect(transition, status).toHaveBeenCalledTimes(1);
      expect(transition.mock.calls[0]?.slice(0, 4), status).toEqual([
        ORDER,
        "order.no_partner_available",
        `partner:${PARTNER}`,
        {
          mode: "live",
          assignment_id: ASSIGNMENT,
          by_user_id: USER,
          reason: "no_flowers",
        },
      ]);
      expect(world.writes, status).toEqual([
        "UPDATE order_assignment SET withdrawn_at = now(), withdrawn_reason = $1 WHERE id = $2 AND withdrawn_at IS NULL",
      ]);
      expect(alert, status).toHaveBeenCalledWith("routing.no_partner", {
        order_id: ORDER,
        reason: "florist_cannot_deliver",
      });
    }
  });

  it("a demo hand-back raises no alert", async () => {
    const world: World = {
      status: "in_production",
      mode: "demo",
      withdrawn: false,
      writes: [],
    };
    const { result, alert } = run(world, "closed");
    await expect(result).resolves.toMatchObject({ outcome: "withdrawn" });
    expect(alert).not.toHaveBeenCalled();
  });

  it("refuses, writing nothing: the other state's reason, an illegal state, a repeated post", async () => {
    const cases: [string, boolean, string][] = [
      ["out_for_delivery", false, "no_flowers"],
      ["in_production", false, "nobody_home"],
      ["routed", false, "other"],
      ["delivered", false, "other"],
      ["delivery_failed", false, "other"],
      ["no_partner_available", false, "other"],
      ["awaiting_buyer", false, "other"],
      // A repeated post after a hand-back: the assignment is withdrawn.
      ["no_partner_available", true, "no_flowers"],
      ["in_production", true, "no_flowers"],
    ];
    for (const [status, withdrawn, reason] of cases) {
      const world: World = { status, mode: "live", withdrawn, writes: [] };
      const { result, transition, alert } = run(world, reason);
      const what = `${status} ${String(withdrawn)} ${reason}`;
      await expect(result, what).rejects.toBeInstanceOf(FloristActionError);
      await expect(result, what).rejects.toMatchObject({
        code: "ORDER_STATE_CHANGED",
      });
      expect(transition, what).not.toHaveBeenCalled();
      expect(world.writes, what).toEqual([]);
      expect(alert, what).not.toHaveBeenCalled();
    }
  });

  it("another florist's assignment is not found", async () => {
    const world: World = {
      status: "in_production",
      mode: "live",
      withdrawn: false,
      writes: [],
    };
    const transition = vi.fn();
    await expect(
      reportCannotDeliver(
        { userId: USER, partnerIds: ["0b8e7d6c-5a4f-4e3d-8c2b-1a0f9e8d7c6b"] },
        ASSIGNMENT,
        { reason: "closed" },
        { runtime: fake(world), transition: transition as never },
      ),
    ).rejects.toMatchObject({ code: "ASSIGNMENT_NOT_FOUND" });
    expect(transition).not.toHaveBeenCalled();
    expect(world.writes).toEqual([]);
  });
});
