/**
 * The routed payment steps (spec 014 §5.2 "Choosing the processor", §12 requirement (2) on spec
 * 013; AC-1, AC-4; TASK-501): what spec 010's `CheckoutPaymentStep` registry holds for `test` and
 * `live`. Each delegates to spec 013's Stripe step or to the Airwallex step by `processorFor`, so
 * the registry, `checkoutMode()` and spec 013 AC-12's "registers only with a routing handler"
 * rule are unchanged.
 *
 *  - `prepare(input)` asks `processorFor` for the basket's destinations and returns that
 *    processor's preparation (an Airwallex one carries `processor: 'airwallex'`).
 *  - `confirm(purchaseId, { processor })` asks again, for the placed purchase's destinations. When
 *    the answer differs from the processor step 3 was rendered for, it returns
 *    `processor_changed` (spec 013's `PaymentOutcome` gains it, §13 Q10) and creates nothing on
 *    either side. Otherwise the current processor's step confirms; a live payment on the other
 *    processor is moved by `startPayment`'s switch only once the old intent is cancelled.
 *  - `sync`, `confirmPlan` and `syncPlan` are the Stripe step's: the lifecycle reaches each
 *    payment's own processor through `payment.provider`, and a plan is always Stripe's.
 *
 * With no Airwallex step registered, or with either flag off, every call is the Stripe step's.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { logger } from "@/lib/logger";
import type {
  CheckoutPaymentStep,
  ConfirmOptions,
  ConfirmOutcome,
  PaymentPrepareInput,
  PrepareOutcome,
} from "@/modules/checkout";
import { withExecutor } from "@/modules/orders";

import type { PaymentTransaction } from "./context.ts";
import {
  airwallexStepFor,
  type Processor,
  processorForDestinations,
} from "./processor.ts";

export interface RoutedStepOptions {
  /** Reads the purchase's destinations (tests: the scratch database). */
  readonly transaction?: PaymentTransaction;
}

const IsoRow = z.object({ iso2: z.string().regex(/^[A-Z]{2}$/) });

/** The destination countries of one placed purchase. */
async function destinationsOf(
  purchaseId: string,
  transaction: PaymentTransaction,
): Promise<string[]> {
  const id = z.uuid().parse(purchaseId);
  const rows = await transaction((executor) =>
    executor.execute(sql`
      SELECT DISTINCT c.iso2 FROM "order" o
        JOIN country c ON c.id = o.destination_country_id
       WHERE o.purchase_id = ${id}`),
  );
  return rows.map((row) => IsoRow.parse(row).iso2);
}

/** The routed step of `mode` over spec 013's Stripe step (the file header). */
export function routedPaymentStep(
  mode: "test" | "live",
  stripe: CheckoutPaymentStep,
  options: RoutedStepOptions = {},
): CheckoutPaymentStep {
  const transaction: PaymentTransaction =
    options.transaction ??
    ((fn) => withExecutor(undefined, "payments.routed_step", fn));
  const stepOf = (processor: Processor): CheckoutPaymentStep =>
    processor === "airwallex" ? (airwallexStepFor(mode) ?? stripe) : stripe;
  const { sync, confirmPlan, syncPlan } = stripe;
  return {
    mode,
    authorise: (context) => stripe.authorise(context),
    async prepare(input: PaymentPrepareInput): Promise<PrepareOutcome> {
      const processor = await processorForDestinations(
        input.destinationCountries ?? [],
        mode,
      );
      const step = stepOf(processor);
      return step.prepare === undefined
        ? { kind: "payments_unavailable" }
        : step.prepare(input);
    },
    async confirm(
      purchaseId: string,
      confirmOptions: ConfirmOptions = {},
    ): Promise<ConfirmOutcome> {
      const processor = await processorForDestinations(
        await destinationsOf(purchaseId, transaction),
        mode,
      );
      if (
        confirmOptions.processor !== undefined &&
        confirmOptions.processor !== processor
      ) {
        logger.info(
          {
            purchase_id: purchaseId,
            processor,
            rendered: confirmOptions.processor,
          },
          "payments.processor_changed",
        );
        return { kind: "processor_changed" };
      }
      const step = stepOf(processor);
      return step.confirm === undefined
        ? { kind: "payments_unavailable" }
        : step.confirm(purchaseId, confirmOptions);
    },
    ...(sync === undefined ? {} : { sync }),
    ...(confirmPlan === undefined ? {} : { confirmPlan }),
    ...(syncPlan === undefined ? {} : { syncPlan }),
  };
}
