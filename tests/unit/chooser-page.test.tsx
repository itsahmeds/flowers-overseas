/**
 * T-83's document half and T-96's remember line (spec 004 §14 A-founder-2026-10-24a item 3,
 * AC-77, AC-90; TASK-385): the chooser page as the server renders it. A normal page: `<main>`
 * with the form whose label is the `<h1>`, no dialog, the shop countries as `to` buttons in the one
 * order, the search field over a `<datalist>` of every registry country, the remember line; with a
 * remembered country "Continue to {country}" first; on a no match, what was typed, "Did you mean"
 * and every shop country by region, each a `nofollow` path-form link. Every string from a key.
 */
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  ChooserPage,
  type ChooserPageState,
  chooserPageView,
  parseChooserNext,
} from "../../src/modules/catalog";
import { loadMessages } from "../../src/modules/i18n";

async function render(
  state: ChooserPageState,
  remembered?: string,
): Promise<string> {
  const view = await chooserPageView(
    "en",
    parseChooserNext("en", "product/vistula-red"),
    state,
    { remembered, chips: 6 },
  );
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale="en"
      messages={loadMessages("en", ["home", "shop", "destinationsHub"])}
      timeZone="UTC"
    >
      <ChooserPage view={view} />
    </NextIntlClientProvider>,
  );
}

/** Every opening tag of `name`, attributes in any order (React sorts some to the end). */
const tags = (html: string, name: string): string[] =>
  [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gu"))].map(
    (match) => match[0],
  );

/** Does an opening tag carry every attribute, whatever their order? */
const has = (tag: string | undefined, ...attributes: string[]): boolean =>
  tag !== undefined && attributes.every((attribute) => tag.includes(attribute));

/** Each button's text; "Show prices" holds motion 3's bloom, an `aria-hidden` mark (TASK-386). */
const buttons = (html: string): string[] =>
  [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/gu)].map((match) =>
    (match[1] ?? "").replaceAll(/<svg[\s\S]*?<\/svg>|<[^>]*>/gu, ""),
  );

describe("the chooser page (AC-77)", () => {
  it("is a page: main, one h1 that labels the form, no dialog", async () => {
    const html = await render({ kind: "ask" });
    expect(html).toMatch(/^<main[^>]*id="main"/u);
    expect(html.match(/<h1/gu)).toHaveLength(1);
    expect(html).toContain(
      '<h1 id="ch-l" class="display mb-[16px] block text-[32px] leading-[1.05] [font-variation-settings:var(--font-variation-display)] md:mb-[22px] md:text-[48px]">Where should the flowers go?</h1>',
    );
    const [form] = tags(html, "form");
    expect(tags(html, "form")).toHaveLength(1);
    expect(
      has(
        form,
        'action="/api/choose/en/product/vistula-red"',
        'method="get"',
        'aria-labelledby="ch-l"',
        'data-fo-choose=""',
      ),
    ).toBe(true);
    expect(html).not.toMatch(/role="dialog"|aria-modal|<dialog/u);
  });

  it("draws the shop countries as `to` buttons in the one order, then Show prices", async () => {
    const html = await render({ kind: "ask" });
    expect(buttons(html)).toEqual([
      "France",
      "Germany",
      "Italy",
      "Netherlands",
      "Poland",
      "Romania",
      "Show prices",
    ]);
    expect(
      tags(html, "button")
        .filter((tag) => has(tag, 'type="submit"', 'name="to"'))
        .map((tag) => /value="([^"]*)"/u.exec(tag)?.[1]),
    ).toEqual(["fr", "de", "it", "nl", "pl", "ro"]);
  });

  it("has the search field last, over a datalist of every registry country", async () => {
    const html = await render({ kind: "ask" });
    expect(html).toMatch(
      /<label class="sr-only" for="ch-to">Search all countries<\/label>/u,
    );
    const inputs = tags(html, "input");
    expect(inputs).toHaveLength(1);
    expect(
      has(
        inputs[0],
        'id="ch-to"',
        'type="search"',
        'name="to"',
        'list="fo-countries"',
        'placeholder="Search all countries"',
      ),
    ).toBe(true);
    expect(
      [...html.matchAll(/<option value="([^"]+)"/gu)].map((match) => match[1]),
    ).toEqual([
      "Austria",
      "Belgium",
      "Bulgaria",
      "Croatia",
      "Cyprus",
      "Czech Republic",
      "Denmark",
      "Estonia",
      "Finland",
      "France",
      "Germany",
      "Greece",
      "Hungary",
      "Ireland",
      "Italy",
      "Latvia",
      "Lithuania",
      "Luxembourg",
      "Malta",
      "Netherlands",
      "Poland",
      "Portugal",
      "Romania",
      "Slovakia",
      "Slovenia",
      "Spain",
      "Sweden",
      "United Kingdom",
    ]);
    // The field is the last `to` in the form: the decision reads the last non-empty value.
    const named = [...tags(html, "button"), ...inputs]
      .filter((tag) => tag.includes('name="to"'))
      .sort((left, right) => html.indexOf(left) - html.indexOf(right));
    expect(named.at(-1)).toBe(inputs[0]);
  });

  it("shows the remember line (AC-90)", async () => {
    expect(await render({ kind: "ask" })).toContain(
      "We will remember this country on this device. Change it any time under Sending to.",
    );
  });

  it("leads with Continue to the remembered country, and Show prices steps down", async () => {
    const html = await render({ kind: "ask" }, "fr");
    expect(buttons(html)[0]).toBe("Continue to France");
    const [first] = tags(html, "button");
    expect(
      has(
        first,
        'name="to"',
        'value="fr"',
        "min-h-[50px]",
        "bg-accent",
        'data-fo-choose-continue="fr"',
      ),
    ).toBe(true);
    const showPrices = tags(html, "button").at(-1);
    expect(has(showPrices, "shadow-[inset_0_0_0_1.5px_var(--color-ink)]")).toBe(
      true,
    );
    expect(has(showPrices, "bg-accent")).toBe(false);
    expect(buttons(await render({ kind: "ask" }))[0]).toBe("France");
  });

  it("shows what was typed, the closest names and every shop country on a no match", async () => {
    const html = await render({
      kind: "noMatch",
      query: "Swedn",
      closest: ["ES"],
    });
    expect(html).toContain('value="Swedn"');
    expect(html).toContain("<b>We could not find “Swedn”.</b>");
    expect(html).toContain(
      '<span>Did you mean <a class="link" href="/en/choose-country/es/product/vistula-red" rel="nofollow" data-fo-choose-closest="es">Spain</a>?</span>',
    );
    expect(html).toContain('role="status"');
    expect(html).toContain(
      '<h2 id="ch-all" class="eyebrow mb-[8px]">Every country we send to</h2>',
    );
    expect(
      [
        ...html.matchAll(
          /<a [^>]*href="([^"]+)" rel="nofollow" data-fo-choose-country="[a-z]{2}">([^<]+)<\/a>/gu,
        ),
      ].map((match) => `${match[2] ?? ""} ${match[1] ?? ""}`),
    ).toEqual([
      // Spec 051 §2.6's regions, each in the reader's collation; Northern Europe has no shop
      // country and is absent.
      "France /en/choose-country/fr/product/vistula-red",
      "Germany /en/choose-country/de/product/vistula-red",
      "Netherlands /en/choose-country/nl/product/vistula-red",
      "Italy /en/choose-country/it/product/vistula-red",
      "Spain /en/choose-country/es/product/vistula-red",
      "Poland /en/choose-country/pl/product/vistula-red",
      "Romania /en/choose-country/ro/product/vistula-red",
    ]);
    expect(html).toContain(">Western Europe<");
    expect(html).toContain(">Southern Europe<");
    expect(html).toContain(">Central and Eastern Europe<");
    expect(html).not.toContain("Northern Europe");
  });

  it("joins several closest names in the locale's list grammar", async () => {
    const html = await render({
      kind: "noMatch",
      query: "x",
      closest: ["FR", "PL", "RO"],
    });
    expect(html).toMatch(
      /Did you mean <a [^>]*>France<\/a>, <a [^>]*>Poland<\/a>,? or <a [^>]*>Romania<\/a>\?/u,
    );
  });

  it("shows no price, no product card and no error line when it asks", async () => {
    const html = await render({ kind: "ask" });
    expect(html).not.toMatch(
      /€|£|\$|PLN|zł|<article|data-fo-choose-no-match|ch-all/u,
    );
  });
});

