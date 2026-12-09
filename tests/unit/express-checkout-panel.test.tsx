/**
 * Step 3's express checkout, client half (spec 013 §14 A-founder-2026-10-25a X.2 to X.5, X.7,
 * X.9, X.12; AC-54, AC-55, AC-57, AC-58, AC-59, AC-60, AC-61 and AC-62 unit halves; spec 010
 * AC-106 render half; T-54, T-55, T-58, T-60, T-62 unit halves; TASK-422). No network and no
 * Stripe key: Stripe.js is a double that records every call, and MSW refuses anything else.
 *
 *  - the controller against the double: the Elements options, the element's options and the
 *    sheet's options exactly (no shipping key; `lineItems` summing to `amount` for GBP, EUR and
 *    PLN baskets of one, two and five lines); `ready` with and without a wallet; `confirm` in
 *    X.4's order with exactly X.3's payer; every refusal; a decline after placement; a paid
 *    purchase in another tab; a cancelled sheet;
 *  - `exactLineItems`: zero, one minor unit off, a missing amount;
 *  - step 4's Payment Element: `defaultValues.billingDetails` and `wallets` per flag (AC-58);
 *  - the island's server HTML: the order of AC-54, nothing between the block and the element,
 *    the reserved space, JavaScript off, no client secret;
 *  - `ExpressArea` (step 3's server half): absent without the methods, in `demo`, when the lines
 *    do not sum to the total; in `test` the draft label, in `live` none; the privacy line;
 *  - the four keys of X.12 in four locales, no em or en dash, no relay words (AC-62).
 */
import { readFileSync } from "node:fs";

import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { createTranslator } from "next-intl";

import { relayMatches } from "../../src/config/honesty.ts";
import { requestCspNonce } from "../../src/lib/csp.ts";
import {
  registerPaymentStep,
  type StepScreen,
} from "../../src/modules/checkout";
import { infoPageExists, infoPagePath } from "../../src/modules/content";
import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import {
  createPaymentController,
  type PanelPreparation,
  type StripeLike,
} from "../../src/modules/ui/checkout/payment/controller.ts";
import {
  ExpressCheckoutPanel,
  type ExpressCheckoutPanelProps,
} from "../../src/modules/ui/checkout/payment/ExpressCheckoutPanel.tsx";
import {
  amountAfterShares,
  createExpressController,
  exactLineItems,
  expressSlots,
  type ExpressAnswer,
  type ExpressConfirmEvent,
  type ExpressPreparation,
  type ExpressState,
  type ExpressStripeLike,
  WALLET_FLAGS_ATTRIBUTE,
  WALLET_PROBE_SCRIPT,
  WALLET_SLOTS_ATTRIBUTE,
  walletFlagsValue,
  walletSlotsHint,
} from "../../src/modules/ui/checkout/payment/express-controller.ts";

vi.mock("next-intl/server", () => ({
  getTranslations: ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace?: string;
  }) =>
    Promise.resolve(
      createTranslator({
        locale,
        messages: loadMessages(locale, MESSAGE_NAMESPACES),
        ...(namespace === undefined ? {} : { namespace }),
      } as Parameters<typeof createTranslator>[0]),
    ),
}));

// The request's nonced policy, as the proxy sets it on step 3 (`src/lib/checkout-csp.ts`).
const NONCE = "bm9uY2Utb2YtdGhpcy1yZXF1ZXN0";
vi.mock("next/headers", () => ({
  headers: () =>
    Promise.resolve(
      new Headers({
        "content-security-policy-report-only": `script-src 'self' 'nonce-${NONCE}' 'strict-dynamic'`,
      }),
    ),
}));

// The server actions are Next's to wire; the area only passes them to the island.
vi.mock("../../src/app/[locale]/(checkout)/checkout/pay-actions", () => ({
  payDeclinedAction: vi.fn(),
  payExpressStepAction: vi.fn(),
  payStepAction: vi.fn(),
}));

const ROOT = new URL("../../", import.meta.url);

/* ------------------------------------------------------------------------------------------- */
/* Fixtures                                                                                     */
/* ------------------------------------------------------------------------------------------- */

const ALL_ON = { applePay: true, googlePay: true, link: true } as const;

function view(
  currency: string,
  amounts: readonly number[],
  methods: ExpressPreparation["methods"] = ALL_ON,
): ExpressPreparation {
  const amountMinor = amounts.reduce((sum, amount) => sum + amount, 0);
  return {
    preparation: {
      elementOptions: {
        mode: "payment",
        amountMinor,
        currency: currency.toLowerCase(),
        methodTypes: ["card", "link"],
        captureMethod: "automatic",
      },
      publishableKey: "pk_test_fixture",
      stripeLocale: "en-GB",
    },
    methods,
    lineItems: amounts.map((amount, index) => ({
      name: `Bouquet ${String(index + 1)}, Thursday 8 October`,
      amountMinor: amount,
    })),
    expected: { amountMinor, currency },
    businessName: "Flowers Overseas",
  };
}

interface Recorded {
  readonly method: string;
  readonly args: unknown;
}

