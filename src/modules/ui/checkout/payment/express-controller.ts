/**
 * The `ExpressCheckoutPanel` island's logic, without React or a DOM (spec 013 §14
 * A-founder-2026-10-25a X.2, X.3, X.4, X.7, X.11; AC-54, AC-55, AC-57, AC-59; TASK-422), so it is
 * tested against a double of Stripe.js and the island stays a thin shell.
 *
 *  1. `mount(target)`: loads Stripe.js, creates Elements in deferred-intent mode with the draft's
 *     total (`expressElementsOptions`), creates the Express Checkout Element with X.2's button
 *     options (`expressElementOptions`) and mounts it. The element's `ready` event says whether
 *     any wallet is ready: `ready` shows the panel, `none` removes it and its divider.
 *  2. `click`: the sheet opens with X.2's sheet options (`expressClickOptions`): email, phone and
 *     billing address required, **no shipping key**, one line per delivery summing exactly to
 *     the element's amount, our business name.
 *  3. `confirm`: `elements.submit()`, then the server's `payExpress` with exactly X.3's payer
 *     (`payerOf`: name, email, phone, country; never a street, city or postcode) and the total
 *     the sheet showed; then `stripe.confirmPayment(..., redirect: 'if_required')`. Success goes
 *     to `/{locale}/checkout/done`. A refusal fails the sheet (`event.paymentFailed()`) and
 *     answers the notice to show; a decline after placement reconciles and goes to the checkout,
 *     which renders step 4's resumed state on the same intent (X.4).
 *
 * The amount is never ours to choose here: every number the element and the sheet carry is the
 * server's, and no amount reaches our server except the one compared (`expectedTotalMinor`).
 * The client secret lives only in one call's closure: never stored, logged or put in a URL.
 */
import {
  type DeclineAnswer,
  elementsOptions,
  methodSetting,
  type PanelPreparation,
} from "./controller.ts";

/**
 * The slots the server leaves in the price notice's strings (the checkout's price sentence and
 * its confirm label), which the island fills with `Intl`. Here, not in the island: a server component
 * importing a value from a `"use client"` file receives a client reference, not the string.
 */
export const OLD_SLOT = "{old}";
export const NEW_SLOT = "{new}";
/** The slot the wallet privacy line leaves for its link. */
export const PRIVACY_LINK_SLOT = "{privacyLink}";

/** The wallet buttons' height (G4, founder delegated 2026-12-01): our 54 px control. */
export const EXPRESS_BUTTON_HEIGHT = 54;
/** Half the button height: a pill (G4). Stripe applies it to the wallet buttons. */
export const EXPRESS_BUTTON_RADIUS = `${String(EXPRESS_BUTTON_HEIGHT / 2)}px`;

/**
 * The attribute the pre-paint probe (`WALLET_PROBE_SCRIPT`) writes on itself: how many wallet
 * buttons this browser could show, `0`, `1` or `2`. The stylesheet (`globals.css`, "Express
 * panel") sizes or removes the panel from it before the first paint, and the island reads it.
 */
export const WALLET_SLOTS_ATTRIBUTE = "data-fo-wallet-slots";

/** The attribute the probe reads its flags from (`walletFlagsValue`), on its own element. */
export const WALLET_FLAGS_ATTRIBUTE = "data-fo-wallet-flags";

/** The three wallet flags (`payments.method.apple_pay`, `.google_pay`, `.link`). */
export interface ExpressMethodFlags {
  readonly applePay: boolean;
  readonly googlePay: boolean;
  readonly link: boolean;
}

/** One `lineItems` entry: a delivery's label and its amount in Stripe's minor units. */
export interface ExpressLineItem {
  readonly name: string;
  readonly amountMinor: number;
}

/** Everything the island needs from the server (serialisable). */
export interface ExpressPreparation {
  /** The Payment Element's deferred-intent preparation (the same `prepare` as step 4). */
  readonly preparation: PanelPreparation;
  readonly methods: ExpressMethodFlags;
  readonly lineItems: readonly ExpressLineItem[];
  /** The draft's confirmed total, as `payExpress` compares it (ISO currency, upper case). */
  readonly expected: {
    readonly amountMinor: number;
    readonly currency: string;
  };
  readonly businessName: string;
}

/** A money amount as the server answers it. */
export interface ExpressMoney {
  readonly amountMinor: number;
  readonly currency: string;
}

/** `payExpress`'s answer, as the island receives it (TASK-421's `ExpressPayOutcome`). */
export type ExpressAnswer =
  | { readonly outcome: "pay"; readonly clientSecret: string }
  | {
      readonly outcome: "refused";
      readonly reason: string;
      readonly old?: ExpressMoney;
      readonly new?: ExpressMoney;
      readonly location?: string;
      readonly messageKey?: string;
    }
  | { readonly outcome: "done"; readonly location: string };

