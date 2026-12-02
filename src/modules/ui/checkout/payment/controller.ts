/**
 * The `PaymentPanel` island's logic, without React or a DOM (spec 013 §5.2 "How a paid order
 * flows" 1 to 4; AC-1, AC-5; TASK-262), so it is tested against a double of the Stripe.js loader
 * (AC-53) and the island stays a thin shell.
 *
 *  1. `mount(target)`: loads Stripe.js, creates Elements in **deferred-intent** mode from the
 *     server's preparation (amount and currency of the draft's total, the method types,
 *     `captureMethod: 'automatic'`) and mounts the Payment Element. No intent exists yet.
 *  2. `pay(form)`: `elements.submit()` (the Element's own validation), then the server's `pay`
 *     action, which places the purchase and returns the one intent's client secret, then
 *     `stripe.confirmPayment` with `return_url` = `/{locale}/checkout/return` on this origin.
 *     A decline comes back here: the server's `declined` action reconciles the purchase and
 *     answers our message key, which the panel announces. A 3DS or bank redirect leaves the page.
 *
 * The client secret lives only in this closure for one call: never stored, logged or put in a URL.
 */

/** The subset of Stripe.js the panel uses (`@stripe/stripe-js` is not a dependency). */
export interface StripeElementLike {
  mount(target: string | HTMLElement): void;
  /** The Payment Element's `change` event: `value.type` is the selected method (spec 023). */
  on?(
    event: "change",
    handler: (change: { readonly value?: { readonly type?: string } }) => void,
  ): void;
}

/** The GA4 client the deferred chunk publishes; absent while analytics is not running. */
interface AnalyticsTrackWindow {
  __foAnalytics?: {
    track(name: string, params?: Record<string, unknown>): void;
  };
}

/** `add_payment_info` at Pay (spec 023 §5.2, §14 A-orchestrator-2026-10-25 items 1 and 4). */
function trackPaymentInfo(paymentType: string): void {
  if (typeof window === "undefined") return;
  (window as AnalyticsTrackWindow).__foAnalytics?.track("add_payment_info", {
    payment_type: /^[a-z][a-z0-9_]{0,39}$/u.test(paymentType)
      ? paymentType
      : "card",
  });
}
export interface StripeElementsLike {
  create(type: "payment", options?: Record<string, unknown>): StripeElementLike;
  submit(): Promise<{ error?: { message?: string } }>;
}
export interface StripeLike {
  elements(options: Record<string, unknown>): StripeElementsLike;
  confirmPayment(options: {
    elements: StripeElementsLike;
    clientSecret: string;
    confirmParams: { return_url: string };
  }): Promise<{ error?: { type?: string; code?: string } }>;
}
export type StripeLoader = (
  publishableKey: string,
  locale: string,
) => Promise<StripeLike | null>;

/** The server's step 3 preparation, as the island receives it (serialisable). */
export interface PanelPreparation {
  readonly elementOptions: {
    readonly mode: "payment";
    readonly amountMinor: number;
    readonly currency: string;
    readonly methodTypes: readonly string[];
    readonly captureMethod: "automatic";
  };
  readonly publishableKey: string;
  readonly stripeLocale: string;
}

export type PayAnswer =
  | { readonly kind: "confirm"; readonly clientSecret: string }
  /** Spec 014 §5.2: an Airwallex intent, for the hosted panel's redirect (`hosted-controller.ts`). */
  | {
      readonly kind: "hosted";
      readonly intentId: string;
      readonly clientSecret: string;
    }
  | { readonly kind: "error"; readonly messageKey: string }
  | { readonly kind: "redirect"; readonly location: string };
export type DeclineAnswer =
  | { readonly kind: "error"; readonly messageKey: string }
  | { readonly kind: "redirect"; readonly location: string };

/** What the panel does next: show a message, go somewhere, or nothing (Stripe redirected). */
export type PanelResult =
  | { readonly kind: "message"; readonly messageKey: string }
  | { readonly kind: "navigate"; readonly location: string }
  | { readonly kind: "invalid" }
  | { readonly kind: "left" };

/** The fallback message keys the pay step hands the panel (`PaymentPanelProps.messageKeys`). */
export interface PanelMessageKeys {
  readonly generic: string;
  readonly unavailable: string;
}

export interface PaymentControllerDeps {
  readonly preparation: PanelPreparation;
  readonly locale: string;
  /** `window.location.origin`. */
  readonly origin: string;
  /** The message key the panel shows when Stripe.js is not ready (the pay step's choice). */
  readonly unavailableKey: string;
  readonly load: StripeLoader;
  /**
   * The Payment Element's own options (spec 013 X.5, AC-58): the buyer's email and name for
   * Link, and the Apple Pay and Google Pay `wallets` entries by flag. Absent: Stripe's defaults.
   */
  readonly paymentElement?: PaymentElementOptions;
  readonly pay: (form: FormData) => Promise<PayAnswer>;
  readonly declined: () => Promise<DeclineAnswer>;
}