/** A Stripe.js double: records every call; the test fires the element's events. */
function stripeDouble(
  confirm: { error?: { type?: string; code?: string } } = {},
  submitError = false,
) {
  const calls: Recorded[] = [];
  const handlers = new Map<string, (event: never) => void>();
  const elements = {
    create: (type: "expressCheckout", options: Record<string, unknown>) => {
      calls.push({ method: "create", args: { type, options } });
      return {
        mount: (target: unknown) => {
          calls.push({ method: "mount", args: target });
        },
        on: (event: string, handler: (event: never) => void) => {
          handlers.set(event, handler);
        },
      };
    },
    submit: () => {
      calls.push({ method: "submit", args: null });
      return Promise.resolve(submitError ? { error: { message: "x" } } : {});
    },
  };
  const stripe: ExpressStripeLike = {
    elements: (options) => {
      calls.push({ method: "elements", args: options });
      return elements;
    },
    confirmPayment: (options) => {
      calls.push({ method: "confirmPayment", args: options });
      return Promise.resolve(confirm);
    },
  };
  const fire = (event: string, payload: unknown): void => {
    const handler = handlers.get(event);
    if (handler === undefined) throw new Error(`no ${event} handler`);
    handler(payload as never);
  };
  return { stripe, calls, fire };
}

/** A wallet's billing details with marker values in every field Stripe may give (AC-59). */
const BILLING = {
  name: "  ‏محمد الأحمد  ",
  email: "payer@example.com",
  phone: "+44 7700 900123",
  address: {
    line1: "MARKER-LINE1",
    line2: "MARKER-LINE2",
    city: "MARKER-CITY",
    postal_code: "MARKER-POSTCODE",
    state: "MARKER-STATE",
    country: "gb",
  },
};

function confirmEvent(): ExpressConfirmEvent & { failed: unknown[] } {
  const failed: unknown[] = [];
  return {
    expressPaymentType: "apple_pay",
    billingDetails: BILLING,
    paymentFailed: (options) => {
      failed.push(options);
    },
    failed,
  };
}

function harness(
  answer: ExpressAnswer,
  options: {
    readonly confirm?: { error?: { type?: string; code?: string } };
    readonly submitError?: boolean;
    readonly prep?: ExpressPreparation;
  } = {},
) {
  const double = stripeDouble(options.confirm, options.submitError);
  const states: ExpressState[] = [];
  const navigated: string[] = [];
  const tracked: unknown[] = [];
  const payExpress = vi.fn(() => Promise.resolve(answer));
  const declined = vi.fn(() =>
    Promise.resolve({
      kind: "error" as const,
      messageKey: "payments.error.cardDeclined",
    }),
  );
  const controller = createExpressController({
    view: options.prep ?? view("GBP", [4590]),
    locale: "en-gb",
    origin: "https://flowersoverseas.com",
    messageKeys: {
      generic: "payments.error.generic",
      unavailable: "payments.error.unavailable",
      emailInvalid: "checkout.error.emailInvalid",
    },
    load: () => Promise.resolve(double.stripe),
    payExpress,
    declined,
    onState: (state) => states.push(state),
    navigate: (location) => navigated.push(location),
    track: (name, params) => tracked.push({ name, params }),
  });
  return {
    ...double,
    controller,
    states,
    navigated,
    tracked,
    payExpress,
    declined,
  };
}

/** Lets the confirm handler's awaited chain finish. */
async function settle(): Promise<void> {
  for (let index = 0; index < 10; index += 1) await Promise.resolve();
}

/* ------------------------------------------------------------------------------------------- */
/* The options (AC-55, T-55)                                                                    */
/* ------------------------------------------------------------------------------------------- */

/** Spec 005's fixture totals per basket size, in each currency (minor units). */
const BASKETS = {
  GBP: [[4590], [4590, 3990], [4590, 3990, 5490, 2999, 6001]],
  EUR: [[5290], [5290, 4490], [5290, 4490, 6190, 3399, 7101]],
  PLN: [[22900], [22900, 18900], [22900, 18900, 26900, 14999, 30001]],
} as const;

