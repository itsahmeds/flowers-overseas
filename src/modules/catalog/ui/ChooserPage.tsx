/**
 * The country chooser page (spec 004 §14 A-founder-2026-10-24a item 3, AC-77, AC-78;
 * `docs/design/wireframes/choose-country-desktop.dc.html` and `-mobile`; TASK-385).
 *
 * A normal page, never a modal or an interstitial: the route's header, then `<main>` with the
 * chooser's form, whose label is the page's `<h1>`. No `role="dialog"`, no `aria-modal`, no
 * product card and no price. It works with JavaScript off, and it never forwards on its own: with a
 * remembered country it answers 200 with "Continue to {country}" first.
 *
 * The no-match state (a typed name that names no registry country) adds, under the form, the line
 * with what was typed, "Did you mean" with the closest names, and every shop country grouped by
 * the registry's region, each a path-form link (`/{locale}/{chooseSegment}/{iso2}/{next}`) with
 * `rel="nofollow"`. A product the chosen country does not sell shows the not-available state
 * instead of the form (`UnavailableMain`, TASK-392).
 *
 * The not-live state (a registry country outside the shop set; AC-85, AC-86;
 * `docs/design/wireframes/destination-not-live-*`; TASK-395) leads with `destination.notLive.line`
 * as the `<h1>`, then the waitlist (its form while the privacy notice is published, or the done,
 * confirmed or stopped line), then the chooser's form again in the hubs' flat skin with `next`
 * kept. No product card, no price.
 *
 * Every string is a message key; country and region names come from the registry's keys.
 */
import { useLocale, useTranslations } from "next-intl";
import type { ReactElement, ReactNode } from "react";

import type { LocaleCode } from "@/config/locales";
import { formatList } from "@/modules/i18n";
import { CHOOSER_LINK_REL } from "@/modules/seo";
import {
  Container,
  CountryPicker,
  GridProvenance,
  ListingGrid,
  WAITLIST_OK_BOX,
  WaitlistForm,
} from "@/modules/ui";

import type {
  ChooserCountryView,
  ChooserPageView,
  WaitlistState,
} from "../chooser-choice";
import type { ChooserUnavailableView } from "../unavailable";

import { localeCode, registryLabel } from "./labels";

export interface ChooserPageProps {
  readonly view: ChooserPageView;
  /**
   * Fields the form carries on to the choice (spec 045 §2.1; TASK-404): the search words `q` when
   * the header's country-less search sent the visitor here with them. Hidden inputs, never a link.
   */
  readonly carry?: readonly { readonly name: string; readonly value: string }[];
  /**
   * The published privacy notice's path (AC-86): without it the not-live page draws no waitlist
   * form, because the consent text must link the notice.
   */
  readonly privacyHref?: string | undefined;
}

/** The not-live page's heading and waitlist (AC-85, AC-86). */
function NotLive({
  country,
  outcome,
  action,
  privacyHref,
}: {
  readonly country: ChooserCountryView;
  readonly outcome: WaitlistState | undefined;
  readonly action: string;
  readonly privacyHref: string | undefined;
}): ReactElement {
  const t = useTranslations();
  const done =
    outcome === "sent"
      ? t("waitlist.done")
      : outcome === "confirmed"
        ? t("waitlist.confirmed", { country: country.name })
        : outcome === "stopped"
          ? t("waitlist.stopped", { country: country.name })
          : undefined;
  const refusal =
    outcome === "consent"
      ? { line: t("waitlist.error.consent"), field: "consent" as const }
      : outcome === "email"
        ? { line: t("waitlist.error.email"), field: "email" as const }
        : outcome === "retry"
          ? { line: t("waitlist.error.retry"), field: "none" as const }
          : undefined;
  return (
    <div className="grid max-w-[720px] gap-[16px]">
      <h1 className="display text-3xl-fluid m-0 mt-[14px] leading-[1.04] tracking-[-0.015em]">
        {t("destination.notLive.line", { country: country.name })}
      </h1>
      {done !== undefined ? (
        <div role="status" className={WAITLIST_OK_BOX} data-fo-waitlist-done="">
          <b>{done}</b>
        </div>
      ) : privacyHref === undefined ? null : (
        <WaitlistForm
          action={action}
          country={country.code}
          emailLabel={t("footer.reminders.emailLabel")}
          consent={t("waitlist.consent", { country: country.name })}
          privacy={{
            label: t("footer.link.privacy"),
            href: privacyHref,
          }}
          submitLabel={t("waitlist.submit")}
          error={refusal}
        />
      )}
    </div>
  );
}

/** Private-use markers a list of names is formatted around, so each name can become a link. */
const OPEN = "";
const CLOSE = "";

/** "Spain, Sweden or Slovakia", with each name a link, in the locale's own list grammar. */
function linkedList(
  countries: readonly ChooserCountryView[],
  locale: LocaleCode,
): ReactNode[] {
  const text = formatList(
    countries.map((_, index) => `${OPEN}${String(index)}${CLOSE}`),
    locale,
    "disjunction",
  );
  return text
    .split(new RegExp(`${OPEN}(\\d+)${CLOSE}`, "u"))
    .map((part, index) => {
      if (index % 2 === 0) return part;
      const country = countries[Number(part)];
      return country === undefined ? null : (
        <a
          key={country.code}
          className="link"
          href={country.href}
          rel={CHOOSER_LINK_REL}
          data-fo-choose-closest={country.code}
        >
          {country.name}
        </a>
      );
    });
}