/** The Elements options of a deferred intent (Stripe's names, our values). */
export function elementsOptions(
  preparation: PanelPreparation,
): Record<string, unknown> {
  const options = preparation.elementOptions;
  return {
    mode: options.mode,
    amount: options.amountMinor,
    currency: options.currency,
    paymentMethodTypes: [...options.methodTypes],
    captureMethod: options.captureMethod,
  };
}

/** What step 4's Payment Element is created with besides the deferred intent (X.5, X.6). */
export interface PaymentElementOptions {
  /** The draft's buyer, so Link recognises a returning Link buyer; `null` when none is known. */
  readonly billing: { readonly email: string; readonly name: string } | null;
  /** The `payments.method.apple_pay` and `.google_pay` flags. */
  readonly wallets: { readonly applePay: boolean; readonly googlePay: boolean };
}

/** `'auto'` when the method's flag is on, `'never'` when off (Stripe's names). */
export function methodSetting(on: boolean): "auto" | "never" {
  return on ? "auto" : "never";
}

/** The Payment Element's creation options (X.5: `defaultValues.billingDetails`; X.6: `wallets`). */
export function paymentElementOptions(
  options: PaymentElementOptions,
): Record<string, unknown> {
  return {
    ...(options.billing === null
      ? {}
      : {
          defaultValues: {
            billingDetails: {
              email: options.billing.email,
              name: options.billing.name,
            },
          },
        }),
    wallets: {
      applePay: methodSetting(options.wallets.applePay),
      googlePay: methodSetting(options.wallets.googlePay),
    },
  };
}

export function createPaymentController(deps: PaymentControllerDeps) {
  let stripe: StripeLike | null = null;
  let elements: StripeElementsLike | null = null;
  // The Payment Element's selected method, `card` until it says otherwise (spec 023 AC-14).
  let paymentType = "card";
  return {
    /** Loads Stripe.js and mounts the Element; `false` when Stripe.js cannot load. */
    async mount(target: string | HTMLElement): Promise<boolean> {
      stripe = await deps.load(
        deps.preparation.publishableKey,
        deps.preparation.stripeLocale,
      );
      if (stripe === null) return false;
      elements = stripe.elements(elementsOptions(deps.preparation));
      const element = elements.create(
        "payment",
        deps.paymentElement === undefined
          ? undefined
          : paymentElementOptions(deps.paymentElement),
      );
      element.on?.("change", (change) => {
        paymentType = change.value?.type ?? paymentType;
      });
      element.mount(target);
      return true;
    },
    /** "Pay" (the file header). */
    async pay(form: FormData): Promise<PanelResult> {
      if (stripe === null || elements === null) {
        return { kind: "message", messageKey: deps.unavailableKey };
      }
      const submitted = await elements.submit();
      if (submitted.error !== undefined) return { kind: "invalid" };
      // Pay pressed on a valid form, before the server call and `confirmPayment` (AC-14).
      trackPaymentInfo(paymentType);
      const answer = await deps.pay(form);
      if (answer.kind === "redirect") {
        return { kind: "navigate", location: answer.location };
      }
      if (answer.kind === "error") {
        return { kind: "message", messageKey: answer.messageKey };
      }
      // A Stripe panel's press is tagged Stripe, so the server never answers the hosted page here.
      if (answer.kind === "hosted") {
        return { kind: "message", messageKey: deps.unavailableKey };
      }
      const confirmed = await stripe.confirmPayment({
        elements,
        clientSecret: answer.clientSecret,
        confirmParams: {
          return_url: new URL(
            `/${deps.locale}/checkout/return`,
            deps.origin,
          ).toString(),
        },
      });
      if (confirmed.error === undefined) return { kind: "left" };
      // The provider's own message is never shown: the server answers our key (AC-5).
      const declined = await deps.declined();
      return declined.kind === "redirect"
        ? { kind: "navigate", location: declined.location }
        : { kind: "message", messageKey: declined.messageKey };
    },
  };
}

/**
 * Stripe.js from js.stripe.com, once per page, as the caller's subset of it (`StripeLike` for the
 * Payment Element, the express panel's own for the Express Checkout Element). Only the two
 * checkout islands call it, and each renders only on steps 3 and 4 in `test` and `live` (§5.4).
 */
export function loadStripeGlobal<T>(
  publishableKey: string,
  locale: string,
): Promise<T | null> {
  return new Promise((resolve) => {
    const global = window as unknown as {
      Stripe?: (key: string, options: { locale: string }) => T;
    };
    const ready = (): void => {
      resolve(
        global.Stripe === undefined
          ? null
          : global.Stripe(publishableKey, { locale }),
      );
    };
    if (global.Stripe !== undefined) {
      ready();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://js.stripe.com/v3/";
    script.async = true;
    script.onload = ready;
    script.onerror = () => {
      resolve(null);
    };
    document.head.appendChild(script);
  });
}

/** The production loader of the Payment Element's panel. */
export const loadStripeJs: StripeLoader = (publishableKey, locale) =>
  loadStripeGlobal<StripeLike>(publishableKey, locale);
