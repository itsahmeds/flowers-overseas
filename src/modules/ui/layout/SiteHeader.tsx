/**
 * `SiteHeader` — the v2 chrome's notice bar and header (spec 004 §14 A20, A21; AC-7, AC-8, AC-14;
 * TASK-176, after TASK-048 and TASK-173).
 *
 * It reproduces `docs/design/wireframes/chrome-desktop.dc.html` and `chrome-mobile.dc.html`:
 *
 *  1. **the notice bar** — `NoticeBar` (TASK-175's primitive), round 2 (TASK-232): no lead (the
 *     chrome annotation: round 2 removed "A note from us:"), the cutoff once dates open, "Prices
 *     include delivery and VAT" (not on the home; the route decides) and, after the leaf mark,
 *     "Fresh-flower promise" in sunflower on the desktop artboard, the short cutoff centred on the
 *     mobile one once dates open (nothing before). At its inline end, desktop
 *     only: the help line as a WhatsApp link, spec 003's language switcher and the currency as text;
 *  2. **the header** — sticky, on paper (opaque: Tailwind inlines a literal colour into the 94 % mix, which AC-1 forbids), a rule below: the logo (the `Mark` and
 *     the outlined `Wordmark`, A21 clause 3) linked to the locale home, the eight category links
 *     (spec 008 §14 A14) and the "Send flowers" pill to the home's sentence (`#send`). Desktop
 *     draws them in one 82 px row; from `md` to `xl` the logo and the pill share a 64 px row and the
 *     same eight links sit below it as a horizontally scrolling row of 44 px chips;
 *  3. **the phone** (below `md`, spec 004 §14 A24 clause 3, AC-47; TASK-195) — the logo and the
 *     **Menu** only, 64 px plus the rule. No notice bar: `MenuSheet` holds the links, Send
 *     flowers, the switcher, the currency and the help line, as `chrome-mobile.dc.html` round 2
 *     draws them.
 *
 * **Every entry with no page is absent** (AC-14 as §14 A20 amends it; TASK-173). An entry is drawn
 * exactly when `./header-model.ts` resolves it to a URL; this file has no `published` branch, so a
 * go-live is a data flip in `src/config/site-links.ts`. No account cluster: it would be a control
 * that does nothing. **Search** (spec 045 §14 A-founder-2026-11-08a item 2, TASK-520): a visible
 * field on every page, one GET form (`./HeaderSearch.tsx`). From `md` it sits in the 64 px row
 * between the logo and the row's end, 240 to 480 px wide, and the six items keep their 48 px
 * second row at every width (the item-row fallback: the sticky header is 114 px from `md`); below
 * `md` the same form is a full-width 56 px row under the 64 px row, inside the sticky header
 * (122 px). The Menu keeps its own form. The phone's Menu opens something real (A24 clause 3 lifts
 * A20 clause 2's omission of it), and so does the Basket link since `/{locale}/basket` answers 200
 * (spec 010 §14 A-founder-2026-10-22 D10, item 13 "Spec 004"; TASK-349): an icon link at the end
 * of the row, beside the Menu on a phone, with a count slot the motion module fills after the LCP
 * paint.
 *
 * **A reserved box, the same before and after hydration** (AC-7). One Server Component and no
 * `<button>`; the Menu is a native disclosure, and its one island (`MotionIsland`, which adds `Esc` with
 * JavaScript on) renders nothing: the box the first paint shows is the final box, so the header's
 * CLS is 0. The notice
 * bar is a sibling that scrolls away and `<header role="banner" data-fo-header>` is the sticky part
 * (§14 A4's addendum, mechanism iii). `HEADER_STICKY_HEIGHTS` carries the banner's two heights as
 * data for the e2e assertion.
 *
 * **The currency is text** (AC-8): the locale's `currencyDefault` with a localised `aria-label`,
 * identical for every visitor; it reads and writes no cookie.
 *
 * **Logical CSS only**, so `/ar-XB` mirrors with no override; every colour is a token utility.
 *
 * **The loading bloom** (spec 004 §14 A24 clause 9, motion 1; TASK-194). The header mounts the
 * motion module (`MotionIsland`, which renders nothing) and carries the 2 px poppy bar at its foot,
 * `data-fo-nav-bar`: absolutely placed, transparent and unscaled at rest, so it takes no space and
 * the server's HTML shows no loader. Only `<html data-fo-nav="pending">`, which the module sets
 * when a navigation has not painted after 150 ms, plays the bar and the logo's bloom.
 */