describe("the element's options, exactly (AC-55)", () => {
  for (const [currency, baskets] of Object.entries(BASKETS)) {
    for (const amounts of baskets) {
      it(`${currency}, ${String(amounts.length)} line(s): amount = total, the sheet's lines sum to it, no shipping key`, async () => {
        const prep = view(currency, amounts);
        const { controller, calls, fire } = harness(
          { outcome: "done", location: "/x" },
          { prep },
        );
        await controller.mount("#slot");
        const total = amounts.reduce((sum, amount) => sum + amount, 0);
        expect(calls[0]).toEqual({
          method: "elements",
          args: {
            mode: "payment",
            amount: total,
            currency: currency.toLowerCase(),
            paymentMethodTypes: ["card", "link"],
            captureMethod: "automatic",
            appearance: { variables: { borderRadius: "27px" } },
          },
        });
        expect(calls[1]).toEqual({
          method: "create",
          args: {
            type: "expressCheckout",
            options: {
              paymentMethods: {
                applePay: "auto",
                googlePay: "auto",
                link: "auto",
                paypal: "never",
                amazonPay: "never",
                klarna: "never",
              },
              buttonType: { applePay: "buy", googlePay: "buy" },
              buttonHeight: 54,
            },
          },
        });
        const resolved: Record<string, unknown>[] = [];
        fire("click", {
          expressPaymentType: "google_pay",
          resolve: (options: Record<string, unknown>) => resolved.push(options),
        });
        expect(resolved).toEqual([
          {
            emailRequired: true,
            phoneNumberRequired: true,
            billingAddressRequired: true,
            lineItems: amounts.map((amount, index) => ({
              name: `Bouquet ${String(index + 1)}, Thursday 8 October`,
              amount,
            })),
            business: { name: "Flowers Overseas" },
          },
        ]);
        const sheet = resolved[0] as { lineItems: { amount: number }[] };
        expect(
          sheet.lineItems.reduce((sum, item) => sum + item.amount, 0),
        ).toBe(total);
      });
    }
  }

  it("a method whose flag is off is 'never' in paymentMethods", async () => {
    const { controller, calls } = harness(
      { outcome: "done", location: "/x" },
      {
        prep: view("EUR", [5290], {
          applePay: false,
          googlePay: true,
          link: false,
        }),
      },
    );
    await controller.mount("#slot");
    expect(
      (calls[1]?.args as { options: { paymentMethods: unknown } }).options
        .paymentMethods,
    ).toEqual({
      applePay: "never",
      googlePay: "auto",
      link: "never",
      paypal: "never",
      amazonPay: "never",
      klarna: "never",
    });
  });

  it("the click sends select_payment_method with the wallet and the express channel (X.11)", async () => {
    const { controller, fire, tracked } = harness({
      outcome: "done",
      location: "/x",
    });
    await controller.mount("#slot");
    fire("click", {
      expressPaymentType: "apple_pay",
      resolve: () => undefined,
    });
    expect(tracked).toEqual([
      {
        name: "select_payment_method",
        params: {
          payment_type: "apple_pay",
          checkout_channel: "checkout_express",
        },
      },
    ]);
  });
});

describe("exactLineItems: the sheet's total is the charged one or there is no sheet (X.7)", () => {
  const items = [
    { name: "a", amountMinor: 4590 },
    { name: "b", amountMinor: 3990 },
  ];
  it("keeps lines that sum exactly", () => {
    expect(exactLineItems(items, 8580)).toBe(items);
  });
  it("refuses one minor unit off, either way", () => {
    expect(exactLineItems(items, 8581)).toBeNull();
    expect(exactLineItems(items, 8579)).toBeNull();
  });
  it("refuses a zero total, no lines, and a line without an integer amount", () => {
    expect(exactLineItems([{ name: "a", amountMinor: 0 }], 0)).toBeNull();
    expect(exactLineItems([], 100)).toBeNull();
    expect(
      exactLineItems([{ name: "a", amountMinor: Number.NaN }], 100),
    ).toBeNull();
    expect(exactLineItems([{ name: "a", amountMinor: 45.9 }], 45.9)).toBeNull();
  });
});

/* ------------------------------------------------------------------------------------------- */
/* Ready, confirm, refusals, decline (AC-54, AC-57, AC-59; X.4)                                 */
/* ------------------------------------------------------------------------------------------- */

