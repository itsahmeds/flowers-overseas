/**
 * Token pages whose form posts a server action (TASK-583, ORD-1). Under `Referrer-Policy:
 * no-referrer` a browser sends `Origin: null` on the form `POST` (Fetch, "serializing a request
 * origin"), and Next 16 aborts a server action whose `Origin` host is not the `Host`
 * (`action-handler.js`, `originHeader === 'null' ? 'null' : new URL(originHeader).host`). Under
 * `strict-origin` the `POST` carries the page's own origin, and any `Referer` the page causes names
 * the origin only, so the token in the address never leaves. One case per route; the real-browser
 * half is `tests/e2e/token-form-origin.spec.ts`.
 */
import { describe, expect, it } from "vitest";

import {
  basketReminderHeaderRules,
  planHeaderRules,
  reviewHeaderRules,
} from "@/lib/transactional-headers";
import type { TransactionalHeaderRule } from "@/modules/seo/transactional";

const HOST = "staging.flowersoverseas.com";
const TOKEN = "T".repeat(43);

/** The `Referrer-Policy` a rule list sends for one `source`. */
function policyOf(
  rules: readonly TransactionalHeaderRule[],
  source: string,
): string | undefined {
  return rules
    .find((rule) => rule.source === source)
    ?.headers.find((header) => header.key === "Referrer-Policy")?.value;
}

/**
 * What a browser sends from a page under `policy` (Referrer Policy §8.3 "determine request's
 * referrer", Fetch "serializing a request origin"), for the two policies in play: the `Origin` of
 * a same-origin form `POST`, and the `Referer` of a request to another https site.
 */
function sentFrom(
  policy: string | undefined,
  page: URL,
): { origin: string; referer: string | undefined } {
  if (policy === "strict-origin") {
    return { origin: page.origin, referer: `${page.origin}/` };
  }
  return { origin: "null", referer: undefined };
}

/** Next's server-action CSRF check, as `action-handler.js` makes it with no `allowedOrigins`. */
function nextAdmits(origin: string): boolean {
  return (origin === "null" ? "null" : new URL(origin).host) === HOST;
}

const ROUTES = [
  {
    name: "the review form",
    rules: reviewHeaderRules,
    source: "/:locale/review/:token",
    path: `/en/review/${TOKEN}`,
  },
  {
    name: "the review opt-out page",
    rules: reviewHeaderRules,
    source: "/:locale/review/:token/stop",
    path: `/en/review/${TOKEN}/stop`,
  },
  {
    name: "the plan status page (and the public cancel page it also matches)",
    rules: planHeaderRules,
    source: "/:locale/plan/:token",
    path: `/en/plan/${TOKEN}`,
  },
  {
    name: "the basket-reminder unsubscribe page",
    rules: basketReminderHeaderRules,
    source: "/:locale/basket/unsubscribe/:token",
    path: `/en/basket/unsubscribe/${TOKEN}`,
  },
] as const;

describe("ORD-1: token pages with a server-action form send strict-origin", () => {
  for (const route of ROUTES) {
    it(`${route.name}: the POST carries the real Origin and no Referer carries the token`, () => {
      const policy = policyOf(route.rules(), route.source);
      expect(policy).toBe("strict-origin");

      const sent = sentFrom(policy, new URL(`https://${HOST}${route.path}`));
      expect(nextAdmits(sent.origin)).toBe(true);
      expect(sent.referer).toBe(`https://${HOST}/`);
    });
  }
});

describe("token routes with no form keep no-referrer", () => {
  it("the plan cancel receipt", () => {
    expect(policyOf(planHeaderRules(), "/:locale/plan/cancel/done")).toBe(
      "no-referrer",
    );
  });

  it("the basket restore link, link-ended page and one-click unsubscribe POST", () => {
    const rules = basketReminderHeaderRules();
    for (const source of [
      "/:locale/basket/restore/:token",
      "/:locale/basket/link-ended",
      "/api/basket-reminders/unsubscribe/:token",
    ]) {
      expect(policyOf(rules, source), source).toBe("no-referrer");
    }
  });
});

describe("the model above", () => {
  it("a no-referrer page sends Origin: null, which Next refuses", () => {
    const sent = sentFrom("no-referrer", new URL(`https://${HOST}/en/x`));
    expect(sent.origin).toBe("null");
    expect(nextAdmits(sent.origin)).toBe(false);
  });
});
