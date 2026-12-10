import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";
import { z } from "zod";

import { isLocaleCode, localeConfig, type LocaleCode } from "@/config/locales";
import { devUiEnabled } from "@/lib/env.schema";
import { routableLocale } from "@/modules/i18n";

import { OrdersView } from "../../../../../../[locale]/(account)/account/_parts/OrdersView";
import { AccountShell } from "../../../../../../[locale]/(account)/account/_parts/AccountShell";
import { SignInView } from "../../../../../../[locale]/(account)/account/_parts/SignInView";
import { DetailsView } from "../../../../../../[locale]/(account)/account/details/DetailsView";
import { EmailsSections } from "../../../../../../[locale]/(account)/account/details/EmailsSections";
import { EmailConfirmView } from "../../../../../../[locale]/(account)/account/emails/confirm/EmailConfirmView";
import { OrderDetailView } from "../../../../../../[locale]/(account)/account/orders/[reference]/OrderDetailView";
import { GuestPrivacyView } from "../../../../../../[locale]/(account)/account/privacy-request/GuestPrivacyView";
import { PrivacyView } from "../../../../../../[locale]/(account)/account/privacy/PrivacyView";
import { RecipientsView } from "../../../../../../[locale]/(account)/account/recipients/RecipientsView";
import { RemindersView } from "../../../../../../[locale]/(account)/account/reminders/RemindersView";
import { paymentConfirmationRenderer } from "../../../../../../[locale]/(checkout)/_views/PaymentConfirmation";
import { accountNudgeSentFrom } from "../../../../../../[locale]/(checkout)/checkout/done/account-nudge";
import { cancelUiStateFrom } from "../../../../../../[locale]/(checkout)/checkout/done/buyer-cancel";
import { TrackingPageView } from "../../../../../../[locale]/(track)/track/[token]/TrackingPageView";
import {
  ACCOUNT_EMAILS_FIXTURE,
  accountOrderDetailFixture,
  accountOrderRowFixture,
  confirmationBlockFixture,
  confirmationFixture,
  DETAILS_FIXTURE,
  EMAIL_CLAIM_FIXTURE,
  EMAIL_CLAIM_TOKEN,
  PRIVACY_ROWS_FIXTURE,
  REMINDERS_FIXTURE,
  SAVED_RECIPIENTS_FIXTURE,
  TRACKING_FIXTURES,
} from "../../fixtures";
import { SPEC_018_SURFACES, type Spec018Surface } from "../../surfaces";

/**
 * `/dev/components/spec-018/{locale}/{surface}`: spec 018's buyer pages in the states AC-33
 * names, for the axe and keyboard suite (`tests/a11y/spec-018.spec.ts`; T-32; TASK-343,
 * TASK-346), and the Google and Apple states AC-74 names (`tests/a11y/sign-in-express.spec.ts`,
 * `tests/visual/sign-in-express.spec.ts`; T-74; TASK-424).
 *
 * The preview the browser suites run against has no database, so no order, flag or session exists
 * there and the real routes answer their not-working page or 404. Each surface here renders the
 * **real view** (the confirmation through spec 013's own renderer, the tracking page, the account
 * pages) over the view models of `../../fixtures.ts`, parsed by the modules' own schemas. Nothing
 * is mocked but the read; the forms post to the real server actions, which find no order here.
 *
 * Same gate as the gallery: a 404 unless `ENABLE_DEV_UI=true`, and `noindex`.
 */
