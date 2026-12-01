/**
 * Accounts at checkout, drawn (spec 010 §14 A-founder-2026-10-22b items 3 to 7, AC-80 to AC-84;
 * §14 A-founder-2026-10-25a item 3, AC-106, AC-107; spec 018 S.5; TASK-419, TASK-420). Matches
 * `checkout-desktop.dc.html` and `-mobile` (`.sso-acct`, `.sso-two`, `.input.ro`, `.co-box`).
 *
 *  - `DetailsAccountRow`: step 3, between the express divider and the details form. A guest sees
 *    one row: "Continue with Google" and "Continue with Apple" (secondary size, each a native
 *    `<form method="post">` posting `startProviderSignIn` with `return=checkout`, for the
 *    providers whose flag is on and whose configuration is present), then "Have an account?
 *    Sign in", a plain link to `/{locale}/account?return=checkout`. A signed-in buyer sees the
 *    account's email as text under the email label, with "Not you? Sign out", a form posting
 *    `signOutFromCheckout` with the locale only. No dialog, no password, no account box.
 *  - `SavedRecipientList` and `SaveRecipientBox`: a line's step 1, inside the step form (the list
 *    is submit buttons whose value is the saved recipient's id, in the POST body; the box is an
 *    unticked checkbox, hidden by CSS `:has()` while a hospital, funeral home or cemetery is
 *    chosen). Both work without JavaScript.
 *
 * Names, cities and the email sit in `<bdi>`. Logical properties only, every target 44 px.
 */
import { getTranslations } from "next-intl/server";
import type { ReactElement } from "react";

import type { LocaleCode } from "@/config/locales";
import type { StepScreen } from "@/modules/checkout";
import {
  CHECKOUT_FORM_FIELDS,
  ReminderConsentCheckbox,
} from "@/modules/ui/checkout";
import { FIELD, FIELD_LABEL } from "@/modules/ui/checkout/styles";
import { ProviderButton } from "@/modules/ui/primitives/ProviderButton";

import { startProviderSignIn } from "../../(account)/account/provider-actions";

/** `.sso-acct .ilink`: a quiet text link, 44 px tall. */
const QUIET_LINK =
  "text-link hover:text-link-strong inline-flex min-h-(--target-min) items-center justify-self-start text-sm underline underline-offset-4";
/** The same look on a `<button>` ("Not you? Sign out"). */
const QUIET_BUTTON = `${QUIET_LINK} cursor-pointer border-0 bg-transparent p-0 [font:inherit] text-sm`;

/** The server action the signed-in email's "Not you? Sign out" posts. */
export type SignOutAction = (form: FormData) => Promise<void>;

/** `/{locale}/account?return=checkout`: the only value the link carries (item 3, item 8). */
export function checkoutSignInHref(locale: LocaleCode): string {
  return `/${locale}/account?return=checkout`;
}

