/**
 * Spec 014's Airwallex step 4 (TASK-502):
 *  - AC-11 (T-11): `paymentMethodTypesFor(…, 'airwallex')` is exactly card, Apple Pay and Google
 *    Pay for every buyer country in GBP, EUR and PLN; BLIK, P24, iDEAL, Bancontact and Klarna
 *    rows exist and stay off with their flags and config rows on; no request input exists.
 *  - AC-21, policy half (T-21): step 4's policy for Airwallex carries no Stripe origin and exactly
 *    `AIRWALLEX_CSP_ORIGINS` with the nonce and `'strict-dynamic'`; Stripe's carries no Airwallex
 *    origin; the proxy sends the hosted policy only for `?pay=hosted` with all four keys, and
 *    tells the page what the address asked for. Island half: the press redirects to the hosted
 *    page with the intent the server answered, never an amount of its own; the markup carries the
 *    same button label and amount, the hidden processor tag and no Stripe or processor name.
 *  - AC-24 (T-24): the two new keys in four locales; `relayMatches` finds nothing in them or in
 *    the rendered hosted panel; `airwallexLocale` maps the four locales as §7 lists.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { relayMatches } from "../../src/config/honesty.ts";
import {
  PAYMENT_METHODS,
  type PaymentMethod,
} from "../../src/config/payment-methods.ts";
import {
  PAY_VARIANT_HEADER,
  asksForHostedVariant,
  checkoutCspHeaders,
} from "../../src/lib/checkout-csp";
import { consentBootstrapHash } from "../../src/lib/consent-bootstrap";
import { CSP_REPORT_ONLY_HEADER, payStepCspValue } from "../../src/lib/csp";
import { loadMessages } from "../../src/modules/i18n/messages.ts";
import { airwallexLocale } from "../../src/modules/payments/airwallex/locale.ts";
import { airwallexPaymentStep } from "../../src/modules/payments/airwallex/steps.ts";
import { FakePaymentProvider } from "../../src/modules/payments/fake/index.ts";
import { AIRWALLEX_CSP_ORIGINS } from "../../src/modules/payments/airwallex/version.ts";
import {
  AIRWALLEX_METHOD_CAPABILITIES,
  methodFlagKey,
  paymentMethodTypesFor,
} from "../../src/modules/payments/methods.ts";
import { HostedPaymentPanel } from "../../src/modules/ui/checkout/payment/HostedPaymentPanel.tsx";
import {
  AIRWALLEX_SDK_URL,
  createHostedController,
  type HostedCheckoutOptions,
} from "../../src/modules/ui/checkout/payment/hosted-controller.ts";
import type { PayAnswer } from "../../src/modules/ui/checkout/payment/controller.ts";
import { proxy } from "../../src/proxy";

const NONCE = "AAECAwQFBgcICQoLDA0ODw==";
const STRIPE_KEYS = {
  STRIPE_SECRET_KEY: "sk_test_fixture",
  STRIPE_PUBLISHABLE_KEY: "pk_test_fixture",
} as const;
const AIRWALLEX_KEYS = {
  AIRWALLEX_ENV: "demo",
  AIRWALLEX_CLIENT_ID: "client_fixture",
  AIRWALLEX_API_KEY: "api_key_fixture",
  AIRWALLEX_WEBHOOK_SECRET: "whsec_fixture",
} as const;
const STAGING = { APP_ENV: "staging" } as const;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------------------------
// AC-11
// ---------------------------------------------------------------------------------------------

/** Every config row available and settled by Stripe: the widest registry the founder can set. */
const EVERYTHING_AVAILABLE: readonly PaymentMethod[] = [
  ...PAYMENT_METHODS,
  // Google Pay's config row comes with the Stripe account (TASK-266); its shape is planted here.
  {
    id: "google-pay",
    displayName: "Google Pay",
    kind: "wallet",
    markets: [],
    available: true,
    owningSpec: "013",
  } as unknown as PaymentMethod,
].map((method) => ({ ...method, available: true, processor: "stripe" }));
const EVERY_FLAG = new Set(
  AIRWALLEX_METHOD_CAPABILITIES.map((row) => methodFlagKey(row.id)),
);

