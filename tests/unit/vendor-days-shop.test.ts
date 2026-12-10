/**
 * "Your days" for a member of two shops (spec 024 AC-23, AC-30; TASK-585, ORD-8).
 *
 * The page and its save action used to take `memberships[0]`, so a member of two shops could set
 * only the first shop's numbers and days off. Now the page shows the shop `?shop=` names (checked
 * against the memberships, the first by default), offers a picker only when there is a second
 * shop, and binds that shop to the save action, which runs the command for it after checking it
 * against the memberships again. A shop the member does not belong to is never written.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type FloristContext,
  FloristContextSchema,
} from "../../src/lib/auth/florist.ts";

const SHOP_A = "9a4e2c70-1b5d-4f3e-8a26-0c7d5e9f1b38";
const SHOP_B = "5b7d1e93-2c4a-4f68-9e01-7a3c5d8b2f64";
const STRANGER = "0e8f3a51-6d2c-4b97-8f14-3c9a7e5d1b20";

const TWO_SHOPS: FloristContext = FloristContextSchema.parse({
  userId: "3d0c6a1e-8f2b-4e7a-9c51-6b2e0f4d8a17",
  locale: "en",
  memberships: [
    {
      partnerId: SHOP_A,
      role: "owner",
      partnerStatus: "active",
      displayName: "Kwiaciarnia Róża",
    },
    {
      partnerId: SHOP_B,
      role: "owner",
      partnerStatus: "paused",
      displayName: "Blumen am Markt",
    },
  ],
});

const state = vi.hoisted(() => ({
  context: null as unknown,
  runDayForm: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock("../../src/app/vendor/request.ts", () => ({
  currentFloristContext: () => Promise.resolve(state.context),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/modules/partners/capacity/commands", () => ({
  runDayForm: state.runDayForm,
}));

const { chosenShop, shopLinks } =
  await import("../../src/app/vendor/days/shop.ts");
const { saveDayAction } = await import("../../src/app/vendor/days/actions.ts");

function setForm(): FormData {
  const form = new FormData();
  form.set("intent", "set");
  form.set("date", "2026-12-20");
  form.set("capacity", "4");
  return form;
}

const IDLE = { status: "idle", message: "" } as const;

describe("chosenShop: the shop the page shows and the action saves (ORD-8)", () => {
  it("is the first shop with no choice, the named one when it is the member's, else none", () => {
    const { memberships } = TWO_SHOPS;
    expect(chosenShop(memberships, undefined)?.partnerId).toBe(SHOP_A);
    expect(chosenShop(memberships, SHOP_B)?.partnerId).toBe(SHOP_B);
    expect(chosenShop(memberships, SHOP_A)?.partnerId).toBe(SHOP_A);
    expect(chosenShop(memberships, STRANGER)).toBeNull();
    expect(chosenShop(memberships, "")).toBeNull();
  });
});

describe("shopLinks: the picker (ORD-8)", () => {
  it("lists each shop by name with the chosen one current, and nothing for one shop", () => {
    const [shopA, shopB] = TWO_SHOPS.memberships;
    if (shopA === undefined || shopB === undefined) throw new Error("fixture");
    expect(shopLinks(TWO_SHOPS.memberships, shopB)).toEqual([
      {
        href: `/vendor/days?shop=${SHOP_A}`,
        label: "Kwiaciarnia Róża",
        current: false,
      },
      {
        href: `/vendor/days?shop=${SHOP_B}`,
        label: "Blumen am Markt",
        current: true,
      },
    ]);
    expect(shopLinks([shopA], shopA)).toEqual([]);
  });
});

describe("saveDayAction: saves the bound shop, only if it is the member's (ORD-8)", () => {
  beforeEach(() => {
    state.context = TWO_SHOPS;
    state.runDayForm.mockReset();
    state.runDayForm.mockResolvedValue({ ok: true, affectedAssignmentIds: [] });
  });

  it("runs the command for the second shop when the page bound the second shop", async () => {
    const answer = await saveDayAction(SHOP_B, IDLE, setForm());
    expect(state.runDayForm).toHaveBeenCalledTimes(1);
    expect(state.runDayForm.mock.calls[0]?.[1]).toBe(SHOP_B);
    expect(state.runDayForm.mock.calls[0]?.[0]).toEqual({
      kind: "florist",
      userId: TWO_SHOPS.userId,
      partnerIds: [SHOP_A, SHOP_B],
    });
    expect(answer.status).toBe("saved");
  });

  it("refuses a shop the member does not belong to and writes nothing", async () => {
    const answer = await saveDayAction(STRANGER, IDLE, setForm());
    expect(state.runDayForm).not.toHaveBeenCalled();
    expect(answer.status).toBe("invalid");
  });

  // TASK-613: the bound shop is a client-sent argument, parsed at the boundary. A post with no
  // shop id used to fall through to `chosenShop`'s default and save the first shop.
  it.each([
    ["no shop id", undefined],
    ["a shop id that is not a uuid", "not-a-shop"],
    ["a shop id that is not a string", 42],
  ])("refuses %s and writes nothing", async (_label, shopId) => {
    const answer = await saveDayAction(
      shopId as unknown as string,
      IDLE,
      setForm(),
    );
    expect(state.runDayForm).not.toHaveBeenCalled();
    expect(answer.status).toBe("invalid");
  });
});