describe("the panel's life (X.2, X.4)", () => {
  it("ready with a wallet shows the panel; no wallet, or no Stripe.js, removes it", async () => {
    const one = harness({ outcome: "done", location: "/x" });
    await one.controller.mount("#slot");
    one.fire("ready", {
      availablePaymentMethods: { applePay: false, link: true },
    });
    expect(one.states).toEqual([{ kind: "ready" }]);

    const none = harness({ outcome: "done", location: "/x" });
    await none.controller.mount("#slot");
    none.fire("ready", { availablePaymentMethods: undefined });
    expect(none.states).toEqual([{ kind: "none" }]);

    const states: ExpressState[] = [];
    await createExpressController({
      view: view("GBP", [4590]),
      locale: "en-gb",
      origin: "https://x.test",
      messageKeys: { generic: "g", unavailable: "u", emailInvalid: "e" },
      load: () => Promise.resolve(null),
      payExpress: vi.fn(),
      declined: vi.fn(),
      onState: (state) => states.push(state),
      navigate: vi.fn(),
    }).mount("#slot");
    expect(states).toEqual([{ kind: "none" }]);
  });

  it("confirm: submit, then payExpress with exactly X.3's payer, then confirmPayment if_required, then done", async () => {
    const h = harness({ outcome: "pay", clientSecret: "pi_1_secret_fake" });
    await h.controller.mount("#slot");
    const event = confirmEvent();
    h.fire("confirm", event);
    await settle();
    expect(h.payExpress).toHaveBeenCalledWith({
      expectedTotalMinor: 4590,
      expectedCurrency: "GBP",
      payer: {
        name: "‏محمد الأحمد",
        email: "payer@example.com",
        phone: "+44 7700 900123",
        countryIso: "GB",
      },
    });
    expect(h.calls.map((call) => call.method)).toEqual([
      "elements",
      "create",
      "mount",
      "submit",
      "confirmPayment",
    ]);
    expect(h.calls[4]?.args).toMatchObject({
      clientSecret: "pi_1_secret_fake",
      confirmParams: {
        return_url: "https://flowersoverseas.com/en-gb/checkout/return",
      },
      redirect: "if_required",
    });
    expect(h.navigated).toEqual(["/en-gb/checkout/done"]);
    expect(event.failed).toEqual([]);
    // AC-59: nothing of the billing address but the country reaches our server.
    expect(JSON.stringify(h.payExpress.mock.calls)).not.toMatch(/MARKER/u);
  });

  it("a price that moved while the sheet was open fails the sheet, shows both totals, and confirms nothing", async () => {
    const h = harness({
      outcome: "refused",
      reason: "price_changed",
      old: { amountMinor: 4590, currency: "GBP" },
      new: { amountMinor: 4790, currency: "GBP" },
    });
    await h.controller.mount("#slot");
    const event = confirmEvent();
    h.fire("confirm", event);
    await settle();
    expect(event.failed).toEqual([{ reason: "fail" }]);
    expect(h.states).toEqual([
      {
        kind: "notice",
        notice: {
          kind: "price",
          old: { amountMinor: 4590, currency: "GBP" },
          new: { amountMinor: 4790, currency: "GBP" },
        },
      },
    ]);
    expect(h.calls.map((call) => call.method)).not.toContain("confirmPayment");
    expect(h.navigated).toEqual([]);
  });

  for (const [answer, notice] of [
    [
      { outcome: "refused", reason: "buyer_invalid" },
      { kind: "message", messageKey: "checkout.error.emailInvalid" },
    ],
    [
      { outcome: "refused", reason: "unavailable" },
      { kind: "message", messageKey: "payments.error.unavailable" },
    ],
    [
      {
        outcome: "refused",
        reason: "refused",
        messageKey: "checkout.error.unable",
      },
      { kind: "message", messageKey: "checkout.error.unable" },
    ],
    [
      { outcome: "refused", reason: "invalid" },
      { kind: "message", messageKey: "payments.error.generic" },
    ],
  ] as const) {
    it(`a ${answer.reason} refusal fails the sheet and shows ${notice.messageKey}`, async () => {
      const h = harness(answer);
      await h.controller.mount("#slot");
      const event = confirmEvent();
      h.fire("confirm", event);
      await settle();
      expect(event.failed).toEqual([{ reason: "fail" }]);
      expect(h.states).toEqual([{ kind: "notice", notice }]);
      expect(h.calls.map((call) => call.method)).not.toContain(
        "confirmPayment",
      );
    });
  }

  it("a changed basket goes to the screen that says what changed", async () => {
    const h = harness({
      outcome: "refused",
      reason: "changed",
      location: "/en-gb/checkout?step=recipient&line=1",
    });
    await h.controller.mount("#slot");
    h.fire("confirm", confirmEvent());
    await settle();
    expect(h.navigated).toEqual(["/en-gb/checkout?step=recipient&line=1"]);
  });

  it("a decline after placement reconciles once and goes to the checkout's resumed step 4 (AC-57)", async () => {
    const h = harness(
      { outcome: "pay", clientSecret: "pi_2_secret_fake" },
      { confirm: { error: { type: "card_error", code: "card_declined" } } },
    );
    await h.controller.mount("#slot");
    h.fire("confirm", confirmEvent());
    await settle();
    expect(h.declined).toHaveBeenCalledTimes(1);
    expect(h.navigated).toEqual(["/en-gb/checkout"]);
  });

  it("another tab already paid: no confirmPayment, the confirmation", async () => {
    const h = harness({ outcome: "done", location: "/en-gb/checkout/done" });
    await h.controller.mount("#slot");
    h.fire("confirm", confirmEvent());
    await settle();
    expect(h.calls.map((call) => call.method)).not.toContain("confirmPayment");
    expect(h.navigated).toEqual(["/en-gb/checkout/done"]);
  });

  it("an invalid sheet calls no server; a cancelled sheet does nothing", async () => {
    const h = harness(
      { outcome: "pay", clientSecret: "s" },
      { submitError: true },
    );
    await h.controller.mount("#slot");
    h.fire("cancel", undefined);
    expect(h.states).toEqual([]);
    h.fire("confirm", confirmEvent());
    await settle();
    expect(h.payExpress).not.toHaveBeenCalled();
  });

  it("the server unreachable sends the buyer to the checkout, which says where they stand", async () => {
    const h = harness({ outcome: "pay", clientSecret: "s" });
    h.payExpress.mockImplementationOnce(() =>
      Promise.reject(new Error("offline")),
    );
    await h.controller.mount("#slot");
    h.fire("confirm", confirmEvent());
    await settle();
    expect(h.navigated).toEqual(["/en-gb/checkout"]);
  });
});

/* ------------------------------------------------------------------------------------------- */
/* Step 4's Payment Element (AC-58, T-58)                                                       */
/* ------------------------------------------------------------------------------------------- */

