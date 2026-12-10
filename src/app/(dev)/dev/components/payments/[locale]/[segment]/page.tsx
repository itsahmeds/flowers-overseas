import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactElement } from "react";

import { getTranslations, setRequestLocale } from "next-intl/server";

import { isLocaleCode, localeConfig } from "@/config/locales";
import { devUiEnabled } from "@/lib/env.schema";
import { PAGE_FRAME } from "@/modules/ui";

import { paymentConfirmationRenderer } from "@/app/[locale]/(checkout)/_views/PaymentConfirmation";
import { ReadyPanel } from "@/app/[locale]/(checkout)/_views/PayStep";
import {
  CONFIRMATION_FIXTURES,
  type ConfirmationFixture,
  PAYMENT_HARNESS_LOCALES,
  PAYMENT_HARNESS_STATES,
} from "../../../payment-state-names";
import {
  HARNESS_CONFIRMATION,
  HARNESS_PREPARATION,
  HARNESS_STEMS,
  HARNESS_TOTAL,
  confirmationState,
  harnessBlock,
  harnessItems,
} from "../../../payment-states";

/**
 * `/dev/components/payments/{locale}/{state}`: spec 013's step 3 (`test`, ready and declined) and
 * each confirmation state of §5.3's table, rendered by the page's own code (`ReadyPanel`, and
 * `paymentConfirmationRenderer`, the renderer `/checkout/done` registers) over fixtures, for AC-34's axe and visual
 * runs (T-34; TASK-265). No Stripe account exists yet, so no `test` checkout can reach step 3 or a
 * paid confirmation on a database-backed origin; this route is how those states are audited until
 * TASK-266 runs the real pages in Stripe test mode. Stripe.js is served by the suites' double.
 *
 * The `(dev)` document's language is the x-default locale, so `<main>` carries the state's own
 * `lang` and `dir` (the pseudo-locale `ar-XB` is right-to-left). Same gate as the gallery: a 404
 * unless `ENABLE_DEV_UI=true`, and `noindex`.
 */
export const metadata: Metadata = {
  title: "Payment states fixture",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/** The renderer over one fixture state: sources built per request, so no state is shared. */
function rendererFor(state: ConfirmationFixture) {
  const fixture = confirmationState(state);
  return paymentConfirmationRenderer({
    states: (ids) => Promise.resolve(new Map(ids.map((id) => [id, fixture]))),
    block: (_orderId, locale) => Promise.resolve(harnessBlock(fixture, locale)),
    share: () => Promise.resolve(null),
    origin: () => "https://flowersoverseas.com",
    // Spec 018 AC-52 (TASK-555): the payment-state fixtures show no account nudge.
    nudge: () => Promise.resolve(false),
  });
}

function isConfirmationFixture(state: string): state is ConfirmationFixture {
  return (CONFIRMATION_FIXTURES as readonly string[]).includes(state);
}

export default async function PaymentStatesFixturePage({
  params,
}: {
  readonly params: Promise<{ locale: string; segment: string }>;
}): Promise<ReactElement> {
  if (!devUiEnabled(process.env)) notFound();
  const { locale, segment: state } = await params;
  if (
    !isLocaleCode(locale) ||
    !(PAYMENT_HARNESS_LOCALES as readonly string[]).includes(locale) ||
    !(PAYMENT_HARNESS_STATES as readonly string[]).includes(state)
  ) {
    notFound();
  }
  setRequestLocale(locale);
  const { bcp47, dir } = localeConfig(locale);
  if (isConfirmationFixture(state)) {
    const element = await rendererFor(state)({
      confirmation: HARNESS_CONFIRMATION,
      locale,
      cancel: null,
    });
    return (
      <main data-fo-payment-state={state} dir={dir} id="main" lang={bcp47}>
        {element}
      </main>
    );
  }
  const t = await getTranslations({ locale });
  return (
    <main data-fo-payment-state={state} dir={dir} id="main" lang={bcp47}>
      <p
        className={`${PAGE_FRAME} text-ink-2 m-0 pt-[10px] text-sm`}
        role="note"
      >
        {t("payments.step.testLabel")}
      </p>
      <div className={`${PAGE_FRAME} grid max-w-[640px] gap-[18px] py-[32px]`}>
        {await ReadyPanel({
          locale,
          mode: "test",
          total: HARNESS_TOTAL,
          items: harnessItems(
            t("catalog.tier.stems", { count: HARNESS_STEMS }),
          ),
          billing: null,
          preparation: HARNESS_PREPARATION,
          wallets: { applePay: false, googlePay: false },
          ...(state === "step3-declined"
            ? { notice: "payments.error.cardDeclined" }
            : {}),
        })}
      </div>
    </main>
  );
}
