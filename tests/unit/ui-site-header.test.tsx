/**
 * `SiteHeader`'s contracts (spec 004 §5.3, AC-7, AC-8, AC-14; TASK-048), rendered with
 * `react-dom/server` against the **real** `messages/*.json` through the same provider the
 * document layout uses — the pattern `tests/unit/i18n-suggestion-banner.test.tsx` established, so
 * the asserted copy is the shipped copy and the `{count}`/`{currency}` arguments are exercised
 * rather than assumed.
 *
 * What is here and not in `tests/e2e/header.spec.ts`: every property that is a fact about the
 * markup — the currency projection, AC-14 as spec 004 §14 A20 amends it in **both** directions
 * (every target with a page is a link to it; every target without one has **no element at all**,
 * not text that looks like a control; TASK-173), the reserved-height numbers, logical CSS and no
 * raw colour. Layout, stickiness, the pre/post-hydration box, CLS and the four locales in a
 * browser are the e2e file's.
 *
 * The mega menu is `megaMenuModel()`'s, built here exactly as the `@header` slot builds it (with a
 * fixed clock), so the unit render and the served header draw the same entries; its hrefs are
 * pinned per locale and country by `tests/unit/catalog-mega-menu.test.ts` (TASK-383).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NextIntlClientProvider, createTranslator } from "next-intl";

import { COMPANY } from "../../src/config/company.ts";
import {
  CATEGORY_ROW_LINK_IDS,
  MASTHEAD_LINK_IDS,
  SEARCH_LINK_ID,
  SITE_LINKS,
  type SiteLinkId,
  isPublished,
  linkLabelKey,
  siteLink,
} from "../../src/config/site-links.ts";
import { headerSelectorModel, megaMenuModel } from "../../src/modules/catalog";
import { loadMessages, localePath } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import {
  HEADER_BAND_HEIGHTS,
  HEADER_STICKY_HEIGHTS,
  headerAccountHref,
  headerAccountItems,
  headerCurrencyCode,
  headerEndClusterItems,
  headerSearchHref,
} from "../../src/modules/ui/layout/header-model.ts";
import {
  type MegaMenuModel,
  panelEntries,
} from "../../src/modules/ui/layout/mega-model.ts";
import { SiteFooter } from "../../src/modules/ui/layout/SiteFooter.tsx";
import { dayCountIn } from "../support/day-count.ts";
import { withAppliedUtilities } from "./support/applied-utilities.ts";
import { SiteHeader } from "../../src/modules/ui/layout/SiteHeader.tsx";

const LOCALES = ["en", "en-gb", "de", "pl"] as const;
/** The locales the switcher offers: all four since TASK-636 showed `de` and `pl`. */
const SHOWN: readonly string[] = ["en", "en-gb", "de", "pl"];

/** Every site-link id the header draws, typed so `siteLink()` needs no cast. */
const headerLinkIds: readonly SiteLinkId[] = [
  ...MASTHEAD_LINK_IDS,
  ...CATEGORY_ROW_LINK_IDS,
  SEARCH_LINK_ID,
];

/** The mega menu each locale's header draws out of context, built once with a fixed clock. */
const MENUS: Record<string, MegaMenuModel> = Object.fromEntries(
  await Promise.all(
    LOCALES.map(
      async (locale) =>
        [
          locale,
          await megaMenuModel(locale, null, {
            now: new Date("2026-10-25T09:00:00Z"),
          }),
        ] as const,
    ),
  ),
);

/** The namespaces the header and its menu read. */
const HEADER_NAMESPACES = [
  "nav",
  "languagePopup",
  "company",
  "a11y",
  "common",
  "catalog",
  "shop",
  "destinations",
  "media",
] as const;

function render(
  locale: string,
  megaMenu: MegaMenuModel | undefined = MENUS[locale],
): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, [...HEADER_NAMESPACES])}
      timeZone="UTC"
    >
      <SiteHeader
        locale={locale}
        {...(megaMenu === undefined ? {} : { megaMenu })}
      />
    </NextIntlClientProvider>,
  );
}

/** The footer, with every namespace it reads (`MESSAGE_NAMESPACES`), for the N-day sweep. */
function renderFooter(locale: string): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, MESSAGE_NAMESPACES)}
      timeZone="UTC"
    >
      <SiteFooter locale={locale} />
    </NextIntlClientProvider>,
  );
}

/** Markup to the text a reader sees: tags out, entities for the spaces back. */
function textOf(markup: string): string {
  return markup
    .replaceAll(/<[^>]+>/g, " ")
    .replaceAll("&nbsp;", " ")
    .replaceAll("&#x27;", "'");
}

/** The exact de/pl price claims (carry-forward a). */
const EXACT_CLAIM = {
  de: "Preise inkl. MwSt. und Versand",
  pl: "Ceny zawierają dostawę i VAT",
} as const;

/**
 * The header without its phone Menu (spec 004 §14 A24 clause 3; TASK-195): the strip, the row and
 * the pill that draw the chrome from `md` up. The Menu repeats their links below `md`, and
 * `tests/unit/ui-phone-chrome.test.tsx` asserts it on its own.
 */
function withoutMenu(html: string): string {
  const start = html.search(/<details[^>]*\sdata-fo-menu=""/u);
  if (start === -1) throw new Error("the header drew no Menu");
  // The Menu nests the six accordions, so its own `</details>` is found by depth, not by the
  // first close tag.
  const tags = /<details\b|<\/details>/gu;
  tags.lastIndex = start;
  let depth = 0;
  for (let match = tags.exec(html); match !== null; match = tags.exec(html)) {
    depth += match[0] === "</details>" ? -1 : 1;
    if (depth === 0) {
      return html.slice(0, start) + html.slice(match.index + match[0].length);
    }
  }
  throw new Error("the Menu's <details> never closes");
}