describe("AC-11: Airwallex's methods", () => {
  it("are exactly card, Apple Pay and Google Pay for every buyer country in GBP, EUR and PLN", () => {
    for (const currency of ["GBP", "EUR", "PLN"]) {
      for (const country of ["GB", "PL", "DE", "NL", "BE", "FR", "US"]) {
        expect(
          paymentMethodTypesFor(
            { buyerCountryDeclared: country, currency },
            { enabledFlags: EVERY_FLAG, registry: EVERYTHING_AVAILABLE },
            "airwallex",
          ).methods,
          `${country} ${currency}`,
        ).toEqual(["card", "apple-pay", "google-pay"]);
      }
    }
  });

  it("holds the five later rows, each not offered, so neither a flag nor a config row turns one on", () => {
    const later = AIRWALLEX_METHOD_CAPABILITIES.filter(
      (row) => row.offered === false,
    ).map((row) => row.id);
    expect(later).toEqual(["blik", "p24", "ideal", "bancontact", "klarna"]);
    expect(
      paymentMethodTypesFor(
        { buyerCountryDeclared: "PL", currency: "PLN" },
        { enabledFlags: EVERY_FLAG, registry: EVERYTHING_AVAILABLE },
        "airwallex",
      ).providerTypes,
    ).toEqual(["card"]);
  });

  it("offers nothing Stripe would not: today's config rows are off, so both lists are empty", () => {
    const selection = { buyerCountryDeclared: "GB", currency: "GBP" };
    const sources = { enabledFlags: EVERY_FLAG, registry: PAYMENT_METHODS };
    expect(
      paymentMethodTypesFor(selection, sources, "airwallex").methods,
    ).toEqual([]);
    expect(paymentMethodTypesFor(selection, sources, "stripe").methods).toEqual(
      [],
    );
  });

  it("takes no request input: the list is a function of country, currency, flags and processor", () => {
    const sources = {
      enabledFlags: EVERY_FLAG,
      registry: EVERYTHING_AVAILABLE,
    };
    const one = paymentMethodTypesFor(
      { buyerCountryDeclared: "PL", currency: "EUR" },
      sources,
      "airwallex",
    );
    const two = paymentMethodTypesFor(
      { buyerCountryDeclared: "PL", currency: "EUR" },
      sources,
      "airwallex",
    );
    expect(two).toEqual(one);
  });
});

// ---------------------------------------------------------------------------------------------
// AC-21, the policy
// ---------------------------------------------------------------------------------------------

function directive(policy: string, name: string): string[] {
  const found = policy
    .split(";")
    .map((part) => part.trim().split(/\s+/u))
    .find(([first]) => first === name);
  return found?.slice(1) ?? [];
}

const OPTIONS = {
  nonce: NONCE,
  inlineHashes: [consentBootstrapHash()],
  ga4: false,
  platform: "railway",
} as const;

