/**
 * T-02, header half (spec 013 §5.4, AC-2 as ruled 2026-11-04, option (a); TASK-262): the
 * checkout steps page carries step 3's policy when both Stripe keys are configured, and nothing
 * else changes. The policy value itself is `tests/unit/pay-step-csp.test.ts`'s.
 */
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  STRIPE_KEY_NAMES,
  checkoutCspHeaders,
  isCheckoutStepsPath,
  strictCspSurface,
  strictPageCspHeaders,
  stripeKeysConfigured,
} from "../../src/lib/checkout-csp";
import { consentBootstrapHash } from "../../src/lib/consent-bootstrap";
import {
  CSP_HEADER,
  CSP_REPORT_ONLY_HEADER,
  payStepCspValue,
  strictPageCspValue,
} from "../../src/lib/csp";
import {
  appEnvironment,
  ga4MeasurementId,
  hostPlatform,
} from "../../src/lib/env.schema";
import { proxy } from "../../src/proxy";

const NONCE = "AAECAwQFBgcICQoLDA0ODw==";
const KEYS = {
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_PUBLISHABLE_KEY: "pk_test_fixture",
} as const;

/** What `next.config.ts` passes for production on Railway with no GA4 id, plus the nonce. */
const PRODUCTION_PAY_POLICY = payStepCspValue("production", {
  nonce: NONCE,
  inlineHashes: [consentBootstrapHash()],
  ga4: false,
  platform: "railway",
});

const PRODUCTION_RAILWAY = {
  APP_ENV: "production",
  RAILWAY_ENVIRONMENT_NAME: "production",
} as const;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function quietProxy(url: string, headers: Record<string, string> = {}) {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const response = proxy(new NextRequest(new Request(url, { headers })));
  vi.restoreAllMocks();
  return response;
}

/** The request header names the proxy hands downstream (Next's override list). */
function overriddenNames(response: Response): string[] {
  return (response.headers.get("x-middleware-override-headers") ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
}

function stubKeys(): void {
  for (const [name, value] of Object.entries(KEYS)) vi.stubEnv(name, value);
}

describe("the key test (wiring.ts's own: both keys, non-empty)", () => {
  it("is true only with both keys present and non-empty", () => {
    expect(STRIPE_KEY_NAMES).toEqual([
      "STRIPE_SECRET_KEY",
      "STRIPE_PUBLISHABLE_KEY",
    ]);
    expect(stripeKeysConfigured(KEYS)).toBe(true);
    expect(stripeKeysConfigured({})).toBe(false);
    expect(stripeKeysConfigured({ STRIPE_SECRET_KEY: "sk_test_x" })).toBe(
      false,
    );
    expect(stripeKeysConfigured({ STRIPE_PUBLISHABLE_KEY: "pk_test_x" })).toBe(
      false,
    );
    expect(stripeKeysConfigured({ ...KEYS, STRIPE_SECRET_KEY: "" })).toBe(
      false,
    );
    expect(stripeKeysConfigured({ ...KEYS, STRIPE_PUBLISHABLE_KEY: "" })).toBe(
      false,
    );
  });
});

describe("the path (the checkout steps page and nothing else)", () => {
  it("matches /{launch locale}/checkout exactly", () => {
    for (const path of ["/en/checkout", "/de/checkout", "/pl/checkout"]) {
      expect(isCheckoutStepsPath(path), path).toBe(true);
    }
  });

  it("matches no other path, including the confirmation and the return route", () => {
    for (const path of [
      "/",
      "/en",
      "/checkout",
      "/xx/checkout",
      "/en/checkout/",
      "/en/checkout/done",
      "/en/checkout/return",
      "/en/basket",
      "/en/checkoutx",
      "/en/flowers/checkout",
      "/api/checkout/start",
    ]) {
      expect(isCheckoutStepsPath(path), path).toBe(false);
      expect(checkoutCspHeaders(path, KEYS), path).toBeNull();
    }
  });
});

describe("checkoutCspHeaders", () => {
  it("is null on the steps page without both keys: today's policy stays", () => {
    expect(checkoutCspHeaders("/en/checkout", {})).toBeNull();
    expect(
      checkoutCspHeaders("/en/checkout", { STRIPE_SECRET_KEY: "sk_live_x" }),
    ).toBeNull();
  });

  it("sends the pay-step policy as Report-Only, and only that, while the deployment reports", () => {
    const headers = checkoutCspHeaders(
      "/en/checkout",
      { ...KEYS, ...PRODUCTION_RAILWAY },
      () => NONCE,
    );
    expect(headers).toEqual([
      { key: CSP_REPORT_ONLY_HEADER, value: PRODUCTION_PAY_POLICY },
    ]);
  });

  it("adds the enforcing header, same value, only under CSP_REPORT_ONLY=false", () => {
    const headers = checkoutCspHeaders(
      "/en/checkout",
      { ...KEYS, ...PRODUCTION_RAILWAY, CSP_REPORT_ONLY: "false" },
      () => NONCE,
    );
    expect(headers).toEqual([
      { key: CSP_REPORT_ONLY_HEADER, value: PRODUCTION_PAY_POLICY },
      { key: CSP_HEADER, value: PRODUCTION_PAY_POLICY },
    ]);
    for (const value of ["true", "False", "0", ""]) {
      const reported = checkoutCspHeaders(
        "/en/checkout",
        { ...KEYS, ...PRODUCTION_RAILWAY, CSP_REPORT_ONLY: value },
        () => NONCE,
      );
      expect(
        reported?.map((header) => header.key),
        value,
      ).toEqual([CSP_REPORT_ONLY_HEADER]);
    }
  });

  it("draws a fresh nonce on every call", () => {
    const first = checkoutCspHeaders("/en/checkout", KEYS)?.[0]?.value ?? "";
    const second = checkoutCspHeaders("/en/checkout", KEYS)?.[0]?.value ?? "";
    const nonceOf = (value: string) => /'nonce-([^']+)'/u.exec(value)?.[1];
    expect(nonceOf(first)).toBeDefined();
    expect(nonceOf(first)).not.toBe(nonceOf(second));
  });
});

