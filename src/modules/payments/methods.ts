/**
 * The method capability table (spec 013 §5.2 "Methods at launch", §13 Q5, AC-7, T-07; TASK-255).
 *
 * One row per method the Stripe adapter can offer: the currencies and declared buyer countries it
 * serves and the `src/config/payment-methods.ts` rows whose `available` it reads. **There is no
 * capture column**: every method is charged at once (the founder's ruling of 2026-10-14, §14), so
 * nothing here can ask for a hold.
 *
 * `paymentMethodTypesFor()` is the one place the intent's `payment_method_types` comes from:
 * the rows serving (declared buyer country, currency) ∩ `available` (with `processor: 'stripe'`)
 * ∩ the `payments.method.{id}` flags. The registry and the flag set are **injected**, so the list
 * is ours and testable, never Stripe's `automatic_payment_methods`. No request header is an
 * input: two requests that differ only in `cf-ipcountry` cannot differ here (ADR-0006).
 *
 * Apple Pay and Google Pay travel as Stripe's `card` type, so their rows map to `card`. BLIK is a
 * row whose config is `available: false` and whose flag is never set, so no code path offers it
 * (§12 task 9). Google Pay has no `payment-methods.ts` row yet; TASK-266 adds it with the flip, and
 * until then it reads as not available.
 *
 * Link (§14 A-founder-2026-10-25a X.5, X.6; TASK-421) is its own Stripe type, `link`, in the
 * intent's `payment_method_types` exactly when `payments.method.link` is on. The flag keys follow
 * X.6's spelling (`payments.method.apple_pay`), seeded off by migration `0062`.
 *
 * **The processor dimension** (spec 014 §5.2 "Methods per buyer country", §13 Q3, AC-11;
 * TASK-502): each processor has its own table. Airwallex's offers card, Apple Pay and Google Pay
 * for every declared buyer country in GBP, EUR and PLN, read from the same `payment-methods.ts`
 * rows and the same flags as Stripe's (parity, spec 013 Q5); its BLIK, Przelewy24, iDEAL,
 * Bancontact and Klarna rows carry `offered: false`, so neither a flag nor a config row can turn
 * one on: that is a later task with its own AC.
 */
import { PAYMENT_METHODS, type PaymentMethod } from "@/config/payment-methods";

import type { ProviderMethodType } from "./provider.ts";

export const paymentMethodIds = [
  "card",
  "apple-pay",
  "google-pay",
  "link",
  "blik",
  "p24",
  "ideal",
  "bancontact",
  "klarna",
] as const;
export type PaymentMethodCapabilityId = (typeof paymentMethodIds)[number];

export interface MethodCapability {
  readonly id: PaymentMethodCapabilityId;
  /** The `payment_method_types` entry Stripe takes for it. */
  readonly providerType: ProviderMethodType;
  readonly currencies: readonly string[];
  /** ISO-3166-1 alpha-2 declared buyer countries; `"any"` serves every country. */
  readonly buyerCountries: "any" | readonly string[];
  /** The `payment-methods.ts` ids whose `available` (any of them) makes this row available. */
  readonly configIds: readonly string[];
  /**
   * `false`: the processor cannot offer this method yet, whatever its config row and flag say
   * (spec 014 §13 Q3). Absent: offered when available and flagged.
   */
  readonly offered?: false;
}

export const METHOD_CAPABILITIES: readonly MethodCapability[] = Object.freeze([
  {
    id: "card",
    providerType: "card",
    currencies: ["GBP", "EUR", "PLN"],
    buyerCountries: "any",
    configIds: ["visa", "mastercard"],
  },
  {
    id: "apple-pay",
    providerType: "card",
    currencies: ["GBP", "EUR", "PLN"],
    buyerCountries: "any",
    configIds: ["apple-pay"],
  },
  {
    id: "google-pay",
    providerType: "card",
    currencies: ["GBP", "EUR", "PLN"],
    buyerCountries: "any",
    configIds: ["google-pay"],
  },
  {
    id: "link",
    providerType: "link",
    currencies: ["GBP", "EUR", "PLN"],
    buyerCountries: "any",
    configIds: ["link"],
  },
  {
    id: "blik",
    providerType: "blik",
    currencies: ["PLN"],
    buyerCountries: ["PL"],
    configIds: ["blik"],
  },
]);