describe("AC-21: step 4's policy per processor", () => {
  const stripe = payStepCspValue("staging", OPTIONS);
  const hosted = payStepCspValue("staging", {
    ...OPTIONS,
    processor: "airwallex",
  });
  const plain = payStepCspValue("staging", {
    ...OPTIONS,
    processor: "stripe",
  });

  it("names no Stripe origin for Airwallex, and adds exactly AIRWALLEX_CSP_ORIGINS with the nonce and 'strict-dynamic'", () => {
    expect(hosted).not.toMatch(/stripe/iu);
    const script = directive(hosted, "script-src");
    const base = directive(stripe, "script-src").filter(
      (value) => !value.includes("stripe"),
    );
    expect(script).toEqual([...base, ...AIRWALLEX_CSP_ORIGINS.script]);
    expect(script).toContain(`'nonce-${NONCE}'`);
    expect(script).toContain("'strict-dynamic'");
    expect(directive(hosted, "frame-src")).not.toContain(
      "https://static.airwallex.com",
    );
  });

  it("names no Airwallex origin for Stripe (the default is Stripe's)", () => {
    expect(stripe).not.toMatch(/airwallex/iu);
    expect(plain).toBe(stripe);
  });

  it("loads Airwallex.js from an origin the policy names", () => {
    expect(AIRWALLEX_CSP_ORIGINS.script).toContain(
      new URL(AIRWALLEX_SDK_URL).origin,
    );
  });

  it("is sent for `?pay=hosted` only with all four Airwallex keys, else Stripe's", () => {
    const value = (env: Record<string, string>, hosted: boolean) =>
      checkoutCspHeaders("/pl/checkout", env, () => NONCE, hosted)?.[0]?.value;
    const both = { ...STRIPE_KEYS, ...AIRWALLEX_KEYS, ...STAGING };
    expect(value(both, true)).toMatch(/static\.airwallex\.com/u);
    expect(value(both, true)).not.toMatch(/stripe/iu);
    expect(value(both, false)).toMatch(/js\.stripe\.com/u);
    expect(value(both, false)).not.toMatch(/airwallex/iu);
    // Without the Airwallex keys the parameter changes nothing.
    expect(value({ ...STRIPE_KEYS, ...STAGING }, true)).not.toMatch(
      /airwallex/iu,
    );
    // A partial set is no set.
    const partial = { ...AIRWALLEX_KEYS, AIRWALLEX_API_KEY: "" };
    expect(value({ ...STRIPE_KEYS, ...partial, ...STAGING }, true)).not.toMatch(
      /airwallex/iu,
    );
  });

  it("reads only `pay=hosted` from the address", () => {
    expect(
      asksForHostedVariant(new URLSearchParams("step=review&pay=hosted")),
    ).toBe(true);
    for (const search of [
      "",
      "step=review",
      "pay=Hosted",
      "pay=airwallex",
      "pay=",
    ]) {
      expect(asksForHostedVariant(new URLSearchParams(search)), search).toBe(
        false,
      );
    }
  });
});

function quietProxy(url: string, headers: Record<string, string> = {}) {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const response = proxy(new NextRequest(new Request(url, { headers })));
  vi.restoreAllMocks();
  return response;
}

function stub(env: Record<string, string>): void {
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
}

describe("AC-21: the proxy", () => {
  it("sends the hosted policy and tells the page the address asked for it", () => {
    stub({ ...STRIPE_KEYS, ...AIRWALLEX_KEYS, ...STAGING });
    const response = quietProxy(
      "https://staging.flowersoverseas.com/pl/checkout?step=review&pay=hosted",
    );
    const policy = response.headers.get(CSP_REPORT_ONLY_HEADER) ?? "";
    expect(policy).toMatch(/static\.airwallex\.com/u);
    expect(policy).not.toMatch(/stripe/iu);
    expect(
      response.headers.get(`x-middleware-request-${PAY_VARIANT_HEADER}`),
    ).toBe("hosted");
  });

  it("drops a client-sent variant header and sends Stripe's policy without the parameter", () => {
    stub({ ...STRIPE_KEYS, ...AIRWALLEX_KEYS, ...STAGING });
    const response = quietProxy(
      "https://staging.flowersoverseas.com/pl/checkout?step=review",
      { [PAY_VARIANT_HEADER]: "hosted" },
    );
    expect(response.headers.get(CSP_REPORT_ONLY_HEADER)).toMatch(
      /js\.stripe\.com/u,
    );
    expect(
      response.headers.get(`x-middleware-request-${PAY_VARIANT_HEADER}`),
    ).toBeNull();
  });

  it("ignores the parameter on any other path", () => {
    stub({ ...STRIPE_KEYS, ...AIRWALLEX_KEYS, ...STAGING });
    const response = quietProxy(
      "https://staging.flowersoverseas.com/pl/checkout/done?pay=hosted",
    );
    expect(
      response.headers.get(`x-middleware-request-${PAY_VARIANT_HEADER}`),
    ).toBeNull();
    expect(response.headers.get(CSP_REPORT_ONLY_HEADER) ?? "").not.toMatch(
      /airwallex/iu,
    );
  });
});

// ---------------------------------------------------------------------------------------------
// AC-21, the island
// ---------------------------------------------------------------------------------------------

function form(): FormData {
  const data = new FormData();
  data.set("seenTotalMinor", "4599");
  data.set("seenCurrency", "GBP");
  data.set("processor", "airwallex");
  return data;
}