describe("the proxy", () => {
  it("puts the policy on the response and on the request of the steps page, with both keys", () => {
    stubKeys();
    const response = quietProxy("https://example.com/en/checkout?step=review");
    const value = response.headers.get(CSP_REPORT_ONLY_HEADER) ?? "";
    expect(value).toBe(
      payStepCspValue(appEnvironment(process.env), {
        nonce: /'nonce-([^']+)'/u.exec(value)?.[1] ?? "missing",
        inlineHashes: [consentBootstrapHash()],
        ga4: ga4MeasurementId(process.env) !== undefined,
        platform: hostPlatform(process.env),
      }),
    );
    expect(response.headers.get(CSP_HEADER)).toBeNull();
    expect(overriddenNames(response)).toContain(
      CSP_REPORT_ONLY_HEADER.toLowerCase(),
    );
    expect(
      response.headers.get(
        `x-middleware-request-${CSP_REPORT_ONLY_HEADER.toLowerCase()}`,
      ),
    ).toBe(value);
  });

  it("enforces under CSP_REPORT_ONLY=false, the same value on both names", () => {
    stubKeys();
    vi.stubEnv("CSP_REPORT_ONLY", "false");
    const response = quietProxy("https://example.com/de/checkout");
    const enforced = response.headers.get(CSP_HEADER);
    expect(enforced).toMatch(/'nonce-[A-Za-z0-9+/]{22}==' 'strict-dynamic'/u);
    expect(response.headers.get(CSP_REPORT_ONLY_HEADER)).toBe(enforced);
    expect(
      response.headers.get(`x-middleware-request-${CSP_HEADER.toLowerCase()}`),
    ).toBe(enforced);
  });

  it("drops a client-sent CSP request header, so Next can only read our nonce", () => {
    stubKeys();
    const response = quietProxy("https://example.com/en/checkout", {
      [CSP_HEADER]: "script-src 'nonce-attackerattackerattack=='",
    });
    expect(overriddenNames(response)).not.toContain(CSP_HEADER.toLowerCase());
    expect(
      response.headers.get(`x-middleware-request-${CSP_HEADER.toLowerCase()}`),
    ).toBeNull();
  });

  it("gives two requests two nonces", () => {
    stubKeys();
    const first = quietProxy("https://example.com/en/checkout").headers.get(
      CSP_REPORT_ONLY_HEADER,
    );
    const second = quietProxy("https://example.com/en/checkout").headers.get(
      CSP_REPORT_ONLY_HEADER,
    );
    expect(first).not.toBeNull();
    expect(first).not.toBe(second);
  });

  it("sets no CSP on the steps page without both keys", () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
    vi.stubEnv("STRIPE_PUBLISHABLE_KEY", "");
    const response = quietProxy("https://example.com/en/checkout");
    expect(response.headers.get(CSP_REPORT_ONLY_HEADER)).toBeNull();
    expect(response.headers.get(CSP_HEADER)).toBeNull();
    expect(overriddenNames(response).join(",")).not.toMatch(
      /content-security-policy/u,
    );
  });

  it("sets no CSP on any other path, with both keys", () => {
    stubKeys();
    for (const path of [
      "/",
      "/en",
      "/en/checkout/done",
      "/en/checkout/return",
      "/en/basket",
      "/api/health",
    ]) {
      const response = quietProxy(`https://example.com${path}`);
      expect(response.headers.get(CSP_REPORT_ONLY_HEADER), path).toBeNull();
      expect(response.headers.get(CSP_HEADER), path).toBeNull();
      expect(overriddenNames(response).join(","), path).not.toMatch(
        /content-security-policy/u,
      );
    }
  });
});

