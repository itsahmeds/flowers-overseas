/**
 * The checkout's one reader of the buyer account (spec 010 §14 A-founder-2026-10-22b item 2,
 * AC-85; §14 A-founder-2026-10-25a item 3, AC-107; spec 018 C.8, C.12, S.5; TASK-419, TASK-420).
 *
 * `ensureCheckoutAccess()` registers, once per process, the `CheckoutAccess` source the checkout
 * module reads: the `account` and `account.recipients` flags, the provider buttons on offer
 * (`availableProviders`: a flag on and the configuration present; nothing contacts a provider),
 * and, with a buyer session, its customer and spec 018's `buyerCheckoutProfile`, plus the two
 * writes R3 needs (`takeSavedRecipientForCheckout` and `saveRecipientFromOrder`, under the
 * buyer's own `customer` context, so row-level security admits only that customer's rows).
 * `src/modules/checkout` itself reads no cookie and no account table.
 *
 * The session is resolved once per call and handed to the profile read, so the two agree.
 * Nothing here logs a value.
 */
import { headers } from "next/headers";

import type { LocaleCode } from "@/config/locales";
import { type BuyerContext, getBuyerContext } from "@/lib/auth/buyer";
import { availableProviders } from "@/lib/auth/providers/sign-in";
import {
  type CheckoutAccess,
  type CheckoutProvider,
  CHECKOUT_PROVIDERS,
  registerCheckoutAccess,
} from "@/modules/checkout";
import { saveRecipientFromOrder } from "@/modules/customers";
import {
  buyerCheckoutProfile,
  takeSavedRecipientForCheckout,
} from "@/modules/customers/checkout-profile";

import {
  accountOpen,
  asCustomerAccount,
  recipientsOpen,
} from "../../(account)/account/_parts/account-request";

/** The request as spec 018's seam reads it: only its cookie header travels. */
async function sessionRequest(): Promise<Request> {
  const cookie = (await headers()).get("cookie");
  return new Request("https://checkout.invalid/", {
    headers: cookie === null ? {} : { cookie },
  });
}

/** The providers whose button renders, or none when the flags cannot be read. */
async function offeredProviders(): Promise<readonly CheckoutProvider[]> {
  const shown = await availableProviders();
  return CHECKOUT_PROVIDERS.filter((provider) => shown[provider]);
}

async function readAccess(locale: LocaleCode): Promise<CheckoutAccess> {
  const context: BuyerContext | null = await getBuyerContext();
  const open = await accountOpen(locale);
  const recipients = open && (await recipientsOpen());
  if (context === null) {
    return {
      open,
      recipients,
      providers: open ? await offeredProviders() : [],
      customerId: null,
      profile: null,
    };
  }
  const resolve = async (): Promise<BuyerContext> => context;
  const request = await sessionRequest();
  return {
    open,
    recipients,
    providers: [],
    customerId: context.customerId,
    profile: open ? await buyerCheckoutProfile(request, { resolve }) : null,
    takeSavedRecipient: (id) =>
      takeSavedRecipientForCheckout(request, id, { resolve }),
    saveRecipient: (orderId) =>
      saveRecipientFromOrder(
        asCustomerAccount(context),
        context.customerId,
        orderId,
        new Date(),
      ),
  };
}

let registered = false;

/** Registers the reader (idempotent), as `ensureStripePaymentSteps` registers the payment steps. */
export function ensureCheckoutAccess(): void {
  if (registered) return;
  registerCheckoutAccess(readAccess);
  registered = true;
}