/** The two processors a new payment may be taken by (spec 014 §5.2), as this table names them. */
export type MethodProcessor = "stripe" | "airwallex";

/** Airwallex's rows (the file header; spec 014 AC-11). Every non-card row is not offered. */
export const AIRWALLEX_METHOD_CAPABILITIES: readonly MethodCapability[] =
  Object.freeze([
    ...METHOD_CAPABILITIES.filter((capability) =>
      ["card", "apple-pay", "google-pay"].includes(capability.id),
    ),
    {
      id: "blik",
      providerType: "blik",
      currencies: ["PLN"],
      buyerCountries: ["PL"],
      configIds: ["blik"],
      offered: false,
    },
    {
      id: "p24",
      providerType: "p24",
      currencies: ["PLN", "EUR"],
      buyerCountries: ["PL"],
      configIds: [],
      offered: false,
    },
    {
      id: "ideal",
      providerType: "ideal",
      currencies: ["EUR"],
      buyerCountries: ["NL"],
      configIds: [],
      offered: false,
    },
    {
      id: "bancontact",
      providerType: "bancontact",
      currencies: ["EUR"],
      buyerCountries: ["BE"],
      configIds: [],
      offered: false,
    },
    {
      id: "klarna",
      providerType: "klarna",
      currencies: ["GBP", "EUR", "PLN"],
      buyerCountries: "any",
      configIds: ["klarna"],
      offered: false,
    },
  ]);

/** Each processor's table (the file header). */
export function methodCapabilitiesOf(
  processor: MethodProcessor,
): readonly MethodCapability[] {
  return processor === "airwallex"
    ? AIRWALLEX_METHOD_CAPABILITIES
    : METHOD_CAPABILITIES;
}

/** The flag that switches one method on (global, X.6's spelling: `payments.method.apple_pay`). */
export function methodFlagKey(id: PaymentMethodCapabilityId): string {
  return `payments.method.${id.replaceAll("-", "_")}`;
}

export interface MethodSelection {
  readonly buyerCountryDeclared: string;
  readonly currency: string;
}

export interface MethodSources {
  /** The `payments.method.{id}` flags that are on. */
  readonly enabledFlags: ReadonlySet<string>;
  readonly registry?: readonly PaymentMethod[];
  readonly capabilities?: readonly MethodCapability[];
}

export interface MethodTypes {
  /** Our method ids, in table order: what the Payment Element's wallet options read. */
  readonly methods: readonly PaymentMethodCapabilityId[];
  /** Stripe's `payment_method_types`, deduplicated, in table order. Empty means no method. */
  readonly providerTypes: readonly ProviderMethodType[];
}

function serves(
  capability: MethodCapability,
  selection: MethodSelection,
): boolean {
  if (!capability.currencies.includes(selection.currency)) return false;
  return (
    capability.buyerCountries === "any" ||
    capability.buyerCountries.includes(selection.buyerCountryDeclared)
  );
}

/**
 * A config row settled by Stripe (the primary the footer names, §13 Q5) makes the method available
 * on either processor: Airwallex is the stand-in for the same methods, never a wider list.
 */
function isAvailable(
  capability: MethodCapability,
  registry: readonly PaymentMethod[],
): boolean {
  return (
    capability.offered !== false &&
    registry.some(
      (method) =>
        capability.configIds.includes(method.id) &&
        method.available &&
        method.processor === "stripe",
    )
  );
}

/** The methods `processor` offers for `selection` (the file header). Stripe's by default. */
export function paymentMethodTypesFor(
  selection: MethodSelection,
  sources: MethodSources,
  processor: MethodProcessor = "stripe",
): MethodTypes {
  const registry = sources.registry ?? PAYMENT_METHODS;
  const capabilities = sources.capabilities ?? methodCapabilitiesOf(processor);
  const methods = capabilities.filter(
    (capability) =>
      serves(capability, selection) &&
      isAvailable(capability, registry) &&
      sources.enabledFlags.has(methodFlagKey(capability.id)),
  );
  const providerTypes: ProviderMethodType[] = [];
  for (const method of methods) {
    if (!providerTypes.includes(method.providerType)) {
      providerTypes.push(method.providerType);
    }
  }
  return { methods: methods.map((method) => method.id), providerTypes };
}
