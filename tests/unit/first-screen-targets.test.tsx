/**
 * AC-120's server-markup half (spec 004 §14 A-orchestrator-2026-12-10m clauses 3 and 4; spec 043 §14
 * A-orchestrator-2026-12-10n; TASK-628; the `d1210` blocks of `home-desktop`,
 * `country-occasion-desktop` and `country-occasion-mobile`).
 *
 * The bounds themselves are measured in a browser (`tests/e2e/first-screen-bounds.spec.ts`, T-126);
 * this file pins what the server HTML decides, so a spacing or a target the boards changed cannot
 * drift back unnoticed:
 *  - the space above the first product, in the spacing scale's tokens: the home hero's 16 px top
 *    and the selection's 24 px top and 16 px head gap from `md`; the listing head's 8 px under the
 *    header, its 4 px gaps, the toolbar row's 8 px above and below and the 12 px to the first card;
 *  - the 44 × 44 targets the boards found short: the quiet trail's links, the sort `<select>`, the
 *    hero's guarantee link, the home picker's chips on a phone and the notice bar's language links;
 *  - the hubs' and the header selector's country chips on a phone (finding UI-10 of the sweep of
 *    2026-12-10, spec 004 §5.3 and clause 4; TASK-638), which were 40 px.
 *
 * Each case is red with the value the board replaced put back.
 */
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TRANSITIONS } from "@/config/order-machine";
import { trueTrustClaims } from "@/config/trust";

import en from "../../messages/en.json";
import { listingView } from "../../src/modules/catalog";
import { homeView } from "../../src/modules/catalog/home.ts";
import { CountryOccasionPage } from "../../src/modules/catalog/ui/CountryOccasionPage.tsx";
import { type MessageNamespace, loadMessages } from "../../src/modules/i18n";
import { HomeHero } from "../../src/modules/ui/home/HomeHero.tsx";
import { HomeSelection } from "../../src/modules/ui/home/HomeSelection.tsx";
import { SiteHeader } from "../../src/modules/ui/layout/SiteHeader.tsx";
import { CountryPicker } from "../../src/modules/ui/shop/CountryPicker.tsx";

const NAMESPACES = Object.keys(en) as MessageNamespace[];

function render(node: ReactElement, locale = "en"): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, NAMESPACES)}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

/** The class list of every opening tag in `html` that carries `marker`. */
function classesWith(html: string, marker: string): string[][] {
  return [...html.matchAll(/<[a-z]+\b[^>]*>/gu)]
    .map((match) => match[0])
    .filter((tag) => tag.includes(marker))
    .map((tag) =>
      (/\bclass="([^"]*)"/u.exec(tag)?.[1] ?? "")
        .replaceAll("&amp;", "&")
        .split(/\s+/u),
    );
}

/** The one opening tag carrying `marker`; a second one fails the case. */
function classesOf(html: string, marker: string): string[] {
  const all = classesWith(html, marker);
  expect(all, marker).toHaveLength(1);
  return all[0] ?? [];
}

/** The `<a>` tags inside the element that opens at `marker`, up to its `</ol>`. */
function linksIn(html: string, marker: string, end: string): string[][] {
  const at = html.indexOf(marker);
  const part = html.slice(at, html.indexOf(end, at));
  return [...part.matchAll(/<a\b[^>]*>/gu)].map((match) =>
    (/\bclass="([^"]*)"/u.exec(match[0])?.[1] ?? "").split(/\s+/u),
  );
}

const occasion = await listingView(
  {
    locale: "en-gb",
    pageType: "countryOccasion",
    country: "poland",
    entity: "mothers-day",
  },
  { from: "2026-10-14", page: 1, productLinks: true },
);
if (occasion === undefined) throw new Error("mothers-day must be a page");
const listing = render(<CountryOccasionPage view={occasion} />, "en-gb");

const home = await homeView("en", { now: new Date("2026-10-25T09:00:00Z") });
const hero = render(
  <HomeHero
    locale="en"
    picker={home.picker}
    notOpen={home.notOpen}
    trust={{
      claims: trueTrustClaims({
        transitions: TRANSITIONS,
        livePayments: false,
      }),
      guaranteeHref: "/en/guarantee",
    }}
  />,
);
const selection = render(<HomeSelection selection={home.selection} />);
const header = render(<SiteHeader locale="en" />);

