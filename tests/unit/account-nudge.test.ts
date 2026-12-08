/**
 * The confirmation's account nudge, the parts that decide (spec 018 §14 A-founder-2026-10-22
 * C.6; AC-34, AC-50 nudge start, AC-52; T-52 unit half; TASK-555).
 *
 *  - `accountNudgeOffered`: with `account.open` off, or a session whose customer owns the order,
 *    no nudge; otherwise the nudge, and the ownership read names the order's reference.
 *  - `runAccountNudge`: a live purchase's reference queues T14 to that order's own address in the
 *    page's locale and answers `?account=sent` with the return path to the order's detail; that
 *    path is one the buyer surface admits, so a sign-in confirmed in the same browser lands there
 *    (AC-50). Flag off, no cookie, a demo or test purchase, another purchase's reference, or a
 *    reference that is no string: 404 and nothing sent. An order with no address still answers
 *    `sent` (the page never says whether a link went out).
 */
import { describe, expect, it } from "vitest";

import {
  ACCOUNT_NUDGE_PARAM,
  accountNudgeOffered,
  accountNudgeSentFrom,
  nudgeSentPath,
  runAccountNudge,
  type AccountNudgeDeps,
} from "../../src/app/[locale]/(checkout)/checkout/done/account-nudge.ts";
import { buyerAuth, isBuyerReturnPath } from "../../src/lib/auth/buyer.ts";
import type { Confirmation } from "../../src/modules/checkout";

const ORDER_1 = "0b6a3f0e-8d1c-4c55-9a51-1c2f3e4d5a6b";
const ORDER_2 = "7f1e2d3c-4b5a-4968-8776-655443322110";

function purchase(mode: "demo" | "test" | "live"): Confirmation {
  return {
    kind: "placed",
    mode,
    total: { amountMinor: 9180, currency: "GBP" },
    deliveries: [
      { orderId: ORDER_1, reference: "FO-7K2M-9QXA" },
      { orderId: ORDER_2, reference: "FO-3PRT-H8WD" },
    ],
  } as unknown as Confirmation;
}

const EMAILS: Readonly<Record<string, string | null>> = {
  [ORDER_1]: "anna.buyer@example.com",
  [ORDER_2]: null,
};

function deps(
  overrides: Partial<AccountNudgeDeps> = {},
): AccountNudgeDeps & { readonly sent: [string, string][] } {
  const sent: [string, string][] = [];
  return {
    sent,
    open: () => Promise.resolve(true),
    confirmation: () => Promise.resolve(purchase("live")),
    email: (orderId) => Promise.resolve(EMAILS[orderId] ?? null),
    send: (email, locale) => {
      sent.push([email, locale]);
      return Promise.resolve();
    },
    ...overrides,
  };
}

describe("accountNudgeOffered (AC-34, AC-52)", () => {
  it("shows for a guest while the account is on, asking ownership of that reference", async () => {
    const asked: string[] = [];
    const offered = await accountNudgeOffered("FO-7K2M-9QXA", "en-gb", {
      open: () => Promise.resolve(true),
      ownsOrder: (reference) => {
        asked.push(reference);
        return Promise.resolve(false);
      },
    });
    expect(offered).toBe(true);
    expect(asked).toEqual(["FO-7K2M-9QXA"]);
  });

  it("is absent for a session whose customer owns the order", async () => {
    expect(
      await accountNudgeOffered("FO-7K2M-9QXA", "en-gb", {
        open: () => Promise.resolve(true),
        ownsOrder: () => Promise.resolve(true),
      }),
    ).toBe(false);
  });

  it("is absent with account.open off for the locale, and reads no session then", async () => {
    let read = false;
    const opened: string[] = [];
    expect(
      await accountNudgeOffered("FO-7K2M-9QXA", "pl", {
        open: (locale) => {
          opened.push(locale);
          return Promise.resolve(false);
        },
        ownsOrder: () => {
          read = true;
          return Promise.resolve(false);
        },
      }),
    ).toBe(false);
    expect(opened).toEqual(["pl"]);
    expect(read).toBe(false);
  });
});

describe("runAccountNudge (AC-50, AC-52)", () => {
  it("queues T14 to the order's own address in the page's locale; sent page; the detail's return path", async () => {
    const d = deps();
    const answer = await runAccountNudge(
      { locale: "de", reference: "FO-7K2M-9QXA" },
      d,
    );
    expect(answer).toEqual({
      kind: "sent",
      to: "/de/checkout/done?account=sent",
      returnPath: "/de/account/orders/FO-7K2M-9QXA",
    });
    expect(d.sent).toEqual([["anna.buyer@example.com", "de"]]);
  });

  it("the return path is one the buyer surface stores and reads back (AC-50)", async () => {
    const answer = await runAccountNudge(
      { locale: "en-gb", reference: "FO-3PRT-H8WD" },
      deps(),
    );
    if (answer.kind !== "sent") throw new Error("expected sent");
    expect(isBuyerReturnPath(answer.returnPath)).toBe(true);
    const cookie = buyerAuth.returnPathCookie(answer.returnPath);
    expect(cookie.value).toBe("/en-gb/account/orders/FO-3PRT-H8WD");
    expect(cookie.maxAge).toBeGreaterThan(0);
    expect(buyerAuth.readReturnPath(`${cookie.name}=${cookie.value}`)).toBe(
      "/en-gb/account/orders/FO-3PRT-H8WD",
    );
  });

  it("an order with no address answers the same sent page and sends nothing", async () => {
    const d = deps();
    const answer = await runAccountNudge(
      { locale: "en-gb", reference: "FO-3PRT-H8WD" },
      d,
    );
    expect(answer.kind).toBe("sent");
    expect(d.sent).toEqual([]);
  });

  const refusals: readonly [string, Partial<AccountNudgeDeps>, unknown][] = [
    [
      "account.open off",
      { open: () => Promise.resolve(false) },
      "FO-7K2M-9QXA",
    ],
    [
      "no cookie (gone)",
      { confirmation: () => Promise.resolve({ kind: "gone" }) },
      "FO-7K2M-9QXA",
    ],
    [
      "a demo purchase",
      { confirmation: () => Promise.resolve(purchase("demo")) },
      "FO-7K2M-9QXA",
    ],
    [
      "a test purchase",
      { confirmation: () => Promise.resolve(purchase("test")) },
      "FO-7K2M-9QXA",
    ],
    ["another purchase's reference", {}, "FO-AAAA-BBBB"],
    ["no reference", {}, undefined],
    ["an empty reference", {}, ""],
  ];
  for (const [name, overrides, reference] of refusals) {
    it(`${name}: 404, nothing sent`, async () => {
      const d = deps(overrides);
      expect(await runAccountNudge({ locale: "en-gb", reference }, d)).toEqual({
        kind: "not_found",
      });
      expect(d.sent).toEqual([]);
    });
  }
});

describe("the sent state's query", () => {
  it("reads exactly ?account=sent, and the action answers that path", () => {
    expect(accountNudgeSentFrom({ [ACCOUNT_NUDGE_PARAM]: "sent" })).toBe(true);
    expect(accountNudgeSentFrom({ [ACCOUNT_NUDGE_PARAM]: "SENT" })).toBe(false);
    expect(accountNudgeSentFrom({ [ACCOUNT_NUDGE_PARAM]: ["sent"] })).toBe(
      false,
    );
    expect(accountNudgeSentFrom({})).toBe(false);
    expect(nudgeSentPath("pl")).toBe("/pl/checkout/done?account=sent");
  });
});