/** The header without the mega menu's row (its own text is scanned entry by entry). */
function withoutMega(html: string): string {
  const start = html.search(/<nav[^>]*data-fo-mega-context=/u);
  if (start === -1) return html;
  const end = html.indexOf("</nav>", start);
  // The row holds no nested `<nav>`, so its first close tag is its own.
  return html.slice(0, start) + html.slice(end + "</nav>".length);
}

/** The opening tag of every element carrying `data-fo-header-item`, with its id. */
function headerItems(html: string): { id: string; tag: string }[] {
  return [
    ...html.matchAll(/<(\w+)\s[^>]*data-fo-header-item="([^"]*)"[^>]*>/g),
  ].map((match) => ({ id: match[2] ?? "", tag: match[0] }));
}

/** Every header link id that has no page today, so the header may draw nothing for it. */
const UNPUBLISHED_HEADER_IDS: readonly SiteLinkId[] = SITE_LINKS.filter(
  (link) => link.surfaces.includes("header") && !isPublished(link.id),
).map((link) => link.id);

/**
 * The whole opening tag that surrounds `index` — the element an attribute belongs to, so an
 * assertion about "the strip" or "the banner" reads that element's own class list rather than the
 * document's.
 */
function tagAt(html: string, index: number): string {
  const start = html.lastIndexOf("<", index);
  return html.slice(start, html.indexOf(">", index) + 1);
}

/** Every `href` in the rendered header, in document order. */
function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1] ?? "");
}

describe("headerCurrencyCode (AC-8)", () => {
  it("prints the locale's default currency, from the registry and nothing else", () => {
    expect(LOCALES.map(headerCurrencyCode)).toEqual([
      "EUR",
      "GBP",
      "EUR",
      "PLN",
    ]);
  });

  it("falls back to the x-default locale rather than throwing on an unknown code", () => {
    // A header is not the place to fail a document: `routableLocale()` has already refused the
    // code at the routing layer (spec 003 AC-8), so this is the defensive second line.
    expect(headerCurrencyCode("zz")).toBe("EUR");
  });
});

describe("the header's registry projections (AC-14, spec 004 §14 A20)", () => {
  it("projects no account item, the one end-cluster item, and search since it has a page (spec 045 AC-34)", () => {
    for (const locale of LOCALES) {
      expect(headerAccountItems(locale), locale).toEqual([]);
      // Spec 011 §12 (TASK-210): the for-florists landing exists in all four locales.
      expect(
        headerEndClusterItems(locale).map((item) => [item.id, item.href]),
        locale,
      ).toEqual([["for-florists", localePath(locale, "forFlorists")]]);
      expect(headerSearchHref(locale), locale).toBe(
        localePath(locale, "search"),
      );
    }
  });
});

/**
 * AC-14's *other* direction: flipping a registry flag turns an absent entry into navigation **with
 * no template edit**. The committed registry publishes no account or for-florists page, so the
 * flag is flipped in a mocked module, and the assertion is on the URL the header would emit.
 */
describe("a published registry entry becomes a link with no template edit (AC-14)", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.doUnmock("../../src/config/site-links.ts");
    vi.resetModules();
  });

  it("resolves a published site link through `localePath` and never through a template", async () => {
    const actual = await vi.importActual<
      typeof import("../../src/config/site-links.ts")
    >("../../src/config/site-links.ts");
    // `for-florists` is published since spec 011 (TASK-210); unpublishing it in the registry alone
    // takes the entry away, with no template edit, and the committed registry draws it.
    vi.doMock("../../src/config/site-links.ts", () => ({
      ...actual,
      isPublished: (id: SiteLinkId) =>
        id !== "for-florists" && actual.isPublished(id),
    }));
    const model = await import("../../src/modules/ui/layout/header-model.ts");

    expect(model.headerEndClusterItems("pl")).toEqual([]);
    expect(headerEndClusterItems("pl").map((item) => item.href)).toEqual([
      localePath("pl", "forFlorists"),
    ]);
  });
});