describe("AC-120 clause 3: the space above the first product, in the scale's tokens", () => {
  it("the home hero: 16 px from md (was 26)", () => {
    const section = classesOf(hero, "data-fo-hero=");
    expect(section).toContain("md:pt-md");
    expect(section).not.toContain("md:pt-[26px]");
  });

  it("our selection: 24 px above from md, 44 below; the head 16 px to the grid (8 on a phone)", () => {
    const section = classesOf(selection, 'data-fo-home-section="selection"');
    expect(section).toEqual(
      expect.arrayContaining(["md:pt-lg", "md:pb-[44px]"]),
    );
    expect(section).not.toContain("md:py-[44px]");
    const head = classesOf(selection, "data-fo-home-selection-head");
    expect(head).toEqual(expect.arrayContaining(["mb-sm", "md:mb-md"]));
  });

  it("the listing: 8 px under the header, 4 px gaps in the head, 8 and 12 around the toolbar row", () => {
    expect(classesOf(listing, "data-fo-breadcrumb=")).toContain("mt-sm");
    expect(classesOf(listing, "data-fo-listing-head=")).toContain("pt-xs");
    expect(classesOf(listing, "data-fo-occasion-date=")).toContain("mt-xs");
    expect(classesOf(listing, "data-fo-listing-status=")).toContain("mt-xs");
    expect(classesOf(listing, "data-fo-listing-head-grid")).toContain(
      "mb-(--space-sm2)",
    );
    expect(classesOf(listing, "data-fo-listing-also-in")).toContain("mt-sm");
    expect(classesOf(listing, "data-fo-listing-sort=")).toContain("mt-sm");
    expect(classesOf(listing, "data-fo-listing-toolbar-rule")).toContain(
      "mt-sm",
    );
    // Below md the grid line has 12 px above it and the head's 12 px below it.
    expect(classesOf(listing, "data-fo-grid-prices")).toContain(
      "max-md:mt-(--space-sm2)",
    );
  });
});

describe("AC-120 (d): every control the boards found short is a 44 × 44 target", () => {
  it("the quiet trail's links, in a 44 × 44 box over its 20 px line", () => {
    // The occasion's phone back link is 44 already; the desktop trail's links were 24.
    const links = linksIn(listing, "data-fo-breadcrumb-trail", "</ol>");
    expect(links.length).toBeGreaterThan(2);
    for (const link of links) {
      expect(link).toEqual(
        expect.arrayContaining([
          "min-h-(--target-min)",
          "min-w-(--target-min)",
          "-mt-[8px]",
          "-mb-[16px]",
          "pt-[8px]",
          "pb-[16px]",
        ]),
      );
      expect(link).not.toContain("min-h-[24px]");
    }
  });

  it("the sort <select> fills its 44 px pill", () => {
    const select = classesWith(listing, 'name="sort"').find((tag) =>
      tag.includes("appearance-none"),
    );
    expect(select).toEqual(
      expect.arrayContaining(["min-h-(--target-min)", "-my-px"]),
    );
    expect(select).not.toContain("min-h-[40px]");
  });

  it("the hero's guarantee link: 44 px with 8 px (6 from md) given back on each side", () => {
    const link = classesOf(hero, "data-fo-trust-link");
    expect(link).toEqual(
      expect.arrayContaining([
        "min-h-(--target-min)",
        "-my-[8px]",
        "md:-my-[6px]",
      ]),
    );
    expect(link).not.toContain("md:min-h-[32px]");
  });

  it("the home picker's chips are 44 px on a phone too", () => {
    const chips = classesWith(hero, "data-fo-choose-chip=");
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      expect(chip).toContain("min-h-(--target-min)");
      expect(chip).not.toContain("max-md:min-h-[40px]");
    }
  });

  it("the notice bar's language links are at least 44 px wide", () => {
    expect(classesOf(header, "data-fo-header-switcher")).toEqual(
      expect.arrayContaining([
        "[&_a]:min-w-(--target-min)",
        "[&_a]:justify-center",
      ]),
    );
  });

  it.each(["flat", "selector"] as const)(
    "the %s picker's country chips are 44 px on a phone too (UI-10)",
    (variant) => {
      const picker = renderToStaticMarkup(
        <CountryPicker
          action="/en/choose"
          variant={variant}
          label="Where are you sending flowers?"
          searchLabel="Search a country"
          submitLabel="Show prices"
          rememberLine="We remember your choice."
          chips={[
            { code: "pl", name: "Poland" },
            { code: "de", name: "Germany" },
          ]}
          datalist={[]}
          current="pl"
          idPrefix={`t-${variant}`}
        />,
      );
      const chips = classesWith(picker, "data-fo-choose-chip=");
      expect(chips).toHaveLength(2);
      for (const chip of chips) {
        expect(chip).toContain("min-h-(--target-min)");
        expect(chip).not.toContain("max-md:min-h-[40px]");
      }
    },
  );
});
