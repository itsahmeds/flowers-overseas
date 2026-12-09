/**
 * The saved-offer note's loader requests the island's chunk only while `fo_ref_n=1` is set
 * (spec 050 §5.4, AC-11; TASK-566): the note shows only then, so a cookieless page load,
 * Lighthouse's included, fetches no chunk for it (`budget:client-js` leaves it out by
 * `SAVED_OFFER_NOTE_MARKER`).
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { SavedOfferNoteLoader } from "../../src/modules/referrals/ui/SavedOfferNoteLoader.tsx";

const PROPS = { text: "Saved", close: "Close", box: "box", button: "button" };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the saved-offer note's loader (TASK-566)", () => {
  it("renders nothing, so no chunk is requested, without `fo_ref_n=1`", () => {
    for (const cookie of [
      "",
      "fo_ref=abc",
      "fo_ref_n=0",
      "fo_ref_n=10",
      "xfo_ref_n=1",
    ]) {
      vi.stubGlobal("document", { cookie });
      expect(SavedOfferNoteLoader(PROPS), cookie).toBeNull();
    }
  });

  it("renders the lazy island with its props while `fo_ref_n=1` is set", () => {
    for (const cookie of ["fo_ref_n=1", "a=1; fo_ref_n=1", "fo_ref_n=1; b=2"]) {
      vi.stubGlobal("document", { cookie });
      expect(SavedOfferNoteLoader(PROPS)?.props, cookie).toEqual(PROPS);
    }
  });
});
