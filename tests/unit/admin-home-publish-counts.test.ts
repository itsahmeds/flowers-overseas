/**
 * The admin home's publish counters hand `withAdminContext` a context its strict schema accepts
 * (TASK-530, QA-04: a `roles` key in it made `/admin` a 500 for every admin). The runner below is
 * the real runner's first step, `adminContextSchema.parse`, and then stops.
 */
import { describe, expect, it } from "vitest";

import { adminContextSchema } from "@/lib/db";
import { publishHomeCounts } from "@/modules/admin/publish";
import type { AdminRunner } from "@/modules/admin/users";

const ACTOR = {
  userId: "7b0c6f43-3c4f-4a1e-9a43-2f4d6f0c1d2e",
  requestId: "req-530",
};

class Stop extends Error {}

describe("publishHomeCounts (QA-04)", () => {
  it("passes the actor and the home action to the admin runner, and the roles nowhere", async () => {
    const seen: unknown[] = [];
    const run: AdminRunner = (context) => {
      seen.push(adminContextSchema.parse(context));
      throw new Stop();
    };
    await expect(
      publishHomeCounts(ACTOR, ["admin"], run),
    ).rejects.toBeInstanceOf(Stop);
    expect(seen).toEqual([{ ...ACTOR, action: "publish.home" }]);
  });
});