import { useTranslations } from "next-intl";
import type { ReactElement, ReactNode } from "react";

import { BASKET_MAX_LINES } from "../../../config/basket.ts";
import { COMPANY, whatsappHref } from "../../../config/company.ts";
import { BASKET_LINK_REL } from "../../../config/site-links.ts";
import { anyDeliveryDatesOpen } from "../../../config/countries.ts";
import {
  type LocaleCode,
  isLocaleCode,
  xDefaultLocale,
} from "../../../config/locales.ts";
import { MEGA_MENU_NAV_LABEL_KEY } from "../../../config/mega-menu.ts";
import { LocaleSwitcher, formatNumber, localePath } from "../../i18n/index.ts";
import { BasketCountBadge } from "../basket/BasketCountBadge.tsx";
import { AfterPaint } from "../deferred/AfterPaint.tsx";
import { MotionLoader } from "../deferred/MotionLoader.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Mark } from "../icons/Mark.tsx";
import { Wordmark } from "../icons/Wordmark.tsx";
import { NoticeBar } from "../primitives/NoticeBar.tsx";
import { PAGE_FRAME } from "../primitives/layout.tsx";
import { HeaderSearchField, HeaderSearchForm } from "./HeaderSearch.tsx";
import { MegaMenuAccordions, MegaMenuNav } from "./MegaMenu.tsx";
import { MenuSheet } from "./MenuSheet.tsx";
import {
  type HeaderSelectorModel,
  SendingToSelector,
} from "./SendingToSelector.tsx";
import {
  headerAccountHref,
  headerAccountItems,
  headerBasketHref,
  headerCurrencyCode,
  headerEndClusterItems,
  headerSearchForm,
} from "./header-model.ts";
import { SUGGEST_QUERY_MARK } from "../search/suggest-mark.ts";
import type { MegaMenuModel } from "./mega-model.ts";

/** No menu: a header with no route behind it draws none rather than a wrong one. */
const EMPTY_MEGA_MENU: MegaMenuModel = { context: null, panels: [] };

/**
 * The masthead's columns (spec 045 §14 A-founder-2026-11-08a item 2, `chrome-*.dc.html` 2026-11-08
 * sections). Below `md`: the logo's flexible column, then the Basket where drawn and the Menu; the
 * search field spans the second row. From `md`, at every width: the logo, the field (240 to
 * 480 px), the free space, the row's end and the Basket; the six items span the second row.
 * Literal class names, so Tailwind compiles each.
 */
const MASTHEAD_COLUMNS = {
  basket:
    "grid-cols-[minmax(0,1fr)_auto_auto] md:grid-cols-[auto_minmax(240px,480px)_minmax(0,1fr)_auto_auto]",
  none: "grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[auto_minmax(240px,480px)_minmax(0,1fr)_auto_auto]",
} as const;

/**
 * next-intl's translator, deliberately **unnamespaced**: the registries carry fully-qualified keys
 * (`nav.category.roses`), and `pnpm i18n:check`'s usage scan reads the qualified literal.
 */
type Translator = ReturnType<typeof useTranslations>;
/**
 * A loose call signature for registry keys: the catalogue's full key union tips `tsc` into
 * `TS2589` (TASK-052). `tests/unit/ui-site-header.test.tsx` resolves every registry key against
 * the real catalogue, which is the check the union would have made.
 */