describe("step 4's Payment Element: Link's defaults and the wallets by flag (AC-58)", () => {
  const PREPARATION: PanelPreparation = {
    elementOptions: {
      mode: "payment",
      amountMinor: 4590,
      currency: "gbp",
      methodTypes: ["card", "link"],
      captureMethod: "automatic",
    },
    publishableKey: "pk_test_fixture",
    stripeLocale: "en-GB",
  };

  async function created(
    paymentElement: Parameters<
      typeof createPaymentController
    >[0]["paymentElement"],
  ) {
    const calls: Recorded[] = [];
    const stripe: StripeLike = {
      elements: (options) => {
        calls.push({ method: "elements", args: options });
        return {
          create: (type, options) => {
            calls.push({ method: "create", args: { type, options } });
            return { mount: () => undefined };
          },
          submit: () => Promise.resolve({}),
        };
      },
      confirmPayment: () => Promise.resolve({}),
    };
    await createPaymentController({
      preparation: PREPARATION,
      locale: "en-gb",
      origin: "https://x.test",
      unavailableKey: "payments.error.unavailable",
      load: () => Promise.resolve(stripe),
      ...(paymentElement === undefined ? {} : { paymentElement }),
      pay: vi.fn(),
      declined: vi.fn(),
    }).mount("#x");
    return calls;
  }

  it("the draft's email and name, link in the method types, both wallets auto", async () => {
    const calls = await created({
      billing: { email: "anna@example.com", name: "Anna Example" },
      wallets: { applePay: true, googlePay: true },
    });
    expect(
      (calls[0]?.args as { paymentMethodTypes: unknown }).paymentMethodTypes,
    ).toEqual(["card", "link"]);
    expect(calls[1]).toEqual({
      method: "create",
      args: {
        type: "payment",
        options: {
          defaultValues: {
            billingDetails: { email: "anna@example.com", name: "Anna Example" },
          },
          wallets: { applePay: "auto", googlePay: "auto" },
        },
      },
    });
  });

  it("Apple Pay off is 'never', Google Pay off is 'never'; no buyer, no defaults", async () => {
    const calls = await created({
      billing: null,
      wallets: { applePay: false, googlePay: true },
    });
    expect(calls[1]?.args).toEqual({
      type: "payment",
      options: { wallets: { applePay: "never", googlePay: "auto" } },
    });
    const off = await created({
      billing: null,
      wallets: { applePay: true, googlePay: false },
    });
    expect(off[1]?.args).toEqual({
      type: "payment",
      options: { wallets: { applePay: "auto", googlePay: "never" } },
    });
  });
});

/* ------------------------------------------------------------------------------------------- */
/* The island's server HTML (AC-54, AC-62, spec 010 AC-106)                                     */
/* ------------------------------------------------------------------------------------------- */

const panelProps = {
  locale: "en-gb",
  view: view("GBP", [4590]),
  heading: "Express checkout",
  dividerLabel: "Or enter your details",
  privacy: <p data-privacy="">privacy</p>,
  messages: {},
  messageKeys: { generic: "g", unavailable: "u", emailInvalid: "e" },
  price: {
    message: "<b>{old} to {new}.</b> Check.",
    confirm: "Continue at {new}",
  },
  priceConfirm: { action: vi.fn(), fields: null },
  payExpress: vi.fn(),
  declined: vi.fn(),
  load: vi.fn(),
} as const;

describe("the panel's server HTML (AC-54, AC-62, spec 010 AC-106)", () => {
  const html = renderToStaticMarkup(
    <ExpressCheckoutPanel {...panelProps}>
      <section data-block="">block</section>
    </ExpressCheckoutPanel>,
  );

  it("heading, block, the element's slot directly after it, privacy, then the divider", () => {
    const order = [
      'id="co-express-title"',
      'data-block=""',
      'data-fo-express-slot=""',
      'data-privacy=""',
      'data-fo-express-or=""',
    ].map((marker) => html.indexOf(marker));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // Nothing between the block and the buttons.
    expect(html).toContain(
      '<section data-block="">block</section><div class="grid min-h-[118px] md:min-h-[54px]" data-fo-express-slot="">',
    );
  });

  it("reserves the buttons' space while loading, and hides everything with JavaScript off", () => {
    expect(html).toContain('data-fo-express="loading"');
    expect(html).toMatch(
      /class="contents noscript:hidden" data-fo-express-area=""/u,
    );
    // Three flags on, two buttons at most: Apple Pay and Google Pay never render together.
    expect(html.match(/h-\[54px\] rounded-full/gu)).toHaveLength(2);
    expect(html).toContain("data-fo-express-skeleton");
  });

  it("an empty live region for a refusal, and no secret", () => {
    expect(html).toContain(
      '<div aria-live="polite" class="empty:hidden" data-fo-express-notice-region=""></div>',
    );
    expect(html).not.toMatch(/secret/iu);
  });
});

/* ------------------------------------------------------------------------------------------- */
/* ExpressArea: step 3's server half (AC-54, AC-60)                                             */
/* ------------------------------------------------------------------------------------------- */

registerPaymentStep({
  mode: "test",
  authorise: () => Promise.resolve(),
  prepare: (input) =>
    Promise.resolve({
      kind: "ready",
      preparation: {
        elementOptions: {
          mode: "payment",
          amountMinor: input.amountMinor,
          currency: input.currency.toLowerCase(),
          methodTypes: ["card"],
          captureMethod: "automatic",
        },
        publishableKey: "pk_test_fixture",
        stripeLocale: "en-GB",
      },
    }),
});
registerPaymentStep({
  mode: "live",
  authorise: () => Promise.resolve(),
  prepare: (input) =>
    Promise.resolve({
      kind: "ready",
      preparation: {
        elementOptions: {
          mode: "payment",
          amountMinor: input.amountMinor,
          currency: input.currency.toLowerCase(),
          methodTypes: ["card"],
          captureMethod: "automatic",
        },
        publishableKey: "pk_live_fixture",
        stripeLocale: "de",
      },
    }),
});