describe("the not-available state (AC-83; TASK-392)", () => {
  const NOW = new Date("2026-11-28T12:00:00Z");

  async function renderUnavailable(from?: "PL"): Promise<string> {
    const view = await chooserPageView(
      "en",
      parseChooserNext("en", "product/vistula-red"),
      { kind: "unavailable", iso2: "DE", sku: "FO-BQ-002" },
      { remembered: undefined, chips: 6, from, now: NOW },
    );
    return renderToStaticMarkup(
      <NextIntlClientProvider
        locale="en"
        messages={loadMessages("en", [
          "home",
          "shop",
          "destinationsHub",
          "product",
          "catalog",
          "media",
        ])}
        timeZone="UTC"
      >
        <ChooserPage view={view} />
      </NextIntlClientProvider>,
    );
  }

  it("is a page with the line as its one h1, the chosen country above it and no form", async () => {
    const html = await renderUnavailable("PL");
    // React hoists the first card's one image preload ahead of `<main>` (spec 006 AC-19).
    expect(html).toMatch(
      /^(<link[^>]*>)?<main[^>]*data-fo-chooser="unavailable"/u,
    );
    expect(html.match(/<h1/gu)).toHaveLength(1);
    expect(html).toContain(
      ">Vistula Red is not available for delivery to Germany. These are the closest we send there.</h1>",
    );
    expect(html).toContain(">Sending to Germany</p>");
    expect(tags(html, "form")).toHaveLength(0);
  });

  it("links back to the product in the country the visitor came from", async () => {
    const html = await renderUnavailable("PL");
    const [back] = tags(html, "a").filter((tag) =>
      tag.includes("data-fo-unavailable-back"),
    );
    expect(has(back, 'href="/en/poland/product/vistula-red"')).toBe(true);
    expect(html).toContain(">See Vistula Red for Poland</a>");
    expect(await renderUnavailable()).not.toContain("data-fo-unavailable-back");
  });

  it("shows 3 cards at Germany's exact prices with the count", async () => {
    const html = await renderUnavailable("PL");
    expect(html).toContain(">3 bouquets</p>");
    expect(html).toMatch(/data-fo-listing-grid="3"/u);
    const cards = tags(html, "a").filter((tag) =>
      /href="\/en\/germany\/product\//u.test(tag),
    );
    expect(cards).toHaveLength(3);
    expect(html.match(/€/gu)?.length ?? 0).toBeGreaterThanOrEqual(3);
  });
});