/** X.4's body, exactly. */
export interface ExpressPayBody {
  readonly expectedTotalMinor: number;
  readonly expectedCurrency: string;
  readonly payer: {
    readonly name: string;
    readonly email: string;
    readonly phone: string | null;
    readonly countryIso: string | null;
  };
}

/** The `billingDetails` of the element's `confirm` event (Stripe's shape, read only in part). */
export interface ExpressBillingDetails {
  readonly name?: string | null;
  readonly email?: string | null;
  readonly phone?: string | null;
  readonly address?: { readonly country?: string | null } | null;
}

export interface ExpressReadyEvent {
  readonly availablePaymentMethods?: Readonly<
    Record<string, boolean | undefined>
  > | null;
}
export interface ExpressClickEvent {
  readonly expressPaymentType?: string;
  resolve(options: Record<string, unknown>): void;
}
export interface ExpressConfirmEvent {
  readonly expressPaymentType?: string;
  readonly billingDetails?: ExpressBillingDetails | null;
  paymentFailed(options?: { reason?: string }): void;
}

/** The subset of the Express Checkout Element the island uses. */
export interface ExpressElementLike {
  mount(target: string | HTMLElement): void;
  on(event: "ready", handler: (event: ExpressReadyEvent) => void): void;
  on(event: "click", handler: (event: ExpressClickEvent) => void): void;
  on(event: "confirm", handler: (event: ExpressConfirmEvent) => void): void;
  on(event: "cancel", handler: () => void): void;
}
export interface ExpressElementsLike {
  create(
    type: "expressCheckout",
    options: Record<string, unknown>,
  ): ExpressElementLike;
  submit(): Promise<{ error?: { message?: string } }>;
}
export interface ExpressStripeLike {
  elements(options: Record<string, unknown>): ExpressElementsLike;
  confirmPayment(options: {
    elements: ExpressElementsLike;
    clientSecret: string;
    confirmParams: { return_url: string };
    redirect: "if_required";
  }): Promise<{ error?: { type?: string; code?: string } }>;
}
export type ExpressStripeLoader = (
  publishableKey: string,
  locale: string,
) => Promise<ExpressStripeLike | null>;

/** What step 3 shows after a refusal (X.4: the matching existing notice). */
export type ExpressNotice =
  | {
      readonly kind: "price";
      readonly old: ExpressMoney;
      readonly new: ExpressMoney;
    }
  | { readonly kind: "message"; readonly messageKey: string };

/** The panel's state: loading (space reserved), ready, gone, or a refusal's notice. */
export type ExpressState =
  | { readonly kind: "loading" }
  | { readonly kind: "ready" }
  | { readonly kind: "none" }
  | { readonly kind: "notice"; readonly notice: ExpressNotice };

/** The message keys the panel falls back on (handed in, so this file names no copy). */
export interface ExpressMessageKeys {
  readonly generic: string;
  readonly unavailable: string;
  readonly emailInvalid: string;
}

export interface ExpressControllerDeps {
  readonly view: ExpressPreparation;
  readonly locale: string;
  /** `window.location.origin`. */
  readonly origin: string;
  readonly messageKeys: ExpressMessageKeys;
  readonly load: ExpressStripeLoader;
  readonly payExpress: (body: ExpressPayBody) => Promise<ExpressAnswer>;
  readonly declined: () => Promise<DeclineAnswer>;
  readonly onState: (state: ExpressState) => void;
  readonly navigate: (location: string) => void;
  /** GA4 (spec 023, consent-gated): `window.__foAnalytics.track` when it runs. */
  readonly track?: (name: string, params: Record<string, unknown>) => void;
}

/** The Elements options (X.2 "Elements"), with the pill radius of G4. */
export function expressElementsOptions(
  view: ExpressPreparation,
): Record<string, unknown> {
  return {
    ...elementsOptions(view.preparation),
    appearance: { variables: { borderRadius: EXPRESS_BUTTON_RADIUS } },
  };
}

/** The element's creation options (X.2 "Element options": the buttons and methods; G4). */
export function expressElementOptions(
  methods: ExpressMethodFlags,
): Record<string, unknown> {
  return {
    paymentMethods: {
      applePay: methodSetting(methods.applePay),
      googlePay: methodSetting(methods.googlePay),
      link: methodSetting(methods.link),
      paypal: "never",
      amazonPay: "never",
      klarna: "never",
    },
    buttonType: { applePay: "buy", googlePay: "buy" },
    buttonHeight: EXPRESS_BUTTON_HEIGHT,
  };
}

