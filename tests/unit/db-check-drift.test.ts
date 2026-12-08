/**
 * The drift comparison of `pnpm db:check` (spec 002 AC-31, T-31; TASK-434): a CHECK printed with
 * nested `AND`s by the migrated database and printed flat by a copy restored from a dump is the
 * same CHECK, and every other difference is still drift. The two strings below are the
 * `waitlist_signup_email_check` pair the `test-integration` job printed on run 48156013059.
 */
import { describe, expect, it } from "vitest";

import {
  catalogueDrift,
  flattenAndChains,
} from "../../scripts/db-check-live.ts";

const MIGRATED =
  "CHECK ((((char_length(email) >= 3) AND (char_length(email) <= 320)) AND (email ~ '^[^@\\s]+@[^@\\s]+$'::text)))";
const RESTORED =
  "CHECK (((char_length(email) >= 3) AND (char_length(email) <= 320) AND (email ~ '^[^@\\s]+@[^@\\s]+$'::text)))";

describe("flattenAndChains", () => {
  it("reads the migrated and the restored CHECK as one text", () => {
    expect(flattenAndChains(MIGRATED)).toBe(
      "CHECK ((char_length(email) >= 3) AND (char_length(email) <= 320) AND (email ~ '^[^@\\s]+@[^@\\s]+$'::text))",
    );
    expect(flattenAndChains(RESTORED)).toBe(flattenAndChains(MIGRATED));
  });

  it("keeps a bracketed chain under OR, and brackets inside a quoted literal", () => {
    const either = "CHECK (((a > 1) AND (b > 1)) OR (c > 1))";
    expect(flattenAndChains(either)).toBe(either);
    const quoted =
      "CHECK ((x ~ '^(a AND b)$'::text) AND ((y > 1) AND (z > 1)))";
    expect(flattenAndChains(quoted)).toBe(
      "CHECK ((x ~ '^(a AND b)$'::text) AND (y > 1) AND (z > 1))",
    );
  });
});

describe("catalogueDrift", () => {
  const snapshot = (check: string) => ({
    constraints: { "waitlist_signup waitlist_signup_email_check": check },
  });

  it("is empty for the restored copy of a migrated CHECK", () => {
    expect(catalogueDrift(snapshot(MIGRATED), snapshot(RESTORED))).toEqual([]);
  });

  it("still reports a weakened CHECK", () => {
    const weakened = RESTORED.replace("<= 320", "<= 3200");
    expect(catalogueDrift(snapshot(MIGRATED), snapshot(weakened))).toHaveLength(
      1,
    );
  });
});
