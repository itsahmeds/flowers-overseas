/**
 * `/{locale}/checkout` (spec 010 §2 "The checkout: three steps on one URL", §5.4, §6; AC-3, AC-7,
 * AC-13, AC-30; §14 A-founder-2026-10-22 item 5; TASK-204). Thin: `checkoutScreen()` decides the
 * screen from the `fo_checkout` cookie and `?step=`/`&line=` (or, from the start route for a buyer
 * with no open basket, the closed state from the `fo_checkout_echo` cookie, TASK-531, TASK-556:
 * AC-34 keeps every other query key off a checkout URL), `modules/ui/checkout` draws it, and
 * every form posts to `checkoutAction`. A refused post comes back here as a 303 with its echo in the
 * `fo_checkout_echo` cookie (`modules/checkout/echo.ts`), drawn only on the screen it names.
 *
 * Server-rendered per request and never cached (`force-dynamic`; the header rule adds
 * `Cache-Control: no-store` and `X-Robots-Tag: noindex, nofollow`); the robots meta is the same
 * directive; no canonical, no hreflang alternate, no JSON-LD (AC-30).
 */
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";
import { z } from "zod";

import { isLocaleCode } from "@/config/locales";
import { REFERRALS_CONFIG } from "@/config/referrals";
import {
  checkoutAccess,
  CHECKOUT_COOKIE_NAME,
  CHECKOUT_ECHO_COOKIE_NAME,
  checkoutScreen,
  closedEntryScreen,
  confirmationFor,
  decodeCheckoutEcho,
  decodeClosedEcho,
  isDraftToken,
  unpaidPurchase,
} from "@/modules/checkout";
import { CHECKOUT_MAIN } from "@/modules/ui/checkout";
import { TRANSACTIONAL_ROBOTS_META, unlistedPageMetadata } from "@/modules/seo";
import { CheckoutStatePage, CheckoutStepPage } from "../_views/CheckoutView";
import {
  AttemptsEndedPage,
  METHODS_CHANGED_KEY,
  UnpaidPayPage,
} from "../_views/PayStep";
import { CheckoutAnalytics } from "../../page-analytics";
import { ensureCheckoutAccess } from "./account-source";
import { checkoutAction, signOutFromCheckout } from "./actions";
// Spec 013 (TASK-262): the Stripe steps, registered when the keys exist (the mode reads them).
import { ensureStripePaymentSteps } from "@/modules/payments/wiring";
// Spec 049 (TASK-482): the plan's placement, and its payment's reconcile handler.
import { ensurePlanCheckout } from "@/modules/subscriptions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface CheckoutParams {
  readonly params: Promise<{ locale: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({
  params,
}: Pick<CheckoutParams, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocaleCode(locale)) return { robots: TRANSACTIONAL_ROBOTS_META };
  const t = await getTranslations({ locale, namespace: "checkout" });
  return unlistedPageMetadata(t("summary.title"));
}

/** `?step=` and `&line=`, each kept only when it is one short string; `checkoutScreen` decides. */
const one = z
  .union([z.string().max(16), z.array(z.string())])
  .optional()
  .transform((value) => (typeof value === "string" ? value : undefined))
  .catch(undefined);
const CheckoutQuerySchema = z.object({
  step: one,
  line: one,
});

/**
 * The screens of a buyer the start route found with no open basket (none, expired, or placed),
 * the only ones its closed echo is drawn on: an echo left from an earlier press never hides a
 * basket started since.
 */
const NO_OPEN_BASKET: ReadonlySet<string> = new Set([
  "empty",
  "expired",
  "placed",
]);

export default async function CheckoutPage({
  params,
  searchParams,
}: CheckoutParams): Promise<ReactElement> {
  ensureStripePaymentSteps();
  ensurePlanCheckout();
  ensureCheckoutAccess();
  const { locale } = await params;
  if (!isLocaleCode(locale)) notFound();
  setRequestLocale(locale);
  const query = CheckoutQuerySchema.parse(await searchParams);
  const jar = await cookies();
  // Spec 010 §14 A-founder-2026-10-22b (TASK-419): the buyer account, read once for the screen.
  const access = await checkoutAccess(locale);
  const value = jar.get(CHECKOUT_COOKIE_NAME)?.value ?? null;
  const screen = await checkoutScreen({
    locale,
    token: isDraftToken(value) ? value : null,
    step: query.step,
    line: query.line,
    // Spec 050 (TASK-485): the friend's offer cookie, read on this no-store page only, and the
    // signed-in buyer for store credit.
    referralCookie: jar.get(REFERRALS_CONFIG.cookies.code)?.value ?? null,
    sessionCustomerId: access.customerId,
    access,
  });
  // AC-3 (TASK-531, TASK-556): the start route's closed state, for a buyer with no open basket.
  if (NO_OPEN_BASKET.has(screen.kind)) {
    const closed = await closedEntryScreen({
      locale,
      echo: decodeClosedEcho(jar.get(CHECKOUT_ECHO_COOKIE_NAME)?.value),
    });
    if (closed !== null) {
      return (
        <main className={CHECKOUT_MAIN} id="main">
          <CheckoutStatePage locale={locale} screen={closed} />
        </main>
      );
    }
  }
  if (screen.kind === "placed") redirect(`/${locale}/checkout/done`);
  if (screen.kind === "plan_paid") redirect(screen.location);
  if (screen.kind === "unpaid") {
    // Spec 013 (TASK-262, AC-5): placed and not paid, step 3 again from the purchase's orders.
    const token = isDraftToken(value) ? value : null;
    const [confirmation, unpaid] = await Promise.all([
      confirmationFor(token),
      unpaidPurchase({ locale, token }),
    ]);
    if (confirmation.kind !== "placed" || unpaid === null) {
      redirect(`/${locale}/checkout/done`);
    }
    // Spec 014 AC-4 (TASK-502): the press found the payment options changed; say so once.
    const changed =
      decodeCheckoutEcho(jar.get(CHECKOUT_ECHO_COOKIE_NAME)?.value)
        ?.methodsChanged === true;
    return (
      <main className={CHECKOUT_MAIN} id="main">
        {await UnpaidPayPage({
          locale,
          mode: screen.mode,
          confirmation,
          unpaid,
          ...(changed ? { notice: METHODS_CHANGED_KEY } : {}),
        })}
      </main>
    );
  }
  if (screen.kind === "ended") {
    // Spec 021 (TASK-493, AC-4): the 5th decline closed the purchase unpaid; no retry.
    return (
      <main className={CHECKOUT_MAIN} id="main">
        {await AttemptsEndedPage({
          locale,
          mode: screen.mode,
          productPath: screen.productPath,
        })}
      </main>
    );
  }
  const echo = decodeCheckoutEcho(jar.get(CHECKOUT_ECHO_COOKIE_NAME)?.value);
  const matched =
    screen.kind === "step" &&
    echo !== null &&
    echo.step === screen.step &&
    echo.line === screen.line
      ? echo
      : undefined;
  return (
    <main className={CHECKOUT_MAIN} id="main">
      {screen.kind === "step" ? (
        <>
          <CheckoutStepPage
            action={checkoutAction}
            screen={screen}
            signOut={signOutFromCheckout}
            {...(matched === undefined ? {} : { echo: matched })}
          />
          <CheckoutAnalytics screen={screen} />
        </>
      ) : (
        <CheckoutStatePage locale={locale} screen={screen} />
      )}
    </main>
  );
}