/**
 * The sheet's options, given in the `click` event's `resolve` as Stripe takes them (X.2 "Element
 * options": the three `Required` flags, no shipping key, `lineItems`, `business`).
 */
export function expressClickOptions(
  view: ExpressPreparation,
): Record<string, unknown> {
  return {
    emailRequired: true,
    phoneNumberRequired: true,
    billingAddressRequired: true,
    lineItems: view.lineItems.map((item) => ({
      name: item.name,
      amount: item.amountMinor,
    })),
    business: { name: view.businessName },
  };
}

/**
 * The `lineItems` when they sum exactly to the element's amount (X.7), else `null`: the panel is
 * then not offered, so the sheet can never show a total other than the one charged.
 */
export function exactLineItems(
  items: readonly ExpressLineItem[],
  amountMinor: number,
): readonly ExpressLineItem[] | null {
  if (items.length === 0 || amountMinor <= 0) return null;
  if (items.some((item) => !Number.isSafeInteger(item.amountMinor)))
    return null;
  const sum = items.reduce((total, item) => total + item.amountMinor, 0);
  return sum === amountMinor ? items : null;
}

/**
 * Each delivery's amount once a code's shares are taken off it (spec 047 `allocateDiscount`, which
 * spreads the discount over every eligible line of every delivery; §13 Q15 Option B, TASK-448),
 * so the sheet keeps one `lineItems` entry per delivery and they sum to the reduced total.
 */
export function amountAfterShares(
  position: number,
  amountMinor: number,
  shares: readonly {
    readonly position: number;
    readonly shareMinor: number;
  }[],
): number {
  return shares.reduce(
    (left, share) =>
      share.position === position ? left - share.shareMinor : left,
    amountMinor,
  );
}

const ISO2 = /^[A-Z]{2}$/u;

/** X.3: exactly `{ name, email, phone, countryIso }` from the wallet; nothing else. */
export function payerOf(
  details: ExpressBillingDetails | null | undefined,
): ExpressPayBody["payer"] {
  const country = details?.address?.country?.toUpperCase() ?? null;
  const phone = details?.phone?.trim() ?? "";
  return {
    name: details?.name?.trim() ?? "",
    email: details?.email?.trim() ?? "",
    phone: phone === "" ? null : phone,
    countryIso: country !== null && ISO2.test(country) ? country : null,
  };
}

/**
 * How many buttons the element can render with these flags, server-side: Link, plus one for
 * Apple Pay or Google Pay. With `'auto'` (`methodSetting`) Stripe shows Apple Pay only where
 * WebKit's `ApplePaySession` runs and Google Pay only where it does not, so the two never render
 * together. This is the space reserved while the element loads (X.9, G5): never more rows than
 * can appear.
 */
export function expressSlots(methods: ExpressMethodFlags): 1 | 2 {
  return methods.link && (methods.applePay || methods.googlePay) ? 2 : 1;
}

/**
 * `WALLET_FLAGS_ATTRIBUTE`'s value: one word per wallet that is on (`apple-pay`, `google-pay`,
 * `link`), space separated, so the probe's body never changes with the flags.
 */
export function walletFlagsValue(methods: ExpressMethodFlags): string {
  return [
    methods.applePay ? "apple-pay" : null,
    methods.googlePay ? "google-pay" : null,
    methods.link ? "link" : null,
  ]
    .filter((word) => word !== null)
    .join(" ");
}

/**
 * The inline script step 3 runs before the panel is parsed, so before the first paint (spec 004
 * §14 A-orchestrator-2026-12-09o): from what this browser offers (`ApplePaySession`, the Payment
 * Request API, which Link and Google Pay need) and the flags on its own `WALLET_FLAGS_ATTRIBUTE`,
 * how many buttons it could show, written on the script as `WALLET_SLOTS_ATTRIBUTE`. The body is
 * constant: only the attribute varies. It errs towards showing: with no flags attribute, or a
 * browser it cannot rule out, the space stays reserved and Stripe's own answer decides after load.
 * It reads and stores nothing about the buyer and sends nothing.
 */
export const WALLET_PROBE_SCRIPT = `(function(s){var w=window,f,n;if(!s)return;f=s.getAttribute(${JSON.stringify(WALLET_FLAGS_ATTRIBUTE)});if(f===null)return;f=" "+f+" ";function on(k){return f.indexOf(" "+k+" ")>=0}try{var a=w.ApplePaySession,p=typeof w.PaymentRequest==="function",ap=false;if(on("apple-pay")&&typeof a==="function"){try{ap=a.canMakePayments()===true}catch(e){}}var gp=on("google-pay")&&p&&typeof a!=="function";n=(on("link")&&p?1:0)+(ap||gp?1:0)}catch(e){return}s.setAttribute(${JSON.stringify(WALLET_SLOTS_ATTRIBUTE)},String(n))})(document.currentScript)`;