/**
 * SEC-6 (spec 004 AC-23, enforcement half; ADR-0016; TASK-591): the per-request surfaces carry an
 * **enforced** nonce policy from the proxy, with no `CSP_REPORT_ONLY` set at all. Each surface is
 * rendered per request (`force-dynamic`), so Next stamps the nonce on its own scripts and nothing
 * depends on the cache handler's flight hashes, which is the only reason the static policy is
 * Report-Only.
 */
const STRICT_PATHS = [
  "/admin",
  "/admin/orders/0b9f4c1e",
  "/admin/sign-in",
  "/vendor",
  "/vendor/orders/a1/photo",
  "/vendor/sign-in",
  "/en/account",
  "/en/account/details",
  "/pl/account/orders/FO-1234",
  "/de/account/sign-in/confirm",
  "/en/track",
  "/de/track/tok3n",
  "/en/review/tok3n",
  "/pl/review/tok3n/stop",
] as const;

/** One directive's sources, or `undefined` when the policy has no such directive. */
function directive(policy: string, name: string): string | undefined {
  return policy
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `))
    ?.slice(name.length + 1);
}

describe("the strict policy on the per-request surfaces (SEC-6, TASK-591)", () => {
  for (const path of STRICT_PATHS) {
    it(`enforces a nonce policy on ${path} with CSP_REPORT_ONLY unset`, () => {
      const response = quietProxy(`https://example.com${path}`);
      const enforced = response.headers.get(CSP_HEADER) ?? "";
      expect(enforced, path).not.toBe("");
      const script = directive(enforced, "script-src") ?? "";
      expect(script, path).toMatch(
        /'nonce-[A-Za-z0-9+/]{22}==' 'strict-dynamic'/u,
      );
      expect(script, path).not.toContain("'unsafe-inline'");
      expect(script, path).not.toContain("'unsafe-eval'");
      expect(directive(enforced, "frame-ancestors"), path).toBe("'none'");
      expect(directive(enforced, "base-uri"), path).toBe("'none'");
      expect(directive(enforced, "object-src"), path).toBe("'none'");
      expect(directive(enforced, "form-action"), path).toBe(
        path === "/en/account"
          ? "'self' https://accounts.google.com https://appleid.apple.com"
          : "'self'",
      );
      expect(directive(enforced, "report-uri"), path).toBe("/api/csp-report");
      expect(directive(enforced, "report-to"), path).toBe("csp-endpoint");
      // The static Report-Only value is replaced by the same policy, so its reports are about
      // this policy, and Next reads the nonce from the request's copy.
      expect(response.headers.get(CSP_REPORT_ONLY_HEADER), path).toBe(enforced);
      expect(
        response.headers.get(
          `x-middleware-request-${CSP_HEADER.toLowerCase()}`,
        ),
        path,
      ).toBe(enforced);
    });
  }

  it("draws a fresh nonce per request", () => {
    const first = quietProxy("https://example.com/admin").headers.get(
      CSP_HEADER,
    );
    const second = quietProxy("https://example.com/admin").headers.get(
      CSP_HEADER,
    );
    expect(first).not.toBeNull();
    expect(first).not.toBe(second);
  });

  it("drops a client-sent CSP request header on a strict surface", () => {
    const attacker = "script-src 'nonce-attackerattackerattack=='";
    const response = quietProxy("https://example.com/admin/orders", {
      [CSP_HEADER]: attacker,
      [CSP_REPORT_ONLY_HEADER]: attacker,
    });
    for (const name of [CSP_HEADER, CSP_REPORT_ONLY_HEADER]) {
      const sent = response.headers.get(
        `x-middleware-request-${name.toLowerCase()}`,
      );
      expect(sent, name).not.toBeNull();
      expect(sent, name).not.toContain("attacker");
    }
  });

  it("leaves the public pages and look-alike paths on the static policy", () => {
    for (const path of [
      "/",
      "/en",
      "/en/poland/flowers",
      "/en/checkout/done",
      "/en/basket",
      "/en/plan/tok3n",
      "/en/trackx",
      "/en/reviews",
      "/en/accounts",
      "/track/tok3n",
      "/xx/account",
      "/administrator",
      "/vendors",
      "/api/health",
    ]) {
      const response = quietProxy(`https://example.com${path}`);
      expect(response.headers.get(CSP_HEADER), path).toBeNull();
      expect(response.headers.get(CSP_REPORT_ONLY_HEADER), path).toBeNull();
    }
  });
});

