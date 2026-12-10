/**
 * T-16, the reader's database half (spec 012 §2.4, AC-14 reader half; TASK-219).
 *
 * `loadFlagSnapshot` runs on a migrated scratch database as `app_web` with the system role's
 * session variables, exactly as `isEnabled` runs it through `withSystemContext`: it reads the two
 * registered flags as migration `0009` seeds them, ignores the unregistered keys beside them, and
 * a scope row written afterwards is read by a reader on a fake clock once its 60 s window ends.
 * Under the `public` role RLS hides the tables, which is why the reader uses a system context.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  type FlagSnapshot,
  createFlagReader,
  loadFlagSnapshot,
} from "../../src/lib/flags.ts";
import {
  LINK_OVERLAY_FLAGS,
  LOCALE_OVERLAY_FLAGS,
  overlayFileValue,
} from "../../src/config/feature-flags.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import {
  asApp,
  probeLocalServer,
  rolledBack,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

describe.skipIf(server.url === undefined)(
  `T-16 — the flag reader against the migrated tables${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "flags");
    }, 300_000);
    afterAll(async () => {
      await scratch.drop();
    });

    async function snapshotAs(role: string): Promise<FlagSnapshot> {
      return rolledBack(scratch.sql, async (tx) => {
        await asApp(tx, { role });
        return loadFlagSnapshot(drizzleOver(tx, scratch.sql));
      });
    }

    it("reads every registered flag as the migrations seed it, and nothing else", async () => {
      const snapshot = await snapshotAs("system");
      // The authored registry's seeds (TASK-434 caught the list up from the nine of 0009, 0021,
      // 0029 and 0030 to every migration through 0068). Off unless named in the first list.
      const ON = [
        "catalogue.placeholder_window",
        "checkout.demo_guard",
        "notifications.email",
        "payments.balance_fetch",
        "payouts.accrue",
        "ranking.margin_preference",
        "risk.gate",
        "routing.auto",
        "subscriptions.materialise",
      ];
      const OFF = [
        "account.open",
        "account.recipients",
        "account.reminders",
        "alerts.push",
        "analytics.mp_send",
        "auth.provider.apple",
        "auth.provider.google",
        "business.enquiry_form",
        "checkout.discount_codes",
        "checkout.express_checkout",
        "checkout.open",
        "delivery.capacity",
        "invoice.issue",
        "marketing.basket_reminder",
        "merchant.google_feed",
        "payments.airwallex",
        "payments.fallback",
        "payments.method.apple_pay",
        "payments.method.card",
        "payments.method.google_pay",
        "payments.method.link",
        "payments.stripe",
        "referrals.enabled",
        "reviews.invite",
        "reviews.trustpilot",
        "risk.pay_pause",
        "risk.strict",
        "subscriptions.open",
      ];
      // `0068_cms_overlays_editors` (TASK-304) and `0069_account_link_switch` (TASK-555) seed
      // each locale and link switch with its file value, so it changes nothing until turned;
      // `0072_locale_de_pl_shown` (TASK-636) follows `de` and `pl` to shown.
      const overlays = [...LOCALE_OVERLAY_FLAGS, ...LINK_OVERLAY_FLAGS].map(
        (flag) => ({
          key: flag.key,
          enabledDefault: overlayFileValue(flag.key),
        }),
      );
      expect(
        [...snapshot.flags].sort((a, b) => a.key.localeCompare(b.key)),
      ).toEqual(
        [
          ...ON.map((key) => ({ key, enabledDefault: true })),
          ...OFF.map((key) => ({ key, enabledDefault: false })),
          ...overlays,
        ].sort((a, b) => a.key.localeCompare(b.key)),
      );
      expect(
        [...snapshot.scopes].sort((a, b) => a.flagKey.localeCompare(b.flagKey)),
      ).toEqual([
        {
          flagKey: "checkout.open",
          scope: "country",
          scopeRef: "PL",
          enabled: false,
        },
        {
          flagKey: "invoice.issue",
          scope: "country",
          scopeRef: "PL",
          enabled: false,
        },
      ]);
    });

    it("sees nothing under the public role (RLS), so it must read under a system context", async () => {
      expect(await snapshotAs("public")).toEqual({ flags: [], scopes: [] });
    });

    it("a toggle in the database is read within 60 s on a fake clock", async () => {
      let now = 0;
      const reader = createFlagReader({
        load: () => snapshotAs("system"),
        now: () => now,
      });
      const pl = { kind: "country", ref: "PL" } as const;
      expect(await reader.isEnabled("checkout.open", pl)).toBe(false);
      expect(await reader.isEnabled("checkout.demo_guard")).toBe(true);

      await scratch.sql`UPDATE feature_flag_scope SET enabled = true
                        WHERE flag_key = 'checkout.open' AND scope = 'country' AND scope_ref = 'PL'`;
      await scratch.sql`INSERT INTO feature_flag_scope (flag_key, scope, scope_ref, enabled)
                        VALUES ('checkout.demo_guard', 'global', '*', false)`;
      try {
        now = 59_999;
        expect(await reader.isEnabled("checkout.open", pl)).toBe(false);
        now = 60_000;
        expect(await reader.isEnabled("checkout.open", pl)).toBe(true);
        expect(
          await reader.isEnabled("checkout.open", {
            kind: "country",
            ref: "DE",
          }),
        ).toBe(false);
        expect(await reader.isEnabled("checkout.demo_guard")).toBe(false);
      } finally {
        await scratch.sql`UPDATE feature_flag_scope SET enabled = false
                          WHERE flag_key = 'checkout.open' AND scope_ref = 'PL'`;
        await scratch.sql`DELETE FROM feature_flag_scope
                          WHERE flag_key = 'checkout.demo_guard'`;
      }
    });
  },
);