export const metadata: Metadata = {
  title: "Spec 018 fixture",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

interface FixtureParams {
  readonly params: Promise<{ locale: string; surface: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function isSurface(value: string): value is Spec018Surface {
  return (SPEC_018_SURFACES as readonly string[]).includes(value);
}

const confirmation = paymentConfirmationRenderer({
  states: (ids) =>
    Promise.resolve(new Map(ids.map((id) => [id, { kind: "paid" } as const]))),
  block: (_orderId, locale) =>
    Promise.resolve(confirmationBlockFixture(locale)),
  share: () => Promise.resolve(null),
  origin: () => "https://flowersoverseas.com",
  // A guest with the account on (TASK-555): the nudge, and its sent line with `?account=sent`.
  nudge: () => Promise.resolve(true),
});

/** Both provider buttons, as with both flags on and both configurations present (S.1, S.6). */
const BOTH_PROVIDERS = { google: true, apple: true } as const;

/**
 * The privacy page's query key: `?erase=confirm` shows its confirm step. The confirmation reads
 * its own keys (`?cancel=review&line=1`, `?account=sent`) from the whole query through the done
 * page's parsers, so this schema, which strips every other key, never stands between them
 * (TASK-602).
 */
const FixtureQuerySchema = z.object({
  erase: z.enum(["confirm"]).optional().catch(undefined),
});

async function surfaceOf(
  surface: Spec018Surface,
  locale: LocaleCode,
  query: Readonly<Record<string, string | string[] | undefined>>,
): Promise<ReactElement> {
  const base = `/${locale}/track/fixture-token`;
  switch (surface) {
    case "confirmation":
      return (
        <main id="main">
          {await confirmation({
            confirmation: confirmationFixture(),
            locale,
            cancel: cancelUiStateFrom(query),
            nudgeSent: accountNudgeSentFrom(query),
          })}
        </main>
      );
    case "tracking-being-made":
    case "tracking-photo":
    case "tracking-closed-refund":
    case "tracking-cancelled-buyer":
    case "tracking-cancelled-us":
      return TrackingPageView({
        locale,
        view: TRACKING_FIXTURES[surface](),
        photoHref: "/brand/wordmark.svg",
        calendarHref: `${base}/calendar.ics`,
      });
    case "account-sign-in":
      return SignInView({ locale, state: undefined, returnTo: undefined });
    case "account-sent":
      return SignInView({ locale, state: "sent", returnTo: undefined });
    case "account-providers":
      return SignInView({
        locale,
        state: undefined,
        returnTo: undefined,
        providers: BOTH_PROVIDERS,
      });
    case "account-confirm-email":
      return SignInView({
        locale,
        state: "confirm-email",
        returnTo: `/${locale}/checkout`,
        providers: BOTH_PROVIDERS,
      });
    case "account-provider-error":
      return SignInView({
        locale,
        state: "provider-error",
        returnTo: undefined,
        providers: BOTH_PROVIDERS,
      });
    case "details-emails":
      return DetailsView({
        locale,
        ...DETAILS_FIXTURE,
        emails: await EmailsSections({
          locale,
          emails: ACCOUNT_EMAILS_FIXTURE,
          notice: undefined,
          disconnected: undefined,
        }),
      });
    case "email-confirm":
      return EmailConfirmView({
        locale,
        view: EMAIL_CLAIM_FIXTURE,
        token: EMAIL_CLAIM_TOKEN,
      });
    case "email-confirm-sign-in":
      return EmailConfirmView({
        locale,
        view: { state: "sign_in" },
        token: EMAIL_CLAIM_TOKEN,
      });
    case "account-orders":
      return AccountShell({
        locale,
        current: "orders",
        children: await OrdersView({
          locale,
          rows: [accountOrderRowFixture(locale)],
        }),
      });
    case "order-detail":
      return OrderDetailView({
        locale,
        detail: accountOrderDetailFixture(locale),
        cancelState: null,
      });
    case "details":
      return DetailsView({ locale, ...DETAILS_FIXTURE });
    case "recipients":
      return RecipientsView({
        locale,
        rows: SAVED_RECIPIENTS_FIXTURE,
        removed: false,
        confirming: null,
      });
    case "reminders":
      return RemindersView({
        locale,
        consent: true,
        reminders: REMINDERS_FIXTURE,
        recipients: [],
        status: null,
        error: null,
        confirmingOff: false,
      });
    case "privacy":
      return PrivacyView({
        locale,
        rows: PRIVACY_ROWS_FIXTURE,
        state: null,
        confirming: FixtureQuerySchema.parse(query).erase === "confirm",
      });
    case "privacy-request":
      return GuestPrivacyView({
        locale,
        state: null,
        token: null,
        confirming: false,
      });
  }
}

export default async function Spec018FixturePage({
  params,
  searchParams,
}: FixtureParams): Promise<ReactElement> {
  if (!devUiEnabled(process.env)) notFound();
  const { locale: requested, surface } = await params;
  const locale = routableLocale(requested)?.code;
  if (locale === undefined || !isLocaleCode(locale) || !isSurface(surface)) {
    notFound();
  }
  setRequestLocale(locale);
  // The `(dev)` document's language is the x-default locale: the surface carries its own, so
  // `/ar-XB` is drawn right to left (TASK-424).
  const { bcp47, dir } = localeConfig(locale);
  return (
    <div dir={dir} lang={bcp47}>
      {await surfaceOf(surface, locale, await searchParams)}
    </div>
  );
}