/** The pre-paint answer on `script`, or `null` when the script did not run (no JavaScript, CSP). */
export function walletSlotsHint(script: Element | null): number | null {
  const value = script?.getAttribute(WALLET_SLOTS_ATTRIBUTE) ?? null;
  return value === null || !/^[0-2]$/u.test(value) ? null : Number(value);
}

/** Whether the element reported at least one ready wallet. */
export function anyWalletReady(event: ExpressReadyEvent): boolean {
  return Object.values(event.availablePaymentMethods ?? {}).some(
    (ready) => ready === true,
  );
}

/** A refusal as what step 3 does next: a notice, or a screen to go to. */
export function refusalStep(
  answer: Extract<ExpressAnswer, { outcome: "refused" }>,
  keys: ExpressMessageKeys,
): ExpressNotice | { readonly kind: "navigate"; readonly location: string } {
  if (answer.location !== undefined) {
    return { kind: "navigate", location: answer.location };
  }
  if (
    answer.reason === "price_changed" &&
    answer.old !== undefined &&
    answer.new !== undefined
  ) {
    return { kind: "price", old: answer.old, new: answer.new };
  }
  const messageKey =
    answer.reason === "buyer_invalid"
      ? keys.emailInvalid
      : answer.reason === "unavailable"
        ? keys.unavailable
        : (answer.messageKey ?? keys.generic);
  return { kind: "message", messageKey };
}

/** A payment type GA4 accepts (`apple_pay`, `google_pay`, `link`). */
function paymentType(type: string | undefined): string | null {
  return type !== undefined && /^[a-z][a-z_]{0,39}$/u.test(type) ? type : null;
}

export function createExpressController(deps: ExpressControllerDeps) {
  const { view, locale } = deps;
  async function confirm(
    stripe: ExpressStripeLike,
    elements: ExpressElementsLike,
    event: ExpressConfirmEvent,
  ): Promise<void> {
    const submitted = await elements.submit();
    if (submitted.error !== undefined) {
      event.paymentFailed({ reason: "fail" });
      return;
    }
    const answer = await deps.payExpress({
      expectedTotalMinor: view.expected.amountMinor,
      expectedCurrency: view.expected.currency,
      payer: payerOf(event.billingDetails),
    });
    if (answer.outcome === "done") {
      event.paymentFailed({ reason: "fail" });
      deps.navigate(answer.location);
      return;
    }
    if (answer.outcome === "refused") {
      event.paymentFailed({ reason: "fail" });
      const next = refusalStep(answer, deps.messageKeys);
      if (next.kind === "navigate") deps.navigate(next.location);
      else deps.onState({ kind: "notice", notice: next });
      return;
    }
    const confirmed = await stripe.confirmPayment({
      elements,
      clientSecret: answer.clientSecret,
      confirmParams: {
        return_url: new URL(
          `/${locale}/checkout/return`,
          deps.origin,
        ).toString(),
      },
      redirect: "if_required",
    });
    if (confirmed.error === undefined) {
      deps.navigate(`/${locale}/checkout/done`);
      return;
    }
    // Declined after placement: the purchase is placed and unpaid; step 4 resumes it (X.4).
    const declined = await deps.declined();
    deps.navigate(
      declined.kind === "redirect" ? declined.location : `/${locale}/checkout`,
    );
  }

  return {
    /** Loads Stripe.js and mounts the element; the state follows its `ready` event. */
    async mount(target: string | HTMLElement): Promise<void> {
      const stripe = await deps.load(
        view.preparation.publishableKey,
        view.preparation.stripeLocale,
      );
      if (stripe === null) {
        deps.onState({ kind: "none" });
        return;
      }
      const elements = stripe.elements(expressElementsOptions(view));
      const element = elements.create(
        "expressCheckout",
        expressElementOptions(view.methods),
      );
      element.on("ready", (event) => {
        deps.onState({ kind: anyWalletReady(event) ? "ready" : "none" });
      });
      element.on("click", (event) => {
        const type = paymentType(event.expressPaymentType);
        if (type !== null) {
          deps.track?.("select_payment_method", {
            payment_type: type,
            checkout_channel: "checkout_express",
          });
        }
        event.resolve(expressClickOptions(view));
      });
      // A cancelled sheet writes nothing and leaves the panel ready (X.4).
      element.on("cancel", () => undefined);
      element.on("confirm", (event) => {
        confirm(stripe, elements, event).catch(() => {
          // The server or Stripe.js could not be reached, before or after placement: the
          // checkout itself says where the buyer stands (step 3 again, or step 4 resumed).
          deps.navigate(`/${locale}/checkout`);
        });
      });
      element.mount(target);
    },
  };
}