type LabelTranslator = (key: string) => string;

function registryLabel(t: Translator, key: string): string {
  return (t as unknown as LabelTranslator)(key);
}

/**
 * The artboards' `.wrap`: the 20 px / 56 px gutter, and the 1 328 px frame centred on a screen
 * wider than the 1 440 px artboard (so at 1 440 px the content starts 56 px in, as drawn). It is
 * `PAGE_FRAME`, the frame every page's `Container` uses (spec 004 §14 A23 clause 2), so the header
 * and the page cannot drift apart.
 */
export const CHROME_WRAP = PAGE_FRAME;

/*
 * The desktop artboard's one-row header applies from `xl` (1 280 px), written as literal `xl:`
 * classes (Tailwind compiles only the class names it can read). Below it the mobile artboard's two
 * rows apply: the eight links, the logo and the pill need ~1 170 px in English and more in German.
 * Named breakpoints only: the arbitrary `min-[…]:` variant once compiled this project's stylesheet
 * down to its base layer with no error (pinned by the unit test).
 */

/**
 * A decorative `·` or `|` between two claims or controls. `data-fo-sep` lets the notice line hide
 * one that would open the line (see the claims span below).
 */
function Separator({ glyph }: { readonly glyph: "·" | "|" }): ReactElement {
  return (
    <span aria-hidden="true" className="opacity-45" data-fo-sep>
      {glyph}
    </span>
  );
}

export interface SiteHeaderProps {
  /** The locale of the document the header is rendered on; it drives every URL and the currency. */
  readonly locale: string;
  /**
   * The mega menu as this route draws it (spec 004 §14 A-founder-2026-10-24a item 5; TASK-383):
   * `megaMenuModel(locale, iso2 | null)` from the catalogue, composed by the `@header` slot in
   * `app/` because `src/modules/ui` may not read the catalogue. Absent → no menu (a unit render,
   * the gallery), never a stale one.
   */
  readonly megaMenu?: MegaMenuModel;
  /**
   * The "Sending to" selector as this route draws it (spec 004 §14 A-founder-2026-10-24a item 5;
   * TASK-384): `headerSelectorModel()` from the catalogue, composed by the `@header` slot like the
   * menu. Absent → no selector.
   */
  readonly selector?: HeaderSelectorModel | undefined;
  /**
   * The notice bar's "Prices include delivery and VAT" claim, decided **by the route** (founder,
   * 2026-10-04: "Every price includes VAT and delivery. dont write this on home"). The `@header`
   * parallel-route slot that renders this header passes `<NoticePriceClaim />` on every page and
   * nothing on the locale home (`src/app/[locale]/route-header.tsx`; TASK-288). Price-indication
   * law (e.g. Germany's PAngV) wants the statement beside prices, so it stays on the shop,
   * listing and product pages. Defaults to the claim, so a header with no route behind it (the
   * gallery, a unit render) shows the full notice.
   */
  readonly priceClaim?: ReactNode;
  /**
   * The language links, decided **by the route** like `priceClaim` (spec 003 §2 L79, §5.3; spec
   * 004 §14 A24 AC-47; TASK-233). The `@header` slot passes the same links the `@switcher` slot
   * draws in the footer: this page's own path in each locale that has it, and the locale home
   * elsewhere. The same
   * node is drawn in the utility strip and in the phone menu. Defaults to the switcher's locale
   * homes, for a header with no route behind it (the gallery, a unit render).
   */
  readonly switcher?: ReactNode;
  /**
   * This document is the basket page: its Basket link carries `aria-current="page"` (the
   * `chrome-*` "Basket current" state). Decided by the route, like the price claim.
   */
  readonly basketCurrent?: boolean;
  /**
   * The buyer account is on for this locale (spec 018 §14 C.13, AC-34; TASK-555): the route
   * header reads the `account.open` flag and the header then draws the Account icon link before
   * the Basket from `md`, and as the Menu's first link below it. Off (the default, and wherever
   * there is no database) the link is absent. The same for every visitor: no session is read.
   */
  readonly accountOn?: boolean;
  /**
   * The results page's words and destination (spec 045 AC-43): its header field holds the query
   * as `value` and the resolved `to`. Decided by the route; absent on every prebuilt page, whose
   * field has no `value` and whose `to` is the URL's destination.
   */
  readonly searchValue?: {
    readonly q: string;
    readonly to: string | undefined;
  };
}