const { ExpressArea } =
  await import("../../src/app/[locale]/(checkout)/_views/PayStep.tsx");

function screen(overrides: Partial<StepScreen> = {}): StepScreen {
  const line = (position: number, amountMinor: number) => ({
    position,
    sku: `sku-${String(position)}`,
    productName: position === 1 ? "Amber Hour" : "Blue Hour",
    tier: null,
    countryIso: "PL",
    deliveryDate: "2026-10-08",
    addonKeys: [],
    amount: { amountMinor, currency: "GBP" },
    availability: { status: "ok" },
    totals: null,
    recipient: { address: { city: "Warszawa" } },
    card: { cardMessage: "Sto lat", signAs: "Anna" },
    stepsCompleted: [],
  });
  return {
    kind: "step",
    step: "details",
    line: 1,
    mode: "test",
    locale: "en-gb",
    lines: [line(1, 4590), line(2, 3990)],
    total: { amountMinor: 8580, currency: "GBP" },
    notice: null,
    buyer: null,
    express: ALL_ON,
    ...overrides,
  } as unknown as StepScreen;
}

async function area(overrides: Partial<StepScreen> = {}): Promise<string> {
  const element = await ExpressArea({
    screen: screen(overrides),
    confirmPrice: { action: vi.fn(), fields: null },
  });
  return element === null ? "" : renderToStaticMarkup(element);
}

/** The island's props as `ExpressArea` builds them (the fragment's second child). */
async function areaPanel(
  overrides: Partial<StepScreen>,
  codeControl?: ReactNode,
): Promise<ExpressCheckoutPanelProps | null> {
  const element = await ExpressArea({
    screen: screen(overrides),
    ...(codeControl === undefined ? {} : { codeControl }),
    confirmPrice: { action: vi.fn(), fields: null },
  });
  if (element === null) return null;
  const children = (element.props as { children: ReactElement[] }).children;
  const panel = children.find((child) => child.type === ExpressCheckoutPanel);
  return (panel?.props as ExpressCheckoutPanelProps | undefined) ?? null;
}

/** POLONIA10 on the two-line basket: 859 off 8 580, shared 459 and 400 (spec 047 allocateDiscount). */
const POLONIA10 = {
  code: "POLONIA10",
  amount: { amountMinor: 859, currency: "GBP" },
  subtotal: { amountMinor: 8580, currency: "GBP" },
  total: { amountMinor: 7721, currency: "GBP" },
  allocation: [
    { position: 1, shareMinor: 459 },
    { position: 2, shareMinor: 400 },
  ],
} as unknown as StepScreen["discount"];

describe("a code on step 3, above the express panel (spec 047 §13 Q15 Option B, TASK-448)", () => {
  it("amountAfterShares takes each delivery's own shares off it, and only those", () => {
    const shares = [
      { position: 1, shareMinor: 300 },
      { position: 2, shareMinor: 400 },
      { position: 1, shareMinor: 159 },
    ];
    expect(amountAfterShares(1, 4590, shares)).toBe(4131);
    expect(amountAfterShares(2, 3990, shares)).toBe(3590);
    expect(amountAfterShares(3, 1000, shares)).toBe(1000);
  });

  it("the element's amount, the sheet's lines and payExpress's expected total are the reduced total, one integer", async () => {
    const view = (
      await areaPanel({
        discount: POLONIA10,
        total: { amountMinor: 7721, currency: "GBP" } as never,
      })
    )?.view;
    expect(view?.preparation.elementOptions.amountMinor).toBe(7721);
    expect(view?.expected).toEqual({ amountMinor: 7721, currency: "GBP" });
    expect(view?.lineItems.map((item) => item.amountMinor)).toEqual([
      4131, 3590,
    ]);
  });

  it("removing the code gives back the full total everywhere", async () => {
    const view = (await areaPanel({ discount: null }))?.view;
    expect(view?.preparation.elementOptions.amountMinor).toBe(8580);
    expect(view?.expected.amountMinor).toBe(8580);
    expect(view?.lineItems.map((item) => item.amountMinor)).toEqual([
      4590, 3990,
    ]);
  });

  it("a reduction the shares do not explain (store credit on top) keeps the panel away", async () => {
    expect(
      await areaPanel({
        discount: POLONIA10,
        total: { amountMinor: 7221, currency: "GBP" } as never,
      }),
    ).toBeNull();
  });

  it("a new total remounts the island, so Stripe's Elements are created with it", async () => {
    const element = await ExpressArea({
      screen: screen({
        discount: POLONIA10,
        total: { amountMinor: 7721, currency: "GBP" } as never,
      }),
      confirmPrice: { action: vi.fn(), fields: null },
    });
    const children = (element?.props as { children: ReactElement[] }).children;
    expect(
      children.find((child) => child.type === ExpressCheckoutPanel)?.key,
    ).toBe("7721:GBP");
  });

  it("the block lists the discount line and the reduced total; the control sits above the panel", async () => {
    const element = await ExpressArea({
      screen: screen({
        discount: POLONIA10,
        total: { amountMinor: 7721, currency: "GBP" } as never,
      }),
      codeControl: <form data-code-control="">control</form>,
      confirmPrice: { action: vi.fn(), fields: null },
    });
    const html = element === null ? "" : renderToStaticMarkup(element);
    expect(html).toMatch(
      /data-fo-pre-contract-reduction=""><span>Discount \(<bdi[^>]*>POLONIA10<\/bdi>\)<\/span><span class="num">-£8\.59<\/span>/u,
    );
    expect(html).toContain("£77.21");
    expect(html).not.toContain("£85.80");
    expect(html).toContain(
      '<div data-fo-express-code=""><form data-code-control="">control</form></div>',
    );
    expect(html.indexOf("data-fo-express-code")).toBeLessThan(
      html.indexOf('id="co-express-title"'),
    );
  });
});