/**
 * The not-available state (item 3, AC-83; `wireframes/product-unavailable-*.dc.html`; TASK-392):
 * the chosen country as the eyebrow, `product.unavailable.line` as the `<h1>`, the back link to the
 * product in the country the visitor came from (where it is sold there), then the count, the
 * grid's one example label and the closest core products as that country's cards. No form: the
 * header's selector changes the country again.
 */
function UnavailableMain({
  unavailable,
}: {
  readonly unavailable: ChooserUnavailableView;
}): ReactElement {
  const t = useTranslations();
  const locale = localeCode(useLocale());
  const { product, country, matches, back } = unavailable;
  return (
    <Container
      as="main"
      id="main"
      className="pt-[24px] pb-[48px] md:pt-[40px] md:pb-[80px]"
      data-fo-chooser="unavailable"
    >
      <div className="grid max-w-[860px] gap-[14px]">
        <p className="eyebrow m-0">{t("shop.chosen.line", { country })}</p>
        <h1 className="display text-3xl-fluid m-0 leading-[1.04] tracking-[-0.015em]">
          {t("product.unavailable.line", { product, country })}
        </h1>
        {back === undefined ? null : (
          <p className="m-0">
            <a
              className="text-link hover:text-link-strong font-bold underline decoration-[1.5px] underline-offset-[5px]"
              href={back.href}
              data-fo-unavailable-back=""
            >
              {t("product.unavailable.back", {
                product,
                country: back.country,
              })}
            </a>
          </p>
        )}
      </div>
      {matches.length === 0 ? null : (
        <>
          <div className="border-rule mt-[26px] mb-[20px] flex flex-wrap items-end justify-between gap-x-[24px] gap-y-[12px] border-y py-[16px]">
            <p
              className="display md:text-md m-0 text-[19px] [font-variation-settings:var(--font-variation-display)]"
              data-fo-unavailable-count={matches.length}
            >
              {t("shop.toolbar.count", { count: matches.length })}
            </p>
            <GridProvenance
              cards={matches}
              className="text-xs"
              locale={locale}
            />
          </div>
          <ListingGrid
            cards={matches}
            country={country}
            headingLevel="h3"
            locale={locale}
            priority
            provenance="grid"
          />
        </>
      )}
    </Container>
  );
}

export function ChooserPage({
  view,
  carry = [],
  privacyHref,
}: ChooserPageProps): ReactElement {
  const t = useTranslations();
  const locale = localeCode(useLocale());
  const { state } = view;
  if (view.unavailable !== undefined) {
    return <UnavailableMain unavailable={view.unavailable} />;
  }
  const picker = (variant: "page" | "flat") => (
    <CountryPicker
      action={view.action}
      variant={variant}
      idPrefix="ch"
      label={t("home.picker.label")}
      searchLabel={t("home.picker.search")}
      submitLabel={t("home.picker.submit")}
      rememberLine={t("shop.choose.remember")}
      continueTo={
        view.remembered === undefined
          ? undefined
          : {
              code: view.remembered.code,
              name: view.remembered.name,
              label: t("shop.choose.continue", {
                country: view.remembered.name,
              }),
            }
      }
      chips={view.chips}
      datalist={view.datalist}
      hidden={carry}
      typed={state.kind === "noMatch" ? state.query : undefined}
    />
  );
  if (state.kind === "notLive" && view.notLive !== undefined) {
    return (
      <Container
        as="main"
        id="main"
        className="pt-[24px] pb-[48px] md:pt-[40px] md:pb-[80px]"
        data-fo-chooser={state.kind}
      >
        <NotLive
          country={view.notLive}
          outcome={state.waitlist}
          action={view.waitlistAction}
          privacyHref={privacyHref}
        />
        <div className="mt-[34px] max-w-[720px]">{picker("flat")}</div>
      </Container>
    );
  }
  return (
    <Container
      as="main"
      id="main"
      className="pt-[24px] pb-[48px] md:pt-[40px] md:pb-[80px]"
      data-fo-chooser={state.kind}
    >
      <div
        className={`grid max-w-[720px] ${state.kind === "noMatch" ? "gap-[18px]" : "gap-[22px]"}`}
      >
        {picker("page")}
        {state.kind === "noMatch" ? (
          <div
            role="status"
            className="rounded-field border-danger bg-blush text-ink grid gap-[6px] border-s-[4px] border-solid px-[16px] py-[14px] text-sm"
            data-fo-choose-no-match=""
          >
            <b>{t("shop.choose.noMatch", { query: state.query })}</b>
            {view.closest.length === 0 ? null : (
              <span>
                {t.rich("shop.choose.closest", {
                  countries: () => linkedList(view.closest, locale),
                })}
              </span>
            )}
          </div>
        ) : null}
      </div>
      {view.regions.length === 0 ? null : (
        <section
          aria-labelledby="ch-all"
          className="mt-[28px]"
          data-fo-choose-all=""
        >
          <h2 id="ch-all" className="eyebrow mb-[8px]">
            {t("shop.choose.all")}
          </h2>
          <div className="grid grid-cols-1 gap-[20px] md:grid-cols-3 md:gap-[32px]">
            {view.regions.map((region) => (
              <div key={region.region}>
                <h3 className="text-ink-3 mb-[4px] block text-xs font-bold tracking-[0.12em] uppercase">
                  {registryLabel(t, region.headingKey)}
                </h3>
                <ul className="m-0 grid list-none gap-[2px] p-0">
                  {region.countries.map((country) => (
                    <li key={country.code}>
                      <a
                        className="border-rule text-ink text-ui flex min-h-(--target-min) items-center border-b border-solid no-underline"
                        href={country.href}
                        rel={CHOOSER_LINK_REL}
                        data-fo-choose-country={country.code}
                      >
                        {country.name}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </Container>
  );
}
