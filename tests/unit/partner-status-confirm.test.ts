/**
 * TASK-595 (sweep finding ADM-4; spec 012 AC-16): Pause and Offboard of a florist are behind a
 * confirm step. `setPartnerStatus` refuses either move unless the form carries the confirm
 * field the dialog posts, and refuses it before any transaction opens: the runner is never
 * called, so nothing is locked, written or audited. Make active needs no confirm (it has its own
 * preflight). Offboarding is the end of the §2.5 graph, so a stray click must not reach it.
 */
import { describe, expect, it } from "vitest";

import {
  type PartnerAdminRunner,
  setPartnerStatus,
} from "../../src/modules/partners/admin/commands.ts";
import { PARTNER_CONFIRM_VALUE } from "../../src/modules/partners/admin/schemas.ts";

const ACTOR = { userId: "11111111-1111-4111-8111-111111111111" };
const VERSION = {
  partnerId: "22222222-2222-4222-8222-222222222222",
  updatedAt: "2026-12-10T08:00:00.000Z",
};

/** A runner that records the audit action of every transaction it was asked to open. */
function recordingRunner(): {
  readonly run: PartnerAdminRunner;
  readonly actions: string[];
} {
  const actions: string[] = [];
  const run = (<T>(context: { readonly action: string }): Promise<T> => {
    actions.push(context.action);
    return Promise.resolve({ ok: true, code: "pl-krk-01" } as T);
  }) as PartnerAdminRunner;
  return { run, actions };
}

describe("ADM-4 · Pause and Offboard need the confirm step (AC-16)", () => {
  for (const to of ["offboarded", "paused"] as const) {
    it(`→ ${to} without the confirm field is refused on "confirm" and opens no transaction`, async () => {
      const { run, actions } = recordingRunner();
      const result = await setPartnerStatus(ACTOR, { ...VERSION, to }, run);
      expect(result).toEqual({
        ok: false,
        reason: "invalid",
        errors: { confirm: "confirm" },
      });
      expect(actions).toEqual([]);
    });

    it(`→ ${to} with a wrong confirm value is refused the same way`, async () => {
      const { run, actions } = recordingRunner();
      const result = await setPartnerStatus(
        ACTOR,
        { ...VERSION, to, confirm: "on" },
        run,
      );
      expect(result).toEqual({
        ok: false,
        reason: "invalid",
        errors: { confirm: "confirm" },
      });
      expect(actions).toEqual([]);
    });

    it(`→ ${to} with the confirm field reaches the command's transaction`, async () => {
      const { run, actions } = recordingRunner();
      await setPartnerStatus(
        ACTOR,
        { ...VERSION, to, confirm: PARTNER_CONFIRM_VALUE },
        run,
      );
      expect(actions).toEqual([`partner.status.${to}`]);
    });
  }

  it("→ active needs no confirm field", async () => {
    const { run, actions } = recordingRunner();
    await setPartnerStatus(ACTOR, { ...VERSION, to: "active" }, run);
    expect(actions).toEqual(["partner.status.active"]);
  });
});