describe("the rendered header (AC-7, AC-14)", () => {
  it("is a `banner` landmark with a named category `navigation` and the search forms (spec 045 AC-1)", () => {
    const html = render("en");
    expect(html).toContain("<header");
    expect(html).toContain('aria-label="Categories"');
    // Since spec 045 (TASK-404) search has a page: one `search` form in the `md`-up panel and the
    // same form in the phone Menu; each holds its field and its button, so the landmark is a
    // promise the header keeps (§14 A4). One of the two is `display: none` at any width.
    expect([...html.matchAll(/role="search"/gu)]).toHaveLength(2);
  });

  it("links the lockup to the locale home, in every locale", () => {
    for (const locale of LOCALES) {
      expect(hrefs(render(locale))).toContain(localePath(locale, "home"));
    }
  });

  it("links exactly the mega menu's entries, and draws no element for any target without one", () => {
    for (const locale of LOCALES) {
      const html = withoutMenu(render(locale));
      const internal = hrefs(html).filter((href) => href.startsWith("/"));
      const external = hrefs(html).filter((href) => !href.startsWith("/"));
      const model = MENUS[locale];
      expect(model?.panels.length, locale).toBe(6);

      // Internal: the lockup, the switcher's sibling shown locales (all four since TASK-636; spec
      // 003 §14 A-founder-2026-10-14c), every link entry of the six panels and each featured card, the
      // Basket (spec 010 D10, TASK-349), `For florists` at the row's end (spec 011 AC-9, TASK-210),
      // and nothing else: no Send pill (Q-24d), no account item (A20), and since spec 045 §14
      // A-founder-2026-11-08a no search link (the field is a form; TASK-520).
      expect(internal.toSorted(), locale).toEqual(
        [
          localePath(locale, "home"),
          `/${locale}/basket`,
          localePath(locale, "forFlorists"),
          ...SHOWN.filter((other) => other !== locale).map((other) =>
            localePath(other, "home"),
          ),
          ...(model?.panels ?? []).flatMap((panel) => [
            ...panelEntries(panel).flatMap((entry) =>
              entry.kind === "facet" ? [] : [entry.href],
            ),
            ...(panel.featured === null ? [] : [panel.featured.href]),
          ]),
        ].toSorted(),
      );
      // External: the help line, opening WhatsApp on the one E.164 number in `company.ts`, with
      // no query and never `tel:` (spec 041 §14 A-founder-2026-10-14d, AC-34).
      expect(external).toEqual([
        `https://wa.me/${COMPANY.contact.phoneE164.slice(1)}`,
      ]);
      // The end cluster's one published item, `For florists` (spec 011 AC-9; TASK-210), and the
      // Basket icon link (spec 010 D10; TASK-349), each an `<a>` to its page.
      const items = headerItems(html);
      expect(
        items.map(({ id }) => id),
        locale,
      ).toEqual(["for-florists", "basket"]);
      for (const { id, tag } of items) {
        expect(tag, `${locale}/${id}`).toMatch(/^<a\s/);
      }
    }
  });

  it("draws nothing — no link, no text, no label — for a header target with no page", () => {
    const en = loadMessages("en", ["nav"]) as {
      nav: Record<string, unknown>;
    };
    expect(UNPUBLISHED_HEADER_IDS).toEqual(
      expect.arrayContaining(["sign-in", "my-orders"]),
    );
    expect(UNPUBLISHED_HEADER_IDS).not.toContain("for-florists");
    // Spec 045 publishes search (TASK-404).
    expect(UNPUBLISHED_HEADER_IDS).not.toContain("search");
    for (const locale of LOCALES) {
      const html = render(locale);
      for (const id of UNPUBLISHED_HEADER_IDS) {
        expect(html, `${locale}/${id}`).not.toContain(
          `data-fo-header-item="${id}"`,
        );
      }
    }
    // The words the founder read as dead controls are not in the document at all.
    const html = render("en");
    const account = en.nav.account as Record<string, string>;
    for (const word of [account.signIn, account.orders, "Basket ("]) {
      expect(word, "a message the check reads").toBeTruthy();
      expect(html, String(word)).not.toContain(String(word));
    }
  });

  it("prints the currency chip as text with a localised `aria-label` (AC-8)", () => {
    for (const locale of LOCALES) {
      const html = render(locale);
      const currency = headerCurrencyCode(locale);
      // The label is the locale's own `nav.currency.label` (de/pl are drafted, TASK-185).
      const label = createTranslator({
        locale,
        messages: loadMessages(locale, ["nav"]),
        namespace: "nav",
      })("currency.label", { currency });
      expect(label, locale).toContain(currency);
      expect(html).toContain("data-fo-header-currency");
      expect(html).toContain(`aria-label="${label}"`);
      expect(html).toContain(`>${currency}<`);
    }
  });

  it("draws the search controls and no glyph that opens nothing: every control is real (§14 A20, spec 045 AC-1)", () => {
    const html = render("en");
    // Search has a page (spec 045 §14 A-founder-2026-11-08a; TASK-520): the visible field and the
    // Menu's form, two GET forms, each with exactly its field and its button. No disclosure.
    expect([...html.matchAll(/data-fo-header-search=""/gu)]).toHaveLength(0);
    expect([...html.matchAll(/data-fo-header-search-field=""/gu)]).toHaveLength(
      1,
    );
    expect([...html.matchAll(/<form\b/gu)]).toHaveLength(2);
    expect([...html.matchAll(/<input\b/gu)]).toHaveLength(2);
    expect([...html.matchAll(/<button\b/gu)]).toHaveLength(2);
    expect([...html.matchAll(/<label\b/gu)]).toHaveLength(2);
    for (const control of ["<select", "<textarea"]) {
      expect(html, control).not.toContain(control);
    }
    // No dead menu glyph (`/review 31`, §14 A20). The phone's Menu is a native `<details>` that
    // opens a real panel (A24 clause 3 lifts A20's omission), never a `<button>` or a labelled icon.
    expect(html).not.toContain("data-fo-header-menu");
    expect(html).not.toContain('aria-label="Menu"');
    // The Menu, then the six mega menu items and their six accordions inside the Menu: every
    // `<details>` opens a real panel.
    expect([...html.matchAll(/<details\b/g)]).toHaveLength(
      1 + 2 * (MENUS.en?.panels.length ?? 0),
    );
  });

  it("hosts spec 003's `LocaleSwitcher` unchanged: one entry per shown locale, the current one not a link", () => {
    const strip = (markup: string): string =>
      markup.slice(0, markup.indexOf("data-fo-header="));
    const html = strip(withoutMenu(render("en-gb")));
    expect(html).toContain("data-fo-header-switcher");
    expect(html).toContain('aria-current="page"');
    expect([...html.matchAll(/<li>/g)]).toHaveLength(SHOWN.length);
    // `de` is shown since TASK-636: its page lists the same four, its own entry current. A hidden
    // locale's page (no current entry) is `i18n-switcher-same-page.test.tsx`'s fixture case.
    const german = strip(withoutMenu(render("de")));
    expect([...german.matchAll(/<li>/g)]).toHaveLength(SHOWN.length);
    expect(german).toContain('<span aria-current="page" lang="de">');
  });

  it("puts the switcher and the currency in the notice bar, not in the banner (§14 A4)", () => {
    const html = render("en");
    const strip = html.slice(
      html.indexOf('data-fo-header-band="utility"'),
      html.indexOf("data-fo-header="),
    );
    expect(strip).toContain("data-fo-header-switcher");
    expect(strip).toContain("data-fo-header-currency");
    const banner = html.slice(html.indexOf("data-fo-header="));
    expect(banner).not.toContain("data-fo-header-switcher");
    expect(banner).not.toContain("data-fo-header-currency");
    expect(banner).toContain('data-fo-mega-entry="category:roses"');
  });

  it("draws no strip below `md`, and keeps the switcher and the currency as a second notice row from `md` to `lg` (§14 A4, A24 clause 3)", () => {
    const html = render("en");
    // Below `md` the strip is `display: none`: the Menu carries the languages, the currency and
    // the help line there (spec 004 §14 A24 clause 3, AC-47; TASK-195) …
    const stripTag = tagAt(html, html.indexOf("data-fo-utility"));
    expect(stripTag).toMatch(/class="[^"]*\bmax-md:hidden\b/u);
    const bar = tagAt(html, html.indexOf("data-fo-notice-bar"));
    // … and from `md` to `lg` the primitive's hidden utilities slot is shown as its own centred,
    // wrapping row (coordinator ruling 2026-10-04: A4 binds over the mobile artboard) …
    expect(bar).toContain("max-lg:[&amp;&gt;div&gt;div]:flex");
    expect(bar).toContain("max-lg:[&amp;&gt;div]:flex-col");
    expect(bar).not.toContain("max-lg:[&amp;&gt;div&gt;div]:hidden");
    // … and only the help line steps out of it there (the footer carries the number).
    const help = html.indexOf(
      `href="https://wa.me/${COMPANY.contact.phoneE164.slice(1)}"`,
    );
    expect(help).toBeGreaterThan(-1);
    expect(tagAt(html, html.lastIndexOf("<span", help))).toContain(
      "max-lg:hidden",
    );
    const switcher = html.indexOf("data-fo-header-switcher");
    expect(tagAt(html, switcher)).not.toContain("hidden");
    expect(tagAt(html, html.indexOf("data-fo-header-currency"))).not.toContain(
      "hidden",
    );
  });

  it("styles the switcher from the wrapper, `src/modules/i18n` untouched", () => {
    const html = render("en");
    const wrapper = html.slice(html.indexOf("data-fo-header-switcher"));
    // The row, the bold current entry and the small "Beta" come from the wrapper (`&` arrives
    // HTML-escaped); the 44 px target from `NoticeBar`'s utilities slot.
    expect(html).toContain("[&amp;_ul]:flex");
    expect(html).toContain("[&amp;_[aria-current]]:font-bold");
    expect(html).toContain("[&amp;_a]:min-h-(--target-min)");
    // Spec 003 still renders its own markup (AC-7, spec 003 AC-3).
    expect(wrapper).toContain('class="underline"');
    expect(wrapper).toContain('<nav aria-label="Change language">');
  });

  it("draws one menu in one order for both rows, and no Send flowers pill (Q-24d)", () => {
    const html = render("en");
    expect(html).not.toMatch(/\border-\d+\b/u);
    // The Basket icon link (spec 010 D10; TASK-349) and since spec 011 (TASK-210) `For florists`;
    // the phone row's search link left with spec 045 §14 A-founder-2026-11-08a (TASK-520).
    expect([...html.matchAll(/data-fo-header-item=/g)]).toHaveLength(2);
    expect([...html.matchAll(/data-fo-header-item="basket"/g)]).toHaveLength(1);
    // Tailwind's arbitrary `min-[…]:` variant compiles this project's stylesheet down to its base
    // layer with no error raised (measured twice on a clean `.next`). Named breakpoints only.
    expect(html).not.toMatch(/min-\[\d+px\]:/);
    for (const locale of LOCALES) {
      const rendered = render(locale);
      expect(rendered, locale).not.toContain(
        `${localePath(locale, "home")}#send`,
      );
    }
    // The retired "Send flowers" link; its key `nav.send` was deleted unread (TASK-521).
    expect(textOf(html)).not.toContain("Send flowers");
  });

  it("sets the logo as the mark and the outlined wordmark, named by the trading name (A21 clause 3)", () => {
    const html = render("en");
    const logo = html.slice(
      html.indexOf("data-fo-header-logo"),
      html.indexOf("</a>", html.indexOf("data-fo-header-logo")),
    );
    expect(logo).toContain("data-fo-wordmark");
    expect(logo).toContain(`role="img" aria-label="${COMPANY.tradingName}"`);
    // No live-type wordmark: the letters are paths, so no Newsreader file loads.
    expect(html).not.toContain(`>${COMPANY.tradingName}<`);
  });

  it('prints the honest notice, round 2: no lead, the price claim, the leaf and "Fresh-flower promise", and no dates line', () => {
    const html = render("en");
    const strip = html.slice(0, html.indexOf("data-fo-header="));
    // TASK-232 (QA-3 D-03): round 2 removed "A note from us:" (`chrome-desktop` annotation), in
    // every locale, and the promise is the bar's sunflower `<strong>` opening on the leaf mark.
    for (const locale of LOCALES) {
      const bar = render(locale);
      expect(bar, locale).not.toContain("A note from us");
      expect(bar, locale).toMatch(
        /<strong class="whitespace-nowrap" data-fo-notice-promise="true"><svg[^>]*viewBox="0 0 34 34"[^>]*>(?:(?!<\/svg>).)*<path d="M17 31V15"><\/path>/u,
      );
    }
    expect(strip).toMatch(
      /data-fo-notice-promise="true"><svg(?:(?!<\/strong>).)*<\/svg>Fresh-flower promise<\/strong>/u,
    );
    // Spec 004 §14 A23 clause 12 (TASK-193): the dates-pending line is gone with nothing in its
    // place, so the claims open at the price claim and, below `md`, the sentence row is empty.
    expect(strip).not.toContain("first florist");
    expect(strip).not.toContain("Delivery dates");
    // The claims open at the price claim, whose leading `·` the claims span hides.
    const claims = strip.slice(strip.indexOf("data-fo-notice-claims"));
    expect(claims.slice(claims.indexOf(">") + 1)).toMatch(
      /^<span data-fo-price-claim="true"> <span aria-hidden="true" class="opacity-45" data-fo-sep="true">·<\/span> Prices include delivery and VAT<\/span>/u,
    );
    expect(strip).toContain("Prices include delivery and VAT");
    expect(strip).toContain("Fresh-flower promise");
    // Founder, 2026-10-04: "cant promise staying fresh" — no N-day freshness promise at all.
    expect(html).not.toMatch(/\d+-day/u);
    expect(html).not.toContain("Order by 14:00");
  });

  /**
   * The price claim says, in each locale's own words, that the price **includes** VAT and
   * delivery (spec 004 §14 A21; PR 172 breaker hole H1). The de/pl strings are drafts
   * (`reviewed: false`), so the case pins their meaning, not their wording: the VAT and delivery
   * tokens, an inclusion word, and none of the words that would turn it into "plus" or "excludes".
   * The German formula is spec 005's `catalog.price.inclusive` ("inkl. MwSt. und Versand").
   */
  const CLAIM_MEANING: Record<
    (typeof LOCALES)[number],
    { must: readonly RegExp[]; mustNot: RegExp }
  > = {
    en: {
      must: [/\bVAT\b/u, /\bdelivery\b/iu, /\binclude/iu],
      mustNot: /\b(?:exclud|not include|plus|excl)/iu,
    },
    "en-gb": {
      must: [/\bVAT\b/u, /\bdelivery\b/iu, /\binclude/iu],
      mustNot: /\b(?:exclud|not include|plus|excl)/iu,
    },
    de: {
      must: [/MwSt\./u, /Versand/u, /\b(?:inkl\.|einschließlich|enthalten)/iu],
      mustNot: /\b(?:zzgl\.|zuzüglich|exkl\.|ohne)/iu,
    },
    pl: {
      must: [/\bVAT\b/u, /dostaw/iu, /(?:zawierają|w tym|wliczon)/iu],
      mustNot: /(?:nie zawierają|nie obejmują|bez |plus)/iu,
    },
  };

  for (const locale of LOCALES) {
    it(`${locale}: the price claim says the price includes VAT and delivery, in ${locale}`, () => {
      const messages = loadMessages(locale, ["nav"]) as {
        nav: { utility: Record<string, string> };
      };
      const claim = messages.nav.utility.pricesInclude ?? "";
      const { must, mustNot } = CLAIM_MEANING[locale];
      for (const pattern of must)
        expect(claim, String(pattern)).toMatch(pattern);
      expect(claim).not.toMatch(mustNot);
      // The de/pl catalogues carry their own sentence, not the English one, and exactly the one
      // that says both are included (PR 172 breaker round 2, accepted carry-forward a): a claim
      // that adds "Versand wird extra berechnet" or "dostawa płatna osobno" keeps every stem the
      // patterns above look for, so the sentence itself is pinned.
      if (locale === "de" || locale === "pl") {
        expect(claim).not.toBe("Prices include delivery and VAT");
        expect(claim).toBe(EXACT_CLAIM[locale]);
      }
      expect(render(locale)).toContain(claim);
    });

    it(`${locale}: no N-day freshness promise anywhere in the chrome, and none in the guarantee's name`, () => {
      // Founder, 2026-10-04: "cant promise staying fresh" (PR 172 breaker hole H3): a number of
      // days beside the guarantee, in any of the four languages.
      const messages = loadMessages(locale, ["nav"]) as {
        nav: { utility: Record<string, string> };
      };
      const guarantee = messages.nav.utility.guarantee ?? "";
      expect(guarantee).not.toBe("");
      expect(guarantee).not.toMatch(/\d/u);
      const html = render(locale);
      expect(html).toContain(guarantee);
      // The rendered header and footer, as text (carry-forward b: the footer too). The mega menu
      // is scanned one text at a time: its labels sit beside dates and other labels ("Fri 1 Jan",
      // "Grandparents' Day") that are no promise, and joined they would read as one.
      for (const [part, markup] of [
        ["header", withoutMega(withoutMenu(html))],
        ["footer", renderFooter(locale)],
      ] as const) {
        expect(dayCountIn(textOf(markup)), `${locale} ${part}`).toBeUndefined();
      }
      for (const text of html.split(/<[^>]+>/u)) {
        expect(
          dayCountIn(textOf(text)),
          `${locale} menu: ${text}`,
        ).toBeUndefined();
      }
    });
  }

  it("the day-count matcher catches every form the breakers found, and allows exactly 24/7", () => {
    for (const phrase of [
      "Unsere 7-tägige Frische-Garantie:",
      "Mit Liebe und 7 Tage Frische.",
      "7 days fresh",
      "7-day freshness guarantee",
      "Świeżość przez 7 dni",
      "7-dniowa gwarancja",
      "7 dzień",
      "7\u00a0Tage",
      // PR 174 breaker H4.
      "Fresh for 7 full days",
      "7 Kalendertage frisch",
      "sieben Tage Frische",
      "tydzień świeżości",
      "fresh for a week",
      "seven days of freshness",
      "siedem dni świeżości",
      // PR 174 breaker round 2, hole 3.
      "Unsere siebentägigen Frische-Garantie",
      "Siedmiodniowa gwarancja świeżości",
      "fresh for a fortnight",
      "Vierzehn Tage frisch",
      "fresh for fourteen days",
      "Świeże przez 7 dób",
      "a 14-day promise",
      "14-dniowa gwarancja",
    ]) {
      expect(dayCountIn(phrase), phrase).toBeDefined();
    }
    for (const phrase of [
      "Message us any time, 24/7. We reply within a few hours.",
      "Schreiben Sie uns rund um die Uhr, 24/7.",
      "Order by 14:00 in Warsaw",
      "send us a photo within 72 hours of delivery",
      // The slash guard: without it, the "7" after "24/" would start "7 days".
      "We answer 24/7 days and nights.",
      // Not a count of days.
      "Order by Friday for the weekend",
      "Blumen fürs Wochenende",
    ]) {
      expect(dayCountIn(phrase), phrase).toBeUndefined();
    }
  });

  for (const [locale, rejected] of [
    [
      "de",
      [
        "Preise inkl. MwSt., Versand wird extra berechnet",
        "Preise inkl. MwSt. und Versand nicht enthalten",
      ],
    ],
    [
      "pl",
      [
        "Ceny zawierają VAT, dostawa płatna osobno",
        "Ceny zawierają dostawę i VAT, koszt dostawy doliczamy",
      ],
    ],
  ] as const) {
    it(`${locale}: the pinned claim rejects the breaker's reworded sentences`, () => {
      for (const claim of rejected) {
        expect(claim, claim).not.toBe(EXACT_CLAIM[locale]);
      }
    });
  }

  it("drops the price claim when the route passes none, and keeps everything else (the home)", () => {
    for (const locale of LOCALES) {
      const messages = loadMessages(locale, ["nav"]) as {
        nav: { utility: Record<string, string> };
      };
      const claim = messages.nav.utility.pricesInclude ?? "";
      expect(claim, locale).not.toBe("");
      const page = render(locale);
      const home = renderToStaticMarkup(
        <NextIntlClientProvider
          locale={locale}
          messages={loadMessages(locale, [...HEADER_NAMESPACES])}
          timeZone="UTC"
        >
          <SiteHeader
            locale={locale}
            megaMenu={MENUS[locale] ?? { context: null, panels: [] }}
            priceClaim={null}
          />
        </NextIntlClientProvider>,
      );
      expect(page, locale).toContain(claim);
      expect(page, locale).toContain("data-fo-price-claim");
      expect(home, locale).not.toContain(claim);
      expect(home, locale).not.toContain("data-fo-price-claim");
      // The guarantee stays; only the one claim goes.
      expect(home, locale).toContain(messages.nav.utility.guarantee ?? "");
    }
  });

  it("reserves the mega menu board's band heights as fixed rows (AC-7)", () => {
    const html = render("en");
    const { mastheadMobile, categoryMobile, searchPhone } = HEADER_BAND_HEIGHTS;
    // The drift guard, on the masthead band's **own** element: the numbers in its class list are
    // the numbers in the model, which is what `tests/e2e/header.spec.ts` measures.
    const band = tagAt(html, html.indexOf('data-fo-header-band="masthead"'));
    expect(band).toContain(`grid-rows-[${String(mastheadMobile)}px_auto]`);
    // One 64 px row at every width (spec 045 §14 A-founder-2026-11-08a item 2's fallback).
    expect(band).not.toContain("xl:grid-rows-");
    // From `md`, at every width, the six items sit on a 48 px row under a 1 px rule (`.cm-row2`).
    const row = tagAt(html, html.indexOf('data-fo-header-band="categories"'));
    expect(row).toContain(`min-h-[${String(categoryMobile)}px]`);
    expect(row).toContain("border-t");
    expect(row).not.toContain("xl:border-t-0");
    // Below `md` the search row: 56 px under its 1 px rule (57 with the rule, border-box).
    const search = tagAt(html, html.indexOf("data-fo-header-search-field"));
    expect(search).toContain(`min-h-[${String(searchPhone + 1)}px]`);
    expect(search).toContain("border-t");
    expect(HEADER_BAND_HEIGHTS).toEqual({
      mastheadMobile: 64,
      mastheadDesktop: 64,
      categoryMobile: 48,
      searchPhone: 56,
    });
    // The sticky part: 64 + 1 + 56 + 1 on a phone; from `md` at every width 64 + 48 (the item
    // row's top rule inside it, border-box) + 1, as `chrome-desktop.dc.html` draws (TASK-604).
    expect(HEADER_STICKY_HEIGHTS).toEqual({
      phone: 122,
      mobile: 113,
      desktop: 113,
    });
  });

  it("gives the logo and every menu summary the 44 px target", () => {
    const html = withAppliedUtilities(withoutMenu(render("en")));
    const banner = html.slice(html.indexOf("data-fo-header="));
    const logo = tagAt(banner, banner.indexOf("data-fo-header-logo"));
    expect(logo).toMatch(/min-h-\(--target-min\)/u);
    const summaries = [
      ...banner.matchAll(/<summary\s[^>]*data-fo-mega-summary="[^"]*"[^>]*>/g),
    ].map((match) => match[0]);
    expect(summaries).toHaveLength(6);
    // The Basket link (spec 010 D10) is the 44 px round target.
    const basket = tagAt(
      banner,
      banner.indexOf('data-fo-header-item="basket"'),
    );
    expect(basket).toMatch(/size-\(--target-min\)/u);
    for (const summary of summaries) {
      expect(summary, summary).toMatch(/min-h-\(--target-min\)/u);
    }
  });

  it("sticks the banner and lets the utility strip scroll away (§14 A4's addendum)", () => {
    const html = render("en");

    // Two siblings, not one wrapper: the strip comes first and is **not** inside the banner. An
    // inner sticky wrapper is bounded by its parent's padding box and would have zero px of room
    // (measured: masthead at -25 px), which is why the component returns a fragment.
    const strip = html.indexOf("data-fo-utility");
    const banner = html.indexOf("data-fo-header=");
    expect(strip).toBeGreaterThan(-1);
    expect(banner).toBeGreaterThan(strip);
    expect(html.slice(strip, banner)).toContain("</div>");

    // The sticky declaration and the header layer are on the banner …
    const bannerTag = tagAt(html, banner);
    expect(bannerTag).toContain("sticky");
    expect(bannerTag).toContain("top-0");
    expect(bannerTag).toContain("layer-header");
    // … and the strip is an ordinary in-flow box with no landmark role of its own: `note`, as
    // the v2 artboards mark it, is not a landmark.
    const stripTag = tagAt(html, strip);
    expect(stripTag).not.toContain("sticky");
    expect(stripTag).not.toContain("layer-header");
    expect(stripTag).toContain('role="note"');
  });

  it("declares the `banner` landmark on the sticky element only", () => {
    const html = render("en");
    // Declared rather than implicit: `/dev/components` renders the header inside `<main>`, where
    // a bare `<header>` maps to no landmark at all.
    expect([...html.matchAll(/role="banner"/g)]).toHaveLength(1);
    expect(tagAt(html, html.indexOf("data-fo-header="))).toContain(
      'role="banner"',
    );
    // The strip's claims and help channel sit outside every landmark, which the addendum accepts.
    const strip = html.slice(
      html.indexOf("data-fo-utility"),
      html.indexOf("data-fo-header="),
    );
    expect(strip).not.toContain('role="region"');
    expect(strip).not.toContain('role="banner"');
  });
});