function controller(
  answer: PayAnswer,
  redirected = true,
  mode: "test" | "live" = "test",
) {
  const redirects: HostedCheckoutOptions[] = [];
  const posted: FormData[] = [];
  let redirecting = 0;
  const hosted = createHostedController({
    preparation: {
      mode,
      currency: "GBP",
      methodTypes: ["card", "apple-pay", "google-pay"],
    },
    locale: "en-gb",
    hostedLocale: "en",
    origin: "https://staging.flowersoverseas.com",
    unavailableKey: "payments.error.unavailable",
    pay: (data) => {
      posted.push(data);
      return Promise.resolve(answer);
    },
    redirect: (options) => {
      redirects.push(options);
      return Promise.resolve(redirected);
    },
    onRedirecting: () => {
      redirecting += 1;
    },
  });
  return { hosted, redirects, posted, redirecting: () => redirecting };
}

describe("AC-21: the hosted panel's press", () => {
  it("places through the server, then sends the buyer to the hosted page for the intent it answered", async () => {
    const run = controller({
      kind: "hosted",
      intentId: "int_fixture_1",
      clientSecret: "secret_fixture_1",
    });
    const sent = form();
    expect(await run.hosted.pay(sent)).toEqual({ kind: "left" });
    expect(run.posted).toEqual([sent]);
    expect(run.redirecting()).toBe(1);
    expect(run.redirects).toEqual([
      {
        env: "demo",
        intent_id: "int_fixture_1",
        client_secret: "secret_fixture_1",
        currency: "GBP",
        successUrl: "https://staging.flowersoverseas.com/en-gb/checkout/return",
        locale: "en",
        methods: ["card", "applepay", "googlepay"],
      },
    ]);
  });

  it("uses Airwallex's production environment for a live step", async () => {
    const run = controller(
      { kind: "hosted", intentId: "int_live", clientSecret: "secret_live" },
      true,
      "live",
    );
    await run.hosted.pay(form());
    expect(run.redirects[0]?.env).toBe("prod");
  });

  it("says payments are unavailable when Airwallex.js cannot load, after the order is placed", async () => {
    const run = controller(
      { kind: "hosted", intentId: "int_x", clientSecret: "secret_x" },
      false,
    );
    expect(await run.hosted.pay(form())).toEqual({
      kind: "message",
      messageKey: "payments.error.unavailable",
    });
  });

  it("shows the server's message, follows its redirect, and never redirects on a Stripe answer", async () => {
    const error = controller({
      kind: "error",
      messageKey: "payments.error.generic",
    });
    expect(await error.hosted.pay(form())).toEqual({
      kind: "message",
      messageKey: "payments.error.generic",
    });
    const moved = controller({
      kind: "redirect",
      location: "/pl/checkout?step=review",
    });
    expect(await moved.hosted.pay(form())).toEqual({
      kind: "navigate",
      location: "/pl/checkout?step=review",
    });
    const stripe = controller({ kind: "confirm", clientSecret: "pi_secret" });
    expect(await stripe.hosted.pay(form())).toEqual({
      kind: "message",
      messageKey: "payments.error.unavailable",
    });
    for (const run of [error, moved, stripe]) {
      expect(run.redirects).toEqual([]);
      expect(run.redirecting()).toBe(0);
    }
  });
});

const LOCALES = ["en", "en-gb", "de", "pl"] as const;

function message(locale: string, key: string): string {
  let node: unknown = loadMessages(locale, ["payments", "checkout"]);
  for (const part of key.split(".")) {
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node !== "string") throw new Error(`${locale} ${key} missing`);
  return node;
}

function panelHtml(locale: string): string {
  return renderToStaticMarkup(
    <HostedPaymentPanel
      hostedLocale={airwallexLocale(locale)}
      locale={locale}
      messageKeys={{
        generic: "payments.error.generic",
        unavailable: "payments.error.unavailable",
      }}
      messages={{
        "payments.error.methodsChanged": message(
          locale,
          "payments.error.methodsChanged",
        ),
      }}
      initialMessageKey="payments.error.methodsChanged"
      notice={message(locale, "payments.step.hostedNotice")}
      pay={() => Promise.resolve({ kind: "error", messageKey: "x" })}
      payLabel="Pay £45.99 and place order"
      pendingLabel={message(locale, "payments.step.submitting")}
      preparation={{ mode: "test", currency: "GBP", methodTypes: ["card"] }}
      redirectingLabel={message(locale, "payments.step.redirecting")}
      seenTotal={{ amountMinor: 4599, currency: "GBP" }}
      title={message(locale, "payments.step.payTitle")}
    >
      <p data-fo-pre-contract="">pre-contract</p>
    </HostedPaymentPanel>,
  );
}

