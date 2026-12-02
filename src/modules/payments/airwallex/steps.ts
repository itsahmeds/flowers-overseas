/**
 * The Airwallex payment steps (spec 014 §5.2 "Step 3 with Airwallex (hosted payment page)";
 * TASK-501): `airwallexPaymentStep(mode)`, held by `processor.ts` and reached only through the
 * routed step, never registered in spec 010's registry itself.
 *
 *  - `prepare` returns the hosted page's facts (`processor: 'airwallex'`, the amount, currency and
 *    methods); no intent exists and no Airwallex script is needed to render step 3. A currency
 *    Airwallex is not charged in (`UnsupportedCurrency`) answers `payments_unavailable`.
 *  - `confirm` is spec 013's lifecycle unchanged (`startPayment`, the pre-check, the pending row
 *    before the provider call, key `pi:create:{paymentId}`), answering `hosted` with the intent's
 *    id and client secret for the island's redirect only.
 *  - A plan is Stripe's (spec 049): this step has no `confirmPlan` or `syncPlan`.
 */
import { isCurrencyCode } from "@/config/currencies";
import type {
  CheckoutPaymentStep,
  PaymentPrepareInput,
  PrepareOutcome,
} from "@/modules/checkout";

import { paymentMethodTypesFor } from "../methods.ts";
import { type CardStepDeps, lifecyclePaymentStep } from "../pay-step.ts";
import { setAirwallexStep } from "../processor.ts";
import { InvalidMinorUnits, UnsupportedCurrency } from "../provider.ts";
import { toAirwallexAmount } from "./amount.ts";

/** One Airwallex step for `mode` (the file header). */
export function airwallexPaymentStep(
  mode: "test" | "live",
  deps: CardStepDeps,
): CheckoutPaymentStep {
  const { confirm, sync, authorise } = lifecyclePaymentStep(
    mode,
    deps,
    (started) => ({
      kind: "hosted",
      processor: "airwallex",
      intentId: started.intentRef,
      clientSecret: started.clientSecret,
    }),
  );
  return {
    mode,
    authorise,
    ...(confirm === undefined ? {} : { confirm }),
    ...(sync === undefined ? {} : { sync }),
    async prepare(input: PaymentPrepareInput): Promise<PrepareOutcome> {
      // A total that is not a positive whole number of minor units (zero after a reduction) is no
      // charge Airwallex can take: no hosted page (TASK-502).
      if (
        !isCurrencyCode(input.currency) ||
        !Number.isSafeInteger(input.amountMinor) ||
        input.amountMinor < 1
      ) {
        return { kind: "payments_unavailable" };
      }
      try {
        toAirwallexAmount({
          amountMinor: input.amountMinor,
          currency: input.currency,
        });
      } catch (error) {
        // A currency Airwallex is not charged in, or a total it cannot take: no step 4.
        if (
          error instanceof UnsupportedCurrency ||
          error instanceof InvalidMinorUnits
        ) {
          return { kind: "payments_unavailable" };
        }
        throw error;
      }
      const methods = paymentMethodTypesFor(
        {
          buyerCountryDeclared: input.buyerCountryDeclared,
          currency: input.currency,
        },
        await deps.methodSources(),
        "airwallex",
      ).methods;
      if (methods.length === 0) return { kind: "payments_unavailable" };
      return {
        kind: "ready",
        preparation: {
          processor: "airwallex",
          mode,
          amountMinor: input.amountMinor,
          currency: input.currency,
          methodTypes: [...methods],
        },
      };
    },
  };
}

export interface RegisterAirwallexStepsOptions {
  readonly deps: CardStepDeps;
  /** Whether the `routing` target has its handler (spec 016), as for the Stripe steps. */
  readonly routingReady: () => boolean;
}

/**
 * Holds both Airwallex steps for the routed steps (spec 014 §5.2: `processorFor` answers
 * `airwallex` only for a mode whose step is registered). Registers nothing without the router.
 * Returns the modes registered.
 */
export function registerAirwallexPaymentSteps(
  options: RegisterAirwallexStepsOptions,
): readonly ("test" | "live")[] {
  if (!options.routingReady()) return [];
  const modes = ["test", "live"] as const;
  for (const mode of modes) {
    setAirwallexStep(mode, airwallexPaymentStep(mode, options.deps));
  }
  return modes;
}