describe("ExpressArea (AC-54 server half, AC-60)", () => {
  it("test: the compact block with the draft label, each delivery on one line, the total, the exact cancellation item", async () => {
    const html = await area();
    expect(html).toContain('data-fo-pre-contract="compact"');
    expect(html).toContain("Draft, not in force");
    expect(html).toContain(
      "<bdi>Amber Hour, with a printed card · Thursday 8 October, Warszawa</bdi>",
    );
    expect(html).toContain("£85.80");
    expect(html).toContain("Includes VAT and delivery");
    expect(html).toContain(
      "You can cancel for free until we start preparing your order. Flowers are fresh, so the 14-day cancellation right does not apply after that.",
    );
    const privacy = infoPageExists("privacy", "en-gb")
      ? `<a class="text-link underline underline-offset-[4px]" href="${infoPagePath("privacy", "en-gb")}">Privacy</a>`
      : "";
    expect(html).toContain(
      `data-fo-express-privacy="">We use the name, email and phone from your wallet for this order only. ${privacy}</p>`,
    );
    expect(html.indexOf('data-fo-pre-contract="compact"')).toBeLessThan(
      html.indexOf("data-fo-express-slot"),
    );
    expect(html.indexOf("data-fo-express-slot")).toBeLessThan(
      html.indexOf("data-fo-express-privacy"),
    );
  });

  it("live: no draft label; the privacy line still renders", async () => {
    const html = await area({ mode: "live", locale: "de" });
    expect(html).toContain('data-fo-pre-contract="compact"');
    expect(html).not.toContain("data-fo-pre-contract-draft");
    expect(html).toContain("data-fo-express-privacy");
  });

  it("absent without the server's methods, in demo, on another step, and when the lines do not sum to the total", async () => {
    expect(await area({ express: null })).toBe("");
    expect(await area({ mode: "demo", express: ALL_ON })).toBe("");
    expect(await area({ step: "review" })).toBe("");
    expect(
      await area({ total: { amountMinor: 8579, currency: "GBP" } as never }),
    ).toBe("");
    expect(await area({ total: null })).toBe("");
  });
});

