import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";

import { setRequestLocale } from "next-intl/server";

import { isLocaleCode, localeConfig } from "@/config/locales";
import { devUiEnabled } from "@/lib/env.schema";
import { CHECKOUT_MAIN } from "@/modules/ui/checkout";

import { CheckoutStepPage } from "@/app/[locale]/(checkout)/_views/CheckoutView";
import {
  checkoutAction,
  signOutFromCheckout,
} from "@/app/[locale]/(checkout)/checkout/actions";
import {
  CHECKOUT_STEP_LOCALES,
  CHECKOUT_STEP_STATES,
  type CheckoutStepState,
} from "../../../checkout-step-names";
import { checkoutStepScreen, prepareFixture } from "../../../checkout-steps";
import { refuseExpressFixture } from "../../express-refusal";

/**
 * `/dev/components/checkout-steps/{locale}/{state}`: the checkout's step 2 and step 3 in `test`,
 * drawn by the page's own `CheckoutStepPage` over the screens of `../../../checkout-steps.ts`, for
 * spec 010 AC-108's and spec 013 AC-62's axe and visual runs (TASK-424). The preview the browser
 * suites run against has no database, so no draft can reach these steps there; this route is how
 * they are audited, as `/dev/components/payments` audits step 4.
 *
 * The forms post to the checkout's real action, which finds no draft here. Step 3's express panel
 * takes the fixture's `prepare` (no Stripe account) and an express post that answers X.4's price
 * refusal (`../../express-refusal.ts`); Stripe.js is the suites' double, which decides whether a
 * wallet is ready (the panel shows) or none is (the panel is removed). The `(dev)` document's
 * language is the x-default locale, so `<main>` carries the state's own `lang` and `dir`. Same
 * gate as the gallery: a 404 unless `ENABLE_DEV_UI=true`, and `noindex`.
 */
export const metadata: Metadata = {
  title: "Checkout steps fixture",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function isState(value: string): value is CheckoutStepState {
  return (CHECKOUT_STEP_STATES as readonly string[]).includes(value);
}

export default async function CheckoutStepsFixturePage({
  params,
}: {
  readonly params: Promise<{ locale: string; segment: string }>;
}): Promise<ReactElement> {
  if (!devUiEnabled(process.env)) notFound();
  const { locale, segment: state } = await params;
  if (
    !isLocaleCode(locale) ||
    !(CHECKOUT_STEP_LOCALES as readonly string[]).includes(locale) ||
    !isState(state)
  ) {
    notFound();
  }
  setRequestLocale(locale);
  const { bcp47, dir } = localeConfig(locale);
  return (
    <main
      className={CHECKOUT_MAIN}
      data-fo-checkout-fixture={state}
      dir={dir}
      id="main"
      lang={bcp47}
    >
      {await CheckoutStepPage({
        screen: checkoutStepScreen(state, locale),
        action: checkoutAction,
        signOut: signOutFromCheckout,
        expressSources: {
          prepare: prepareFixture,
          payExpress: refuseExpressFixture,
        },
      })}
    </main>
  );
}