describe("strictCspSurface and strictPageCspHeaders (TASK-591)", () => {
  it("names the surface of each per-request path", () => {
    expect(
      [
        "/admin",
        "/admin/risk/1",
        "/vendor",
        "/vendor/days",
        "/en/account",
        "/de/account/privacy",
        "/pl/track",
        "/en/track/tok3n/photo",
        "/en/review/tok3n",
      ].map(strictCspSurface),
    ).toEqual([
      "admin",
      "admin",
      "florist",
      "florist",
      "account",
      "account",
      "track",
      "track",
      "review",
    ]);
    for (const path of [
      "/en/checkout",
      "/en/plan/x",
      "/en/trackx",
      "/adminx",
    ]) {
      expect(strictCspSurface(path), path).toBeNull();
    }
  });

  it("sends strictPageCspValue on both names, enforced whatever CSP_REPORT_ONLY says", () => {
    const policy = strictPageCspValue("production", {
      nonce: NONCE,
      inlineHashes: [consentBootstrapHash()],
      ga4: false,
      platform: "railway",
    });
    for (const flag of [
      {},
      { CSP_REPORT_ONLY: "true" },
      { CSP_REPORT_ONLY: "false" },
    ]) {
      expect(
        strictPageCspHeaders(
          "/admin/orders",
          { ...PRODUCTION_RAILWAY, ...flag },
          () => NONCE,
        ),
      ).toEqual([
        { key: CSP_REPORT_ONLY_HEADER, value: policy },
        { key: CSP_HEADER, value: policy },
      ]);
    }
  });

  it("keeps the provider origins on /{locale}/account only", () => {
    const formAction = (path: string) =>
      /form-action ([^;]+);/u.exec(
        strictPageCspHeaders(path, PRODUCTION_RAILWAY, () => NONCE)?.[1]
          ?.value ?? "",
      )?.[1];
    expect(formAction("/de/account")).toBe(
      "'self' https://accounts.google.com https://appleid.apple.com",
    );
    expect(formAction("/de/account/details")).toBe("'self'");
    expect(formAction("/vendor")).toBe("'self'");
  });

  it("leaves checkout to checkoutCspHeaders: the steps page is not a strict surface", () => {
    expect(strictPageCspHeaders("/en/checkout", PRODUCTION_RAILWAY)).toBeNull();
    stubKeys();
    const value = quietProxy("https://example.com/en/checkout").headers.get(
      CSP_REPORT_ONLY_HEADER,
    );
    expect(value).toContain("https://js.stripe.com");
  });
});
