/**
 * Which processor takes a new payment, and which adapter serves an existing one (spec 014 §2,
 * §5.2 "Choosing the processor", "Using the right provider for an existing payment"; AC-1, AC-3;
 * TASK-501).
 *
 *  - `processorFor(destinationCountry, mode)` answers `airwallex` exactly when the founder has
 *    switched `payments.fallback` on for that destination, `payments.airwallex` is on, and an
 *    Airwallex payment step is registered for `mode`; otherwise `stripe`. Its two parameters are
 *    the whole input: nothing about the buyer, the request, a header, a card or an earlier failure
 *    can reach it. It is the only reader of the two flags (a source scan holds that). A flag that
 *    cannot be read answers `stripe`: Stripe stays the primary.
 *  - `providerFor(name)` is the adapter a payment row names (`payment.provider`), whatever the
 *    flags say now: every later call on that payment (sync, reconcile, refund, cancel, dispute,
 *    sweep, replay, ledger check) goes to the processor that took the money. An unknown or
 *    unconfigured name throws `PROVIDER_NOT_REGISTERED`, so a job fails and is retried.
 *  - `boundProvider(binding, name)` is the same answer for code that was handed a provider (spec
 *    013's dependency injection): the injected resolver, else the injected provider when the row
 *    names it, else `providerFor`.
 *
 * Nothing here flips a flag or switches a processor on an error (§3 "No automatic failover").
 */
import { z } from "zod";

import type { CheckoutPaymentStep } from "@/modules/checkout";
import { isEnabled } from "@/lib/flags";
import { logger } from "@/lib/logger";

import type { PaymentProvider } from "./provider.ts";
import {
  airwallexProviderFromEnv,
  stripeProviderFromEnv,
} from "./provider-env.ts";

/** The processors a new payment may be taken by (spec 014 §5.2). */
export const PROCESSORS = ["stripe", "airwallex"] as const;
export type Processor = (typeof PROCESSORS)[number];
/** Step 3's hidden processor tag, validated at the form boundary. */
export const ProcessorSchema = z.enum(PROCESSORS);

/** The values `payment.provider` and `webhook_inbox.provider` hold for a card processor. */
export const PROVIDER_NAMES = ["stripe", "mollie", "airwallex"] as const;
export type ProviderName = (typeof PROVIDER_NAMES)[number];
const ProviderNameSchema = z.enum(PROVIDER_NAMES);

/** The value a provider writes into `payment.provider`: the fake stands in for Stripe in tests. */
export function providerColumn(provider: PaymentProvider): ProviderName {
  switch (provider.name) {
    case "airwallex":
      return "airwallex";
    case "mollie":
      return "mollie";
    case "stripe":
    case "fake":
      return "stripe";
  }
}

/** A row names a provider this process cannot serve: a bug or missing environment keys. */
export class ProviderNotRegistered extends Error {
  readonly code = "PROVIDER_NOT_REGISTERED";

  constructor(name: string) {
    super(`PROVIDER_NOT_REGISTERED: ${name}`);
    this.name = "ProviderNotRegistered";
  }
}

const registered = new Map<ProviderName, () => PaymentProvider>();

/**
 * Registers how `name` is built (tests register fakes; `null` removes the entry). Without an
 * entry, `providerFor` builds the adapter from the environment.
 */
export function registerProvider(
  name: ProviderName,
  factory: (() => PaymentProvider) | null,
): void {
  if (factory === null) registered.delete(name);
  else registered.set(name, factory);
}

function fromEnvironment(name: ProviderName): PaymentProvider {
  switch (name) {
    case "stripe":
      return stripeProviderFromEnv();
    case "airwallex": {
      const airwallex = airwallexProviderFromEnv();
      if (airwallex === null) throw new ProviderNotRegistered(name);
      return airwallex;
    }
    case "mollie":
      throw new ProviderNotRegistered(name);
  }
}

/** The adapter for a `payment.provider` value (the file header). */
export function providerFor(name: string): PaymentProvider {
  const parsed = ProviderNameSchema.safeParse(name);
  if (!parsed.success) throw new ProviderNotRegistered("unknown");
  const factory = registered.get(parsed.data);
  return factory === undefined ? fromEnvironment(parsed.data) : factory();
}

/** What a caller was handed: the provider for new payments, and optionally every provider. */
export interface ProviderBinding {
  readonly provider: PaymentProvider;
  /** Every provider by row name (tests: two recording fakes). */
  readonly providers?: (name: ProviderName) => PaymentProvider;
}

/** The adapter that serves the payment whose row names `name` (the file header). */
export function boundProvider(
  binding: ProviderBinding,
  name: string,
): PaymentProvider {
  const parsed = ProviderNameSchema.safeParse(name);
  if (!parsed.success) throw new ProviderNotRegistered("unknown");
  if (binding.providers !== undefined) return binding.providers(parsed.data);
  if (providerColumn(binding.provider) === parsed.data) return binding.provider;
  return providerFor(parsed.data);
}

// ---------------------------------------------------------------------------------------------
// The Airwallex steps (registered by `registerAirwallexPaymentSteps`, read by `processorFor`)
// ---------------------------------------------------------------------------------------------

type PayingMode = "test" | "live";

const airwallexSteps = new Map<PayingMode, CheckoutPaymentStep>();

/** Registers (or, with `null`, removes) the Airwallex step of `mode`. */
export function setAirwallexStep(
  mode: PayingMode,
  step: CheckoutPaymentStep | null,
): void {
  if (step === null) airwallexSteps.delete(mode);
  else airwallexSteps.set(mode, step);
}

/** The registered Airwallex step of `mode`, or `null`. */
export function airwallexStepFor(mode: PayingMode): CheckoutPaymentStep | null {
  return airwallexSteps.get(mode) ?? null;
}

// ---------------------------------------------------------------------------------------------
// processorFor
// ---------------------------------------------------------------------------------------------

const DestinationSchema = z.string().regex(/^[A-Z]{2}$/);

async function flagOn(read: () => Promise<boolean>): Promise<boolean> {
  try {
    return await read();
  } catch (error) {
    logger.warn(
      { error_name: error instanceof Error ? error.name : "unknown" },
      "payments.processor_flag_unreadable",
    );
    return false;
  }
}

/** The processor for a new payment to `destinationCountry` in `mode` (the file header). */
export async function processorFor(
  destinationCountry: string,
  mode: PayingMode,
): Promise<Processor> {
  const destination = DestinationSchema.safeParse(destinationCountry);
  if (!destination.success || airwallexStepFor(mode) === null) return "stripe";
  if (!(await flagOn(() => isEnabled("payments.airwallex")))) return "stripe";
  const fallback = await flagOn(() =>
    isEnabled("payments.fallback", { kind: "country", ref: destination.data }),
  );
  return fallback ? "airwallex" : "stripe";
}

/**
 * The processor of one purchase (one intent pays its one to five orders, spec 013 §14 item 3):
 * `airwallex` only when every destination in it answers `airwallex`, else `stripe`. A basket
 * that mixes a switched and an unswitched destination stays on the primary.
 */
export async function processorForDestinations(
  destinations: readonly string[],
  mode: PayingMode,
): Promise<Processor> {
  if (destinations.length === 0) return "stripe";
  for (const destination of new Set(destinations)) {
    if ((await processorFor(destination, mode)) !== "airwallex")
      return "stripe";
  }
  return "airwallex";
}