/**
 * The header's Basket link (spec 010 §14 A-founder-2026-10-22 D10; `chrome-desktop.dc.html`
 * `.hx-i`): a 44 px round icon target, ink on paper, a paper-3 wash on hover, an inset ink ring when
 * it is the current page.
 */
const BASKET_LINK =
  "text-ink hover:bg-paper-3 relative inline-grid size-(--target-min) place-items-center rounded-full no-underline focus-visible:outline-[2.5px] focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-focus aria-[current=page]:shadow-[inset_0_0_0_1.5px_var(--color-ink)]";

/**
 * Every state the count can take, for `../basket/basket-count.ts`: index 0 the empty link
 * (`nav.basket`, no figure), index n the figure n through `Intl` and the `nav.basketCount` plural,
 * up to `BASKET_MAX_LINES`. Resolved here on the server, the same for every visitor, so the island
 * carries no catalogue and no formatter.
 */
export function basketCountStates(
  locale: string,
  empty: string,
  named: (count: number) => string,
): readonly (readonly [string, string])[] {
  const code: LocaleCode = isLocaleCode(locale) ? locale : xDefaultLocale;
  return [
    ["", empty],
    ...Array.from(
      { length: BASKET_MAX_LINES },
      (_, index) => [formatNumber(index + 1, code), named(index + 1)] as const,
    ),
  ];
}

/**
 * The price claim as the notice bar prints it: `·` and "Prices include delivery and VAT". The
 * `@header` slot passes it on every page; the home renders nothing in its place.
 */
export function NoticePriceClaim(): ReactElement {
  const t = useTranslations("nav");
  return (
    <span data-fo-price-claim>
      {" "}
      <Separator glyph="·" /> {t("utility.pricesInclude")}
    </span>
  );
}