describe("AC-21, AC-24: the hosted panel's markup and words", () => {
  it("carries the seen total, the processor tag, the notice and the pre-contract block, and no Stripe or processor name", () => {
    for (const locale of LOCALES) {
      const html = panelHtml(locale);
      expect(html).toMatch(
        /<input[^>]*name="seenTotalMinor"[^>]*value="4599"/u,
      );
      expect(html).toMatch(/<input[^>]*name="seenCurrency"[^>]*value="GBP"/u);
      expect(html).toMatch(
        /<input[^>]*name="processor"[^>]*value="airwallex"/u,
      );
      expect(html).toContain(message(locale, "payments.step.hostedNotice"));
      expect(html).toContain("data-fo-pre-contract");
      // The methods-changed notice is announced in the live region on arrival (AC-4).
      expect(html).toContain(message(locale, "payments.error.methodsChanged"));
      expect(html).toMatch(/aria-live="polite"/u);
      expect(html).not.toMatch(/stripe/iu);
      expect(html.replace('value="airwallex"', "")).not.toMatch(/airwallex/iu);
      // Server markup has no pay button: without JavaScript the <noscript> notice speaks.
      expect(html).not.toContain("data-fo-pay-button");
      expect(relayMatches(html, locale), locale).toEqual([]);
    }
  });

  it("has both new keys in four locales, German and Polish drafted, none naming a processor or a partner", () => {
    for (const key of [
      "payments.step.hostedNotice",
      "payments.step.redirecting",
    ]) {
      const english = message("en", key);
      for (const locale of LOCALES) {
        const text = message(locale, key);
        expect(text.length, `${locale} ${key}`).toBeGreaterThan(0);
        expect(text, `${locale} ${key}`).not.toMatch(/[–—]/u);
        expect(text, `${locale} ${key}`).not.toMatch(/stripe|airwallex/iu);
        expect(relayMatches(text, locale), `${locale} ${key}`).toEqual([]);
        if (locale === "de" || locale === "pl") expect(text).not.toBe(english);
      }
    }
    expect(message("en", "payments.step.hostedNotice")).toBe(
      "You will enter your payment details on a secure payment page.",
    );
  });

  it("maps the hosted page's language as §7 lists", () => {
    expect(LOCALES.map(airwallexLocale)).toEqual(["en", "en", "de", "pl"]);
    expect(airwallexLocale("ar-XB")).toBe("en");
    expect(airwallexLocale("constructor")).toBe("en");
  });
});

// ---------------------------------------------------------------------------------------------
// Money at step 4: the preparation echoes the total; what cannot be charged is not offered
// ---------------------------------------------------------------------------------------------

describe("the Airwallex step's preparation", () => {
  const step = airwallexPaymentStep("test", {
    provider: () => new FakePaymentProvider({ namespace: "unit-aw" }),
    methodSources: () =>
      Promise.resolve({
        enabledFlags: EVERY_FLAG,
        registry: EVERYTHING_AVAILABLE,
      }),
  });
  const prepare = (amountMinor: number, currency: string) =>
    step.prepare?.({
      amountMinor,
      currency,
      buyerCountryDeclared: "GB",
      locale: "en-gb",
      destinationCountries: ["PL"],
    });

  it("echoes the shown total in integer minor units, the methods Airwallex offers and the mode", async () => {
    expect(await prepare(4599, "GBP")).toEqual({
      kind: "ready",
      preparation: {
        processor: "airwallex",
        mode: "test",
        amountMinor: 4599,
        currency: "GBP",
        methodTypes: ["card", "apple-pay", "google-pay"],
      },
    });
  });

  it("offers no step for a zero total, a currency Airwallex is not charged in, or an unknown 3-decimal code", async () => {
    for (const [amount, currency] of [
      [0, "GBP"],
      [-1, "EUR"],
      [1.5, "PLN"],
      [4599, "HUF"],
      [4599, "KWD"],
    ] as const) {
      expect(
        await prepare(amount, currency),
        `${String(amount)} ${currency}`,
      ).toEqual({ kind: "payments_unavailable" });
    }
  });
});
