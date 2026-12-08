/**
 * Sign-in from a browser (TASK-530; QA-01, QA-02, QA-03). A browser sends `Origin: null` on a form
 * `POST` from a `no-referrer` page and the page's own origin from a `strict-origin` page (Fetch,
 * "append a request `Origin` header"). The CSRF check stays strict: it admits the real origin and
 * refuses `null`; the sign-in pages declare `strict-origin`, so the browser sends the real one.
 * The real-browser half is `tests/e2e/sign-in-origin.spec.ts`.
 */
import { describe, expect, it } from "vitest";

import { metadata as adminConfirmMetadata } from "@/app/admin/sign-in/confirm/page";
import { metadata as vendorMetadata } from "@/app/vendor/layout";
import { sameOrigin } from "@/lib/auth/surface";
import { accountHeaderRules } from "@/lib/transactional-headers";

const HOST = "staging.flowersoverseas.com";

/** A form `POST` as a browser sends it: `Host`, and `Origin` as the page's policy allows. */
function browserPost(origin: string): Request {
  return new Request(`https://${HOST}/admin/api/auth/confirm`, {
    method: "POST",
    headers: { host: HOST, origin },
  });
}

describe("the CSRF origin check (unchanged, strict)", () => {
  it("admits the page's own origin, which a strict-origin page sends", () => {
    expect(sameOrigin(browserPost(`https://${HOST}`))).toBe(true);
  });

  it("refuses Origin: null, which a no-referrer page sends", () => {
    expect(sameOrigin(browserPost("null"))).toBe(false);
  });

  it("refuses another site's origin", () => {
    expect(sameOrigin(browserPost("https://evil.example"))).toBe(false);
  });
});

describe("the sign-in pages' referrer policy", () => {
  it("QA-02: the admin confirm page is strict-origin", () => {
    expect(adminConfirmMetadata.referrer).toBe("strict-origin");
  });

  it("QA-01: the florist surface (sign-in and every portal form) is strict-origin", () => {
    expect(vendorMetadata.referrer).toBe("strict-origin");
  });

  it("QA-03: every buyer account address sends Referrer-Policy: strict-origin", () => {
    const rules = accountHeaderRules();
    expect(rules.map((rule) => rule.source)).toEqual([
      "/:locale/account",
      "/:locale/account/:path*",
    ]);
    for (const rule of rules) {
      expect(
        rule.headers.find((header) => header.key === "Referrer-Policy")?.value,
      ).toBe("strict-origin");
    }
  });
});