describe("the space reserved is the buttons' space (X.9, AC-62, G5)", () => {
  it("expressSlots: Link plus one for Apple Pay or Google Pay, never both", () => {
    expect(expressSlots(ALL_ON)).toBe(2);
    expect(expressSlots({ applePay: true, googlePay: false, link: true })).toBe(
      2,
    );
    expect(expressSlots({ applePay: true, googlePay: true, link: false })).toBe(
      1,
    );
    expect(
      expressSlots({ applePay: false, googlePay: false, link: true }),
    ).toBe(1);
  });

  /**
   * Runs the constant pre-paint probe against a browser's globals, its flags on its own
   * `WALLET_FLAGS_ATTRIBUTE` (`null`: the attribute is missing); answers what it wrote, or null.
   */
  function probeWith(
    browser: Record<string, unknown>,
    flags: string | null,
  ): string | null {
    const written = new Map<string, string>();
    const script = {
      getAttribute: (name: string) =>
        name === WALLET_FLAGS_ATTRIBUTE ? flags : null,
      setAttribute: (name: string, value: string) => written.set(name, value),
    };
    new Function("window", "document", WALLET_PROBE_SCRIPT)(browser, {
      currentScript: script,
    });
    return written.get(WALLET_SLOTS_ATTRIBUTE) ?? null;
  }
  function slotsIn(
    browser: Record<string, unknown>,
    methods: ExpressPreparation["methods"] = ALL_ON,
  ): string | null {
    return probeWith(browser, walletFlagsValue(methods));
  }
  const paymentRequest = function PaymentRequest() {};
  const applePay = (ready: boolean | "throws") => ({
    ApplePaySession: Object.assign(function ApplePaySession() {}, {
      canMakePayments: () => {
        if (ready === "throws") throw new Error("insecure");
        return ready;
      },
    }),
  });

  it("Firefox on a desktop (no Apple Pay, no Payment Request): none, before the first paint", () => {
    expect(slotsIn({})).toBe("0");
  });

  it("Chrome: Link and Google Pay; with Google Pay off, Link alone", () => {
    expect(slotsIn({ PaymentRequest: paymentRequest })).toBe("2");
    expect(
      slotsIn(
        { PaymentRequest: paymentRequest },
        { applePay: true, googlePay: false, link: true },
      ),
    ).toBe("1");
    expect(
      slotsIn(
        { PaymentRequest: paymentRequest },
        { applePay: false, googlePay: true, link: false },
      ),
    ).toBe("1");
  });

  it("Safari: Apple Pay only where it can pay, and never Google Pay", () => {
    expect(slotsIn({ PaymentRequest: paymentRequest, ...applePay(true) })).toBe(
      "2",
    );
    expect(
      slotsIn({ PaymentRequest: paymentRequest, ...applePay(false) }),
    ).toBe("1");
    expect(
      slotsIn({ PaymentRequest: paymentRequest, ...applePay("throws") }),
    ).toBe("1");
    expect(
      slotsIn(
        { PaymentRequest: paymentRequest, ...applePay(true) },
        { applePay: false, googlePay: true, link: false },
      ),
    ).toBe("0");
  });

  it("the flags ride on the attribute, one word per wallet on, nothing else", () => {
    expect(walletFlagsValue(ALL_ON)).toBe("apple-pay google-pay link");
    expect(
      walletFlagsValue({ applePay: false, googlePay: true, link: true }),
    ).toBe("google-pay link");
    expect(
      walletFlagsValue({ applePay: false, googlePay: false, link: false }),
    ).toBe("");
  });

  it("missing data- flags: the probe writes nothing, so the space stays reserved", () => {
    const chrome = { PaymentRequest: paymentRequest };
    expect(probeWith(chrome, null)).toBeNull();
    // Present but empty is every wallet off: no button can show.
    expect(probeWith(chrome, "")).toBe("0");
    // An unknown word is no wallet.
    expect(probeWith(chrome, "linked apple")).toBe("0");
    // No script element to read (`document.currentScript` null): nothing written, no throw.
    expect(() =>
      new Function("window", "document", WALLET_PROBE_SCRIPT)(chrome, {
        currentScript: null,
      }),
    ).not.toThrow();
  });

  it("walletSlotsHint reads 0, 1 or 2 from the script, and nothing else", () => {
    const script = (value: string | null) =>
      ({ getAttribute: () => value }) as unknown as Element;
    expect(walletSlotsHint(script("0"))).toBe(0);
    expect(walletSlotsHint(script("2"))).toBe(2);
    expect(walletSlotsHint(script(null))).toBeNull();
    expect(walletSlotsHint(script("3"))).toBeNull();
    expect(walletSlotsHint(script("0 "))).toBeNull();
    expect(walletSlotsHint(null)).toBeNull();
  });

  it("requestCspNonce: the request policy's nonce, enforced first, else none", () => {
    const nonce = "bm9uY2Utb2YtdGhpcy1yZXF1ZXN0";
    expect(
      requestCspNonce(
        new Headers({
          "content-security-policy": `script-src 'self' 'nonce-${nonce}'`,
        }),
      ),
    ).toBe(nonce);
    expect(
      requestCspNonce(
        new Headers({
          "content-security-policy-report-only": `script-src 'nonce-${nonce}'`,
        }),
      ),
    ).toBe(nonce);
    expect(
      requestCspNonce(
        new Headers({ "content-security-policy": "script-src 'self'" }),
      ),
    ).toBeNull();
    expect(
      requestCspNonce(
        new Headers({ "content-security-policy": "script-src 'nonce-a\"b'" }),
      ),
    ).toBeNull();
  });

  it("ExpressArea: the nonced pre-paint script directly before the panel's area", async () => {
    const html = await area();
    const script = `<script data-fo-wallet-flags="apple-pay google-pay link" data-fo-wallet-probe="" nonce="${NONCE}">`;
    expect(html.startsWith(script)).toBe(true);
    expect(html).toContain(
      `${script}${WALLET_PROBE_SCRIPT}</script><div class="contents noscript:hidden" data-fo-express-area="">`,
    );
  });
});

/* ------------------------------------------------------------------------------------------- */
/* The keys of X.12 (AC-62)                                                                     */
/* ------------------------------------------------------------------------------------------- */

describe("the four checkout.express keys (AC-62)", () => {
  const KEYS = ["heading", "or", "walletPrivacy", "lineLabel"] as const;
  for (const locale of ["en", "en-gb", "de", "pl"] as const) {
    it(`${locale}: present, no em or en dash, no relay words`, () => {
      const messages = loadMessages(locale, MESSAGE_NAMESPACES) as {
        checkout: { express: Record<string, string> };
      };
      for (const key of KEYS) {
        const value = messages.checkout.express[key];
        expect(typeof value).toBe("string");
        expect(value).not.toMatch(/[–—]/u);
        expect(relayMatches(value ?? "", locale)).toEqual([]);
      }
    });
  }

  it("the en copy is X.12's, word for word", () => {
    const en = JSON.parse(
      readFileSync(new URL("messages/en.json", ROOT), "utf8"),
    ) as { checkout: { express: Record<string, string> } };
    expect(en.checkout.express).toEqual({
      heading: "Express checkout",
      lineLabel: "{product}, {date}",
      or: "Or enter your details",
      walletPrivacy:
        "We use the name, email and phone from your wallet for this order only. {privacyLink}",
    });
  });

  it("no review fields in any manifest record of the new keys", () => {
    for (const locale of ["en", "de", "pl"]) {
      const meta = JSON.parse(
        readFileSync(new URL(`messages/${locale}.meta.json`, ROOT), "utf8"),
      ) as Record<string, Record<string, unknown>>;
      for (const key of KEYS) {
        const record = meta[`checkout.express.${key}`];
        expect(Object.keys(record ?? {}).sort()).toEqual([
          "source",
          "sourceHash",
        ]);
      }
    }
  });
});
