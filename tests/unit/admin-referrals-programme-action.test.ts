/**
 * TASK-630: the admin's programme save names the store-credit cap (spec 050 §14
 * A-orchestrator-2026-12-10j, AC-48 (a)).
 *
 * `saveReferralProgrammeAction` runs the real `saveReferralProgramme` over a recording executor;
 * the permission, the request id, the admin transaction and the cache tag are stand-ins. A share
 * above `MAX_CREDIT_SHARE_BP` redirects with `field=maxCreditShareBp` (the page's one-line
 * reason, `admin.referrals.creditShareTooHigh`) and runs no statement; any other refused field
 * keeps the form's `programme` reason; the cap itself saves.
 */
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OrderExecutor } from "@/modules/orders";

import { saveReferralProgrammeAction } from "../../src/app/admin/(signed-in)/referrals/actions.ts";

const UPDATED_AT = "2026-12-10T09:00:00.000Z";
const dialect = new PgDialect();

const data = vi.hoisted(() => ({ statements: [] as string[] }));

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    redirect: (url: string) => {
      throw new Error(`REDIRECT ${url}`);
    },
  };
});

vi.mock("@/modules/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/admin")>();
  return {
    ...actual,
    requirePermission: () =>
      Promise.resolve({ userId: "00000000-0000-4000-8000-0000000000d4" }),
    adminRequestId: () => Promise.resolve("req-630"),
  };
});

vi.mock("@/lib/cache", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/cache")>();
  return { ...actual, invalidate: () => Promise.resolve() };
});

vi.mock("@/modules/admin/finance", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/modules/admin/finance")>();
  const executor: OrderExecutor = {
    execute(query: SQL) {
      const text = dialect.sqlToQuery(query).sql;
      data.statements.push(text);
      return Promise.resolve(
        /^\s*SELECT/u.test(text) ? [{ updated_at: UPDATED_AT }] : [],
      );
    },
  };
  return {
    ...actual,
    financeRunner: <T>(_actor: unknown, fn: (e: OrderExecutor) => T) =>
      fn(executor),
  };
});

function form(maxCreditShare: string, months = "6"): FormData {
  const body = new FormData();
  body.set("creditValidMonths", months);
  body.set("maxRewardsPerReferrer", "10");
  body.set("maxCreditShare", maxCreditShare);
  body.set("cookieDays", "30");
  body.set("maxFriendUsesPerCodeDay", "20");
  body.set("updatedAt", UPDATED_AT);
  return body;
}

async function redirected(body: FormData): Promise<string> {
  try {
    await saveReferralProgrammeAction(body);
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("REDIRECT ")) {
      return error.message.slice("REDIRECT ".length);
    }
    throw error;
  }
  throw new Error("the action did not redirect");
}

beforeEach(() => {
  data.statements.length = 0;
});

describe("saveReferralProgrammeAction: the store-credit cap (AC-48 a)", () => {
  // The form takes at most two whole digits, so 99.99 is the highest share it can post.
  it.each(["75.01", "99.99", "80 %"])(
    "a typed share of %s is refused with the cap's reason and writes nothing",
    async (typed) => {
      expect(await redirected(form(typed))).toBe(
        "/admin/referrals?result=field&field=maxCreditShareBp",
      );
      expect(data.statements).toEqual([]);
    },
  );

  it("75 saves: the lock read and the update", async () => {
    expect(await redirected(form("75"))).toBe("/admin/referrals?result=saved");
    expect(data.statements).toHaveLength(2);
    expect(data.statements[1]).toMatch(/UPDATE referral_programme/u);
  });

  it("another refused field keeps the form's reason", async () => {
    expect(await redirected(form("75", "25"))).toBe(
      "/admin/referrals?result=field&field=programme",
    );
    expect(await redirected(form("0"))).toBe(
      "/admin/referrals?result=field&field=programme",
    );
    expect(data.statements).toEqual([]);
  });
});
