/**
 * The photo drop's answer guard (spec 012b §14.8, AC-48; TASK-549): the island reads the photo
 * route's JSON through a plain guard, since zod may not reach a client graph.
 */
import { describe, expect, it } from "vitest";

import { isPhotoAnswer } from "@/modules/ui/admin/ImportPhotoDrop";

describe("isPhotoAnswer", () => {
  it("accepts an added answer and a refused answer", () => {
    expect(isPhotoAnswer({ ok: true, sku: "FO-ROSE-12" })).toBe(true);
    expect(isPhotoAnswer({ ok: false, reason: "too_small" })).toBe(true);
  });

  it("refuses a body of another shape", () => {
    expect(isPhotoAnswer(null)).toBe(false);
    expect(isPhotoAnswer([])).toBe(false);
    expect(isPhotoAnswer("ok")).toBe(false);
    expect(isPhotoAnswer({ ok: "yes" })).toBe(false);
    expect(isPhotoAnswer({ ok: true, sku: 12 })).toBe(false);
    expect(isPhotoAnswer({ ok: false, reason: ["too_small"] })).toBe(false);
  });
});