describe("the rendered header's CSS (AC-1, AC-5)", () => {
  /** The physical utilities `fo/no-physical-css` bans, asserted on the *output*. */
  const PHYSICAL = [
    /\bml-/,
    /\bmr-/,
    /\bpl-/,
    /\bpr-/,
    /\bleft-/,
    /\bright-/,
    /\btext-left\b/,
    /\btext-right\b/,
    /\brounded-l-/,
    /\brounded-l\b/,
    /\brounded-r-/,
    /\brounded-r\b/,
    /\bborder-l-/,
    /\bborder-l\b/,
    /\bborder-r-/,
    /\bborder-r\b/,
    /\binset-x-/,
  ];
  const COLOUR = [/#[0-9a-fA-F]{3,8}\b/, /\brgb\(/, /\bhsl\(/, /\boklch\(/];

  it("emits no physical utility in any locale, so `/ar-XB` needs no override", () => {
    for (const locale of LOCALES) {
      const classes = [...render(locale).matchAll(/class="([^"]*)"/g)]
        .map((match) => match[1])
        .join(" ");
      for (const pattern of PHYSICAL) {
        expect(pattern.test(classes), `${locale} ${String(pattern)}`).toBe(
          false,
        );
      }
    }
  });

  it("emits no colour literal: every colour comes from a token utility", () => {
    // The `Mark`'s two `var(--color-…)` reads are the documented exception (TASK-045), so the
    // scan is over class names rather than over the whole document.
    const classes = [...render("en").matchAll(/class="([^"]*)"/g)]
      .map((match) => match[1])
      .join(" ");
    for (const pattern of COLOUR) {
      expect(pattern.test(classes), String(pattern)).toBe(false);
    }
  });
});

describe("every registry label the header renders resolves in the catalogue", () => {
  it("has a message for each `labelKey`, in all four locales", () => {
    const keys = [
      // Every header link is a drawn link and therefore has a label; `linkLabelKey()` is the
      // accessor that says so (spec 008 AC-20; TASK-113).
      ...headerLinkIds.map((id) => linkLabelKey(siteLink(id))),
      COMPANY.contact.labelKey,
      COMPANY.contact.hoursKey,
    ];

    for (const locale of LOCALES) {
      const messages = loadMessages(locale, ["nav", "company"]) as Record<
        string,
        unknown
      >;
      for (const key of keys) {
        const value = key
          .split(".")
          .reduce<unknown>(
            (node, part) =>
              typeof node === "object" && node !== null
                ? (node as Record<string, unknown>)[part]
                : undefined,
            messages,
          );
        expect(typeof value, `${locale} ${key}`).toBe("string");
      }
    }
  });
});

describe("the Account link (spec 018 §14 C.13, AC-34, AC-51; TASK-555)", () => {
  const NAMES: Readonly<Record<string, string>> = {
    en: "Account",
    "en-gb": "Account",
    de: "Konto",
    pl: "Konto",
  };

  function renderAccount(locale: string, accountOn: boolean): string {
    return renderToStaticMarkup(
      <NextIntlClientProvider
        locale={locale}
        messages={loadMessages(locale, [...HEADER_NAMESPACES])}
        timeZone="UTC"
      >
        <SiteHeader
          accountOn={accountOn}
          locale={locale}
          {...(MENUS[locale] === undefined ? {} : { megaMenu: MENUS[locale] })}
        />
      </NextIntlClientProvider>,
    );
  }

  it("headerAccountHref: /{locale}/account only while the account is on", () => {
    expect(headerAccountHref("pl", true)).toBe("/pl/account");
    expect(headerAccountHref("pl", false)).toBeUndefined();
  });

  it("account on: one 44 px icon link before the Basket, named in the locale, and the Menu's first link", () => {
    for (const locale of LOCALES) {
      const html = renderAccount(locale, true);
      const links = [
        ...html.matchAll(
          /<a class="([^"]*)" data-fo-header-item="account" href="([^"]*)">([\s\S]*?)<\/a>/gu,
        ),
      ];
      expect(links, locale).toHaveLength(1);
      const [, classes = "", href, inner = ""] = links[0] ?? [];
      expect(href, locale).toBe(`/${locale}/account`);
      expect(classes, locale).toContain("size-(--target-min)");
      expect(inner, locale).toMatch(
        new RegExp(`<span class="sr-only">${NAMES[locale]}</span>$`, "u"),
      );
      expect(
        html.indexOf('data-fo-header-item="account"'),
        locale,
      ).toBeLessThan(html.indexOf('data-fo-header-item="basket"'));
      const menu = [...html.matchAll(/data-fo-menu-item="([^"]*)"/gu)].map(
        (match) => match[1],
      );
      expect(menu[0], locale).toBe("account");
      expect(html, locale).toContain(
        `data-fo-menu-item="account" href="/${locale}/account">${NAMES[locale]}</a>`,
      );
    }
  });

  it("account off: no Account link anywhere in the header", () => {
    for (const locale of LOCALES) {
      const html = renderAccount(locale, false);
      expect(html, locale).not.toContain(`href="/${locale}/account"`);
      expect(html, locale).not.toContain('data-fo-header-item="account"');
      expect(html, locale).not.toContain('data-fo-menu-item="account"');
    }
    // The default, a header with no route behind it, is the same as off.
    expect(render("en")).not.toContain('href="/en/account"');
  });
});