export function SiteHeader({
  locale,
  megaMenu = EMPTY_MEGA_MENU,
  selector,
  priceClaim = <NoticePriceClaim />,
  switcher = <LocaleSwitcher locale={locale} />,
  basketCurrent = false,
  accountOn = false,
  searchValue,
}: SiteHeaderProps): ReactElement {
  const t = useTranslations();
  // Namespace-bound for the one key with an ICU argument (`{currency}`).
  const nav = useTranslations("nav");

  const home = localePath(locale, "home");
  const currency = headerCurrencyCode(locale);
  // The category row, then whatever the registry publishes after it (account, for florists): each
  // is an entry with a page, or it is not an item at all.
  const endItems = [
    ...headerEndClusterItems(locale),
    ...headerAccountItems(locale),
  ];
  // The Basket link, once `/{locale}/basket` is published (spec 010 D10). Below `md` it sits
  // between the logo and the Menu; from `md` after "Send flowers".
  const basketHref = headerBasketHref(locale);
  const basket = basketHref !== undefined;
  // The Account link (spec 018 §14 C.13; TASK-555): from `md` an icon at the row's end, before the
  // Basket; below `md` the Menu's first link (`chrome-*.dc.html`, "Basket and Account").
  const accountHref = headerAccountHref(locale, accountOn);
  const accountLabel = t("nav.account.link");
  // The search (spec 045 §14 A-founder-2026-11-08a items 1 and 2; TASK-520): always the search
  // path; the destination is the mega menu's context, the URL's country with a shop (spec 043 §2
  // A's rule), or on the results page the `to` it searched. Never a cookie or a header.
  const destination =
    searchValue === undefined ? megaMenu.context : (searchValue.to ?? null);
  const searchForm = headerSearchForm(locale, destination);
  const searchLabels = {
    label: t("nav.search.label"),
    submit: t("nav.search.submit"),
  };
  // Whole keys, so `pnpm i18n:check`'s usage scan reads each one (TASK-521).
  const suggestLabels = {
    kinds: {
      product: registryLabel(t, "search.suggest.kind.product"),
      occasion: registryLabel(t, "search.suggest.kind.occasion"),
      category: registryLabel(t, "search.suggest.kind.category"),
      destination: registryLabel(t, "search.suggest.kind.destination"),
      page: registryLabel(t, "search.suggest.kind.page"),
    },
    counts: Array.from({ length: 7 }, (_, count) =>
      t("search.suggest.count", { count }),
    ),
    all: t("search.suggest.all", { query: SUGGEST_QUERY_MARK }),
    list: searchLabels.label,
  };
  // The selector's strings (AC-93): in context the URL's country, else the choose line.
  const selectorLabels =
    selector === undefined
      ? undefined
      : {
          summary:
            selector.country === null
              ? t("nav.sendingToChoose")
              : t("nav.sendingTo", { country: selector.country.name }),
          picker: t("home.picker.label"),
          search: t("home.picker.search"),
          submit: t("home.picker.submit"),
          remember: t("shop.choose.remember"),
        };
  const { contact, tradingName } = COMPANY;
  /** A19's single chrome predicate: may this document assert a delivery date at all? */
  const datesOpen = anyDeliveryDatesOpen();

  return (
    <>
      {/* 1. The notice bar: a plain, non-landmark sibling that scrolls away (§14 A4's addendum).
             `role="note"` is the artboards' semantics for it. */}
      {/* Below `md` there is no strip at all (§14 A24 clause 3, AC-47): the languages, the
          currency and the help line are in the Menu there. `display: none`, so it holds no box
          and no accessibility node on a phone. */}
      <div
        className="max-md:hidden"
        data-fo-header-band="utility"
        data-fo-utility
        role="note"
      >
        {/* Two adjustments from the wrapper, so the primitive stays TASK-175's: the frame is the
            chrome's (content 56 px in at 1 440 px, like the header below it), and below `lg` the
            utilities are a **second centred row** instead of hidden. Spec 004 §14 A4 binds over
            the mobile artboard (coordinator ruling, 2026-10-04): the language switcher and the
            currency must be reachable at 390 px. Side by side at 768 px their links left the
            claims ~100 px and the bar ran to 233 px (measured), hence a row of their own. */}
        <NoticeBar
          className="[&>div]:max-w-[calc(var(--container-page)+2*var(--gutter))] max-lg:[&>div]:flex-col max-lg:[&>div]:gap-0 max-lg:[&>div>div]:flex max-lg:[&>div>div]:flex-wrap max-lg:[&>div>div]:justify-center max-lg:[&>div>div]:gap-x-[12px] max-lg:[&>div>div]:gap-y-0"
          utilities={
            <>
              {/* The help channel: one number, opening WhatsApp from the E.164 form in `company.ts`. From
                  `lg` only: on a phone the row holds the languages and the currency, and the
                  number is the footer's Help & WhatsApp column. */}
              {/* The span carries the breakpoint: `NoticeBar` sets `inline-flex` on every link
                  from its own wrapper, which outranks a class on the link. */}
              <span className="max-lg:hidden">
                <a href={whatsappHref(contact)}>
                  {t("company.support.label")} {contact.phoneDisplay}
                </a>
              </span>
              <span className="max-lg:hidden">
                <Separator glyph="|" />
              </span>
              {/* Spec 003's switcher, mounted rather than restyled (AC-7, spec 003 AC-3): its
                  row layout, the 44 px target (44 wide too, its label centred, so "Polski" is
                  not a 32 px box: spec 043 §14 A-orchestrator-2026-12-10n; TASK-628), the bold
                  current entry and the small "Beta" are applied from this wrapper. "Beta" is `--text-xs`, the 13 px floor (spec 004
                  AC-43), so below `lg` the list wraps rather than running past the bar's
                  gutters at 320 px (WCAG 1.4.10; `tests/e2e/header.spec.ts`). */}
              <div
                className="[&_[aria-current]]:font-bold [&_[data-beta]]:ms-0 [&_[data-beta]]:text-xs [&_[data-beta]]:tracking-[0.08em] [&_[data-beta]]:uppercase [&_[data-beta]]:opacity-80 [&_a]:min-w-(--target-min) [&_a]:justify-center [&_li]:inline-flex [&_li]:items-center [&_li]:gap-[4px] lg:[&_li]:gap-[6px] [&_ul]:m-0 [&_ul]:flex [&_ul]:list-none [&_ul]:items-center [&_ul]:gap-[10px] [&_ul]:p-0 max-lg:[&_ul]:flex-wrap max-lg:[&_ul]:justify-center lg:[&_ul]:gap-[14px]"
                data-fo-header-switcher
              >
                {switcher}
              </div>
              <span
                aria-label={nav("currency.label", { currency })}
                data-fo-header-currency
              >
                {currency}
              </span>
            </>
          }
        >
          {/* Round 2 (TASK-232; `chrome-desktop.dc.html` `.notice`): no lead, the claims on the
              desktop artboard and one short sentence on the mobile one. The cutoff is gated (spec
              004 §14 A19): it prints once a destination takes delivery dates, and until then
              nothing takes its place (spec 004 §14 A23 clause 12 removed the dates-pending line),
              so the mobile row is empty and the desktop claims open at the price claim, or at the
              promise on the home, whose slot is empty. Whichever claim opens the line drops its
              leading `·`. The promise is the bar's `<strong>`: sunflower and bold after the leaf
              mark, plain text until spec 041 publishes the guarantee page (A20). */}
          {datesOpen ? (
            <span className="md:hidden">{t("nav.utility.cutoffShort")}</span>
          ) : null}
          <span
            className={
              datesOpen
                ? "hidden md:inline"
                : "hidden md:inline [&>:first-child>[data-fo-sep]]:hidden [&>[data-fo-sep]:first-child]:hidden"
            }
            data-fo-notice-claims
          >
            {datesOpen ? t("nav.utility.cutoff") : null}
            {priceClaim} <Separator glyph="·" />{" "}
            <strong className="whitespace-nowrap" data-fo-notice-promise>
              <Icon
                name="leaf"
                size={16}
                className="me-[6px] inline-block align-[-3px]"
              />
              {t("nav.utility.guarantee")}
            </strong>
          </span>
        </NoticeBar>
      </div>

      {/* 2. The sticky part and the `banner` landmark. */}
      <header
        className="border-rule bg-surface layer-header sticky top-0 border-b"
        data-fo-header
        role="banner"
      >
        <span
          aria-hidden="true"
          className="bg-accent pointer-events-none absolute start-0 end-0 top-full h-[2px] opacity-0"
          data-fo-nav-bar
        />
        {/* The motions and the Menu's `Esc`, after the LCP paint (spec 004 §14
            A-founder-2026-10-15b, `../deferred/deferredSet.ts`). */}
        <AfterPaint island="motions" on="paint">
          <MotionLoader />
        </AfterPaint>
        <div
          className={`grid ${MASTHEAD_COLUMNS[basket ? "basket" : "none"]} grid-rows-[64px_auto] items-center gap-x-(--space-sm2) md:gap-x-[16px] ${CHROME_WRAP}`}
          data-fo-header-band="masthead"
        >
          {/* The logo: the mark and the outlined wordmark; the wordmark's name (the trading name)
              names the link. The 2026-11-08 boards: 28 and 19 px on a phone; from 768 to 1023 the
              34 px mark alone (the wordmark stays the link's name, visually hidden), so the field
              keeps its 240 px; 28 and 19 px from 1024; 34 and 22 px from 1280. */}
          <a
            className="text-logo-ink col-start-1 row-start-1 inline-flex min-h-(--target-min) max-w-full min-w-0 items-center gap-[10px] justify-self-start"
            data-fo-header-logo
            href={home}
          >
            <Mark className="h-[28px] w-[28px] flex-none md:h-[34px] md:w-[34px] lg:h-[28px] lg:w-[28px] xl:h-[34px] xl:w-[34px]" />
            {/* `min-w-0`: on a phone narrower than the artboard the wordmark scales down inside
                its column rather than running under the Menu (it keeps its aspect ratio). */}
            <Wordmark
              className="h-[19px] min-w-0 shrink md:max-lg:sr-only xl:h-[22px]"
              label={tradingName}
            />
          </a>

          {/* The search field (spec 045 §14 A-founder-2026-11-08a item 2; TASK-520): one form.
              Below `md` a full-width 56 px row under the 64 px row, its 1 px rule above, inside the
              sticky header; from `md` in the 64 px row after the logo, 240 to 480 px. */}
          {searchForm === undefined ? null : (
            <HeaderSearchField
              className="border-rule col-span-full row-start-2 -mx-(--gutter-s) flex min-h-[57px] items-center border-t px-(--gutter-s) py-[6px] md:col-span-1 md:col-start-2 md:row-start-1 md:mx-0 md:block md:min-h-0 md:border-t-0 md:p-0"
              form={searchForm}
              label={searchLabels.label}
              locale={locale}
              submit={searchLabels.submit}
              suggest={suggestLabels}
              {...(searchValue === undefined ? {} : { value: searchValue.q })}
            />
          )}

          {/* The "Sending to" selector (spec 004 §14 A-founder-2026-10-24a item 5; TASK-384): from
              `md` in the 64 px row's free column, at its end, before account and basket (the
              2026-11-08 boards' `.sx-r1 .cm-seld`); below `md` it is the Menu's first line. */}
          {selector === undefined || selectorLabels === undefined ? null : (
            <div className="col-start-3 row-start-1 justify-self-end max-md:hidden">
              <SendingToSelector
                labels={selectorLabels}
                model={selector}
                placement="bar"
              />
            </div>
          )}

          {/* The row's end: account and the rest once their pages are published (A20: an entry
              with no page is absent). */}
          {endItems.length === 0 && accountHref === undefined ? null : (
            <ul
              className="row-start-1 m-0 flex list-none items-center gap-[18px] p-0 max-md:hidden md:col-start-4"
              data-fo-header-end=""
            >
              {endItems.map((item) => (
                <li key={item.id}>
                  <a
                    className="text-ink-muted hover:text-ink inline-flex min-h-(--target-min) items-center text-sm"
                    data-fo-header-item={item.id}
                    href={item.href}
                  >
                    {registryLabel(t, item.labelKey)}
                  </a>
                </li>
              ))}
              {/* The Account icon (spec 018 §14 C.13, Q23): a plain link, crawlable and `noindex`
                  at its target, so no `rel`; 44 px, named by `nav.account.link`. */}
              {accountHref === undefined ? null : (
                <li>
                  <a
                    className={BASKET_LINK}
                    data-fo-header-item="account"
                    href={accountHref}
                  >
                    <Icon name="user" size={24} strokeWidth={1.8} />
                    <span className="sr-only">{accountLabel}</span>
                  </a>
                </li>
              )}
            </ul>
          )}

          {/* The Basket link (spec 010 §14 A-founder-2026-10-22 D10, AC-70): the same static
              HTML for every visitor, `rel="nofollow"` (the page is `noindex` and disallowed in
              robots), its name `nav.basket` and an empty badge slot of a fixed 20 x 20 px. The
              motion module, after the LCP paint, reads `fo_basket` and writes the figure and the
              `nav.basketCount` name from `data-fo-basket` (`../basket/basket-count.ts`). Below
              `md` it sits between the logo and the Menu (spec 010 §13 Q26); from `md` it ends
              the row, after the selector, search and account (the mega menu board's row). */}
          {basketHref === undefined ? null : (
            <a
              aria-current={basketCurrent ? "page" : undefined}
              className={`${BASKET_LINK} col-start-2 row-start-1 justify-self-end md:col-start-5`}
              data-fo-basket={JSON.stringify(
                basketCountStates(locale, t("nav.basket"), (count) =>
                  nav("basketCount", { count }),
                ),
              )}
              data-fo-header-item="basket"
              href={basketHref}
              rel={BASKET_LINK_REL}
            >
              <Icon name="basket" size={24} strokeWidth={1.8} />
              <BasketCountBadge name={t("nav.basket")} />
            </a>
          )}

          {/* The six mega menu items (spec 004 §14 A-founder-2026-10-24a item 5): from `md`, at
              every width, on a second 48 px row under a rule, which does not scroll (spec 045 §14
              A-founder-2026-11-08a item 2's fallback); below `md` in the Menu. The panels hang
              from the header, the sticky frame, so opening one moves nothing below it (AC-102).
              After the first row's controls in the source, so Tab follows the 2026-11-08 boards'
              focus order: logo, field, Search, selector, account, basket, then the six items
              (`chrome-desktop.dc.html`; TASK-602). The grid places the row by its classes. */}
          <MegaMenuNav
            className="border-rule col-span-full row-start-2 -mx-(--gutter-s) flex min-h-[48px] items-center border-t px-[calc(var(--gutter)-11px)] max-md:hidden md:-mx-(--gutter)"
            locale={locale}
            model={megaMenu}
            navLabel={registryLabel(t, MEGA_MENU_NAV_LABEL_KEY)}
          />

          {/* Below `md`: the Menu, the header's last control (§14 A24 clause 3). It holds the
              selector (TASK-384), the six items as accordions with the desktop panels' entries,
              the switcher, the currency and the help line; from `md` up it is `display: none`. */}
          <MenuSheet
            className={`${basket ? "col-start-3" : "col-start-2"} row-start-1 justify-self-end md:hidden ${basket ? "[&>summary]:gap-[8px] [&>summary]:px-[12px]" : ""}`}
            currency={{
              code: currency,
              label: nav("currency.label", { currency }),
            }}
            help={{
              href: whatsappHref(contact),
              label: `${t("company.support.label")} ${contact.phoneDisplay}`,
            }}
            label={t("nav.menu.label")}
            // "Close", reused (spec 004 §14 A-founder-2026-10-19c clause 3; no new key). Not `consent.close`:
            // consent copy stays English on `de` and `pl` until a person writes it (QA-11).
            closeLabel={t("languagePopup.close")}
            links={[
              ...(accountHref === undefined
                ? []
                : [{ id: "account", href: accountHref, label: accountLabel }]),
              ...endItems.map((item) => ({
                id: item.id,
                href: item.href,
                label: registryLabel(t, item.labelKey),
              })),
            ]}
            menu={<MegaMenuAccordions locale={locale} model={megaMenu} />}
            {...(selector === undefined || selectorLabels === undefined
              ? {}
              : {
                  selector: (
                    <SendingToSelector
                      labels={selectorLabels}
                      model={selector}
                      placement="sheet"
                    />
                  ),
                })}
            {...(searchForm === undefined
              ? {}
              : {
                  search: (
                    <HeaderSearchForm
                      form={searchForm}
                      idPrefix="menu-search"
                      label={searchLabels.label}
                      submit={searchLabels.submit}
                    />
                  ),
                })}
            navLabel={registryLabel(t, MEGA_MENU_NAV_LABEL_KEY)}
            switcher={switcher}
          />
        </div>
      </header>
    </>
  );
}
