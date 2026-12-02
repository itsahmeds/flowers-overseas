/**
 * The hosted payment page panel's logic, without React or a DOM (spec 014 §5.2 "Step 3 with
 * Airwallex (hosted payment page)" 2 to 4, §5.4 "CSP"; AC-21; TASK-502), so it is tested against
 * a double of the redirect and the island stays a thin shell.
 *
 *  1. Nothing loads to render the step: no intent exists and no third-party script is needed.
 *  2. `pay(form)`: the server's `pay` action places the purchase (or resumes it) and answers the
 *     one Airwallex intent's id and client secret. Only then does Airwallex.js load (from
 *     `AIRWALLEX_SDK_URL`, the origin step 4's policy names), and its `redirectToCheckout` sends
 *     the buyer to the hosted page with `successUrl` = `/{locale}/checkout/return` on this
 *     origin, which reads no query parameter (spec 013's return route).
 *
 * The amount is never the island's: the server charges the purchase's total. The client secret
 * lives in this closure for one call: never stored, logged or put in one of our URLs.
 */
import type { PanelResult, PayAnswer } from "./controller.ts";

/** Airwallex.js (the components SDK), loaded only after the press, only on step 4. */
export const AIRWALLEX_SDK_URL =
  "https://static.airwallex.com/components/sdk/v1/index.js";

/** What step 4's server preparation hands the hosted panel (serialisable). */
export interface HostedPanelPreparation {
  readonly mode: "test" | "live";
  readonly currency: string;
  /** Our method ids (`card`, `apple-pay`, `google-pay`). */
  readonly methodTypes: readonly string[];
}

/** `redirectToCheckout`'s options (Airwallex's names, our values). */
export interface HostedCheckoutOptions {
  readonly env: "demo" | "prod";
  readonly intent_id: string;
  readonly client_secret: string;
  readonly currency: string;
  readonly successUrl: string;
  readonly locale: string;
  readonly methods: readonly string[];
}

/** Sends the buyer to the hosted page; `false` when Airwallex.js could not load. */
export type HostedRedirect = (
  options: HostedCheckoutOptions,
) => Promise<boolean>;

export interface HostedControllerDeps {
  readonly preparation: HostedPanelPreparation;
  readonly locale: string;
  /** The hosted page's language (`airwallexLocale(locale)`). */
  readonly hostedLocale: string;
  /** `window.location.origin`. */
  readonly origin: string;
  /** The message key the panel shows when the hosted page cannot be reached. */
  readonly unavailableKey: string;
  readonly pay: (form: FormData) => Promise<PayAnswer>;
  readonly redirect: HostedRedirect;
  /** Called once the intent exists, before the redirect starts (the "redirecting" state). */
  readonly onRedirecting?: () => void;
}

const HOSTED_METHOD: Readonly<Record<string, string>> = {
  card: "card",
  "apple-pay": "applepay",
  "google-pay": "googlepay",
};

/** Our method ids as the hosted page names them; anything without a name there is dropped. */
export function hostedMethods(methodTypes: readonly string[]): string[] {
  return methodTypes.flatMap((id) => {
    const name = HOSTED_METHOD[id];
    return name === undefined ? [] : [name];
  });
}

export function createHostedController(deps: HostedControllerDeps) {
  return {
    /** "Pay" (the file header). */
    async pay(form: FormData): Promise<PanelResult> {
      const answer = await deps.pay(form);
      if (answer.kind === "redirect") {
        return { kind: "navigate", location: answer.location };
      }
      if (answer.kind === "error") {
        return { kind: "message", messageKey: answer.messageKey };
      }
      // A Stripe client secret on the hosted page's step cannot be paid here.
      if (answer.kind !== "hosted") {
        return { kind: "message", messageKey: deps.unavailableKey };
      }
      deps.onRedirecting?.();
      const left = await deps.redirect({
        env: deps.preparation.mode === "live" ? "prod" : "demo",
        intent_id: answer.intentId,
        client_secret: answer.clientSecret,
        currency: deps.preparation.currency,
        successUrl: new URL(
          `/${deps.locale}/checkout/return`,
          deps.origin,
        ).toString(),
        locale: deps.hostedLocale,
        methods: hostedMethods(deps.preparation.methodTypes),
      });
      return left
        ? { kind: "left" }
        : { kind: "message", messageKey: deps.unavailableKey };
    },
  };
}

/** The subset of Airwallex.js the panel uses (`@airwallex/components-sdk` is not a dependency). */
interface AirwallexSdkLike {
  init(options: {
    env: "demo" | "prod";
    enabledElements: readonly string[];
  }): Promise<{
    payments?: { redirectToCheckout(options: HostedCheckoutOptions): void };
  }>;
}

/** Inserts Airwallex.js once; resolves `null` when it cannot load. */
function loadAirwallexSdk(): Promise<AirwallexSdkLike | null> {
  return new Promise((resolve) => {
    const global = window as unknown as {
      AirwallexComponentsSDK?: AirwallexSdkLike;
    };
    if (global.AirwallexComponentsSDK !== undefined) {
      resolve(global.AirwallexComponentsSDK);
      return;
    }
    const script = document.createElement("script");
    script.src = AIRWALLEX_SDK_URL;
    script.async = true;
    script.onload = () => {
      resolve(global.AirwallexComponentsSDK ?? null);
    };
    script.onerror = () => {
      resolve(null);
    };
    document.head.appendChild(script);
  });
}

/** The production redirect: Airwallex.js's `redirectToCheckout` (TASK-500's decision). */
export const redirectToHostedPage: HostedRedirect = async (options) => {
  const sdk = await loadAirwallexSdk();
  if (sdk === null) return false;
  try {
    const { payments } = await sdk.init({
      env: options.env,
      enabledElements: ["payments"],
    });
    if (payments === undefined) return false;
    payments.redirectToCheckout(options);
    return true;
  } catch {
    return false;
  }
};