/** Step 3's account row, or `null` where AC-80 and AC-107 render nothing. */
export async function DetailsAccountRow({
  screen,
  signOut,
}: {
  readonly screen: StepScreen;
  readonly signOut: SignOutAction | undefined;
}): Promise<ReactElement | null> {
  const details = screen.account?.details ?? null;
  if (screen.step !== "details" || details === null) return null;
  const t = await getTranslations({
    locale: screen.locale,
    namespace: "checkout",
  });
  const auth = await getTranslations({
    locale: screen.locale,
    namespace: "auth",
  });
  if (details.kind === "signedIn") {
    return (
      <div className={FIELD} data-fo-account-signed-in="">
        <p className={`${FIELD_LABEL} m-0`}>{t("buyer.email")}</p>
        <p
          className="rounded-field bg-paper-2 text-ui text-ink border-field-edge m-0 flex min-h-[50px] items-center border-[1.5px] border-dashed px-[14px] py-[10px]"
          data-fo-account-email=""
        >
          <bdi>{details.email}</bdi>
        </p>
        {signOut === undefined ? null : (
          <form action={signOut} className="contents">
            <input
              name={CHECKOUT_FORM_FIELDS.locale}
              type="hidden"
              value={screen.locale}
            />
            <button
              className={QUIET_BUTTON}
              data-fo-account-sign-out=""
              type="submit"
            >
              {t("account.notYou")}
            </button>
          </form>
        )}
      </div>
    );
  }
  return (
    <div className="grid gap-[6px]" data-fo-account-row="">
      {details.providers.length === 0 ? null : (
        <div className="grid gap-[10px] md:grid-cols-2">
          {details.providers.map((provider) => (
            <form
              action={startProviderSignIn}
              className="contents"
              key={provider}
              method="post"
            >
              <input name="provider" type="hidden" value={provider} />
              <input name="return" type="hidden" value="checkout" />
              <input name="locale" type="hidden" value={screen.locale} />
              <ProviderButton
                label={
                  provider === "google"
                    ? auth("account.continueGoogle")
                    : auth("account.continueApple")
                }
                provider={provider}
                size="secondary"
              />
            </form>
          ))}
        </div>
      )}
      <a
        className={QUIET_LINK}
        data-fo-account-sign-in=""
        href={checkoutSignInHref(screen.locale)}
      >
        {t("account.signIn")}
      </a>
    </div>
  );
}

/** A line's saved recipients of its country, each a "Use" submit (item 6, AC-83). */
export async function SavedRecipientList({
  screen,
}: {
  readonly screen: StepScreen;
}): Promise<ReactElement | null> {
  const saved = screen.account?.savedRecipients ?? [];
  if (screen.step !== "recipient" || saved.length === 0) return null;
  const t = await getTranslations({
    locale: screen.locale,
    namespace: "checkout",
  });
  return (
    <section
      aria-labelledby="co-saved-heading"
      className="grid gap-[8px]"
      data-fo-saved-recipients=""
    >
      <h2 className="text-ink m-0 text-lg font-bold" id="co-saved-heading">
        {t("recipient.savedHeading")}
      </h2>
      <ul className="m-0 grid list-none gap-[6px] p-0">
        {saved.map((entry) => (
          <li
            className="rounded-field bg-paper-2 flex min-h-(--target-min) items-center justify-between gap-[12px] px-[14px] py-[6px]"
            key={entry.id}
          >
            <span className="text-ui text-ink min-w-0">
              <bdi>{entry.fullName}</bdi>, <bdi>{entry.city}</bdi>
            </span>
            <button
              aria-label={t("recipient.useLabel", {
                name: entry.fullName,
                city: entry.city,
              })}
              className={QUIET_BUTTON}
              data-fo-saved-recipient-use=""
              name="savedRecipientId"
              type="submit"
              value={entry.id}
            >
              {t("recipient.use")}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The save box (item 7, AC-84): unticked unless the buyer ticked it, never for a recipient filled
 * from a saved one, hidden while a place kind that is never saved is chosen.
 */
export async function SaveRecipientBox({
  screen,
  checked,
  fromSaved,
}: {
  readonly screen: StepScreen;
  readonly checked: boolean;
  readonly fromSaved: boolean;
}): Promise<ReactElement | null> {
  if (screen.step !== "recipient" || screen.account?.saveBox !== true) {
    return null;
  }
  if (fromSaved) return null;
  const t = await getTranslations({
    locale: screen.locale,
    namespace: "checkout",
  });
  const account = await getTranslations({
    locale: screen.locale,
    namespace: "account",
  });
  return (
    <div
      className="group-has-[[name=placeKind][value=cemetery]:checked]/co-recipient:hidden group-has-[[name=placeKind][value=funeral_home]:checked]/co-recipient:hidden group-has-[[name=placeKind][value=hospital]:checked]/co-recipient:hidden"
      data-fo-save-box=""
    >
      <ReminderConsentCheckbox
        checked={checked}
        hint={account("recipients.saveHint")}
        id="co-save-recipient"
        label={t("recipient.saveForNextTime")}
        name="saveForNextTime"
      />
    </div>
  );
}