/**
 * The banner's keyboard order (spec 004 AC-7's header, spec 045 §14 A-founder-2026-11-08a item 2;
 * TASK-602): `chrome-desktop.dc.html`'s 2026-11-08 "Focus order" is logo, field, Search button,
 * selector, account, basket, then the six items. The six sit on the row drawn below the others,
 * so the source must put them after the first row's controls or Tab reads the rows out of order.
 * The phone Menu (`md:hidden`) is left out: its own order is `ui-phone-chrome`'s.
 */
describe("the banner's focus order (chrome-desktop.dc.html 2026-11-08; TASK-602)", () => {
  /** Every Tab stop in source order, skipping what a closed `<details>` holds past its summary. */
  function tabStops(html: string): string[] {
    const stops: string[] = [];
    const details: { name: string; passed: boolean }[] = [];
    for (const match of html.matchAll(
      /<\/details>|<(details|summary|a|input|button)\b[^>]*>/gu,
    )) {
      const [tag, name] = match;
      if (tag === "</details>") {
        details.pop();
        continue;
      }
      const hidden = details.some((parent) => parent.passed);
      if (name === "details") {
        const id = /data-fo-(?:selector|mega)="([^"]*)"/u.exec(tag)?.[1];
        details.push({ name: id ?? "details", passed: false });
        continue;
      }
      if (name === "summary") {
        const own = details.at(-1);
        if (!hidden) stops.push(`summary:${own?.name ?? ""}`);
        if (own !== undefined) own.passed = true;
        continue;
      }
      if (hidden || /tabindex="-1"|type="hidden"/u.test(tag)) continue;
      const href = /href="([^"]*)"/u.exec(tag)?.[1];
      const id = /\sid="([^"]*)"/u.exec(tag)?.[1];
      if (name === "a" && href !== undefined) stops.push(`a:${href}`);
      else if (name === "input") stops.push(`input#${id ?? ""}`);
      else if (name === "button") stops.push("button");
    }
    return stops;
  }

  it("reads logo, field, Search, selector, the end cluster, account, basket, then the six items", async () => {
    const selector = await headerSelectorModel("en", [], null);
    const megaMenu = MENUS.en;
    if (selector === undefined || megaMenu === undefined) {
      throw new Error("no selector or menu for en");
    }
    const html = withoutMenu(
      renderToStaticMarkup(
        <NextIntlClientProvider
          locale="en"
          messages={loadMessages("en", MESSAGE_NAMESPACES)}
          timeZone="UTC"
        >
          <SiteHeader
            accountOn
            locale="en"
            megaMenu={megaMenu}
            selector={selector}
          />
        </NextIntlClientProvider>,
      ),
    );
    const banner = html.slice(html.indexOf("<header"));
    expect(tabStops(banner)).toEqual([
      "a:/en",
      "input#header-search-q",
      "button",
      "summary:bar",
      ...headerEndClusterItems("en").map((item) => `a:${item.href}`),
      "a:/en/account",
      "a:/en/basket",
      ...megaMenu.panels.map((panel) => `summary:${panel.id}`),
    ]);
  });
});
