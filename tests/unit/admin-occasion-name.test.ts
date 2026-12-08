/**
 * The country calendar's occasion names (TASK-530, QA-27): read from the public `catalog`
 * messages, not from the admin catalogue, where `adminT` returned the raw key.
 */
import { describe, expect, it } from "vitest";

import { OCCASIONS } from "@/config/catalogue/occasions.data";
import { adminOccasionName } from "@/modules/admin";

describe("adminOccasionName (QA-27)", () => {
  it("names Mother's Day and Birthday in English", () => {
    expect(adminOccasionName("mothers_day")).toBe("Mother's Day");
    expect(adminOccasionName("birthday")).toBe("Birthday");
  });

  it("returns a name, never the key, for every occasion", () => {
    const raw = OCCASIONS.filter(
      (occasion) => adminOccasionName(occasion.key) === occasion.labelKey,
    );
    expect(raw).toEqual([]);
  });

  it("names nothing for an unknown key or none", () => {
    expect(adminOccasionName("notAnOccasion")).toBeUndefined();
    expect(adminOccasionName(null)).toBeUndefined();
  });
});
