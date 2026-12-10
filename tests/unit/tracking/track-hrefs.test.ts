/**
 * The tracking page's own hrefs for a real token (spec 018 AC-3, AC-6, AC-11; TASK-609, QA-8).
 *
 * A tracking token is base64url with a dot (`signed-link`'s `sign`): mixed case, `_` and `.`.
 * The page built its calendar and photo hrefs with `localePath`, whose leaf segments must be
 * lowercase slugs, so every valid token threw and the page answered 500 (qa-sweep run
 * 48450573649). The token below has the shape the sweep's server log showed.
 */
import { describe, expect, it } from "vitest";

import { trackHrefs } from "../../../src/app/[locale]/(track)/track/[token]/track-hrefs.ts";

const TOKEN =
  "eyJwdWJsaWNUb2tlbiI6IlRlc3RUb2tlbl9BYmNEZWYtMTIzNCIsInZlcnNpb24iOjF9.Qm_A-zZ9yX.k";

describe("trackHrefs", () => {
  it("builds the calendar and photo hrefs for a mixed-case base64url token", () => {
    expect(trackHrefs("en", TOKEN)).toEqual({
      calendarHref: `/en/track/${TOKEN}/calendar.ics`,
      photoHref: `/en/track/${TOKEN}/photo`,
    });
  });

  it("keeps the locale prefix of the page it serves", () => {
    expect(trackHrefs("de", TOKEN).photoHref).toBe(`/de/track/${TOKEN}/photo`);
  });
});
