/**
 * The home's destinations block at featured size (spec 051 §2.5, AC-20 component half; T-20;
 * TASK-661), drawn as the `d051` block of `docs/design/wireframes/home-{desktop,mobile}.dc.html`.
 *
 * Rendered with `react-dom/server` against the real catalogues, with the committed registry of 28
 * and the real `featuredDestinations()`: a chip for exactly the featured destinations, in that
 * list's order, the shared state said once, then one text link to the hub stating the hub's own
 * count (`hubView().destinations.length`, the number the hub's intro prints). With no featured
 * destination the block is the eyebrow, the heading, the line and the hub link only; with the
 * featured states differing each chip carries its own state and there is no caption.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NextIntlClientProvider } from "next-intl";

import { featuredDestinations } from "../../src/modules/catalog/index.ts";
import { destinationsHubHref, hubView } from "../../src/modules/geo/index.ts";
import { withActivePartnersProvider } from "../../src/modules/geo/partners.ts";
import { loadMessages } from "../../src/modules/i18n";
import { DestinationsGrid } from "../../src/modules/ui/home/DestinationsGrid.tsx";

const NAMESPACES = [
  "home",
  "destinations",
  "destinationsHub",
  "common",
] as const;

function render(node: React.ReactElement, locale: string): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, [...NAMESPACES])}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

/** The visible text of the rendered markup: tags stripped, entities decoded. */
function text(html: string): string {
  return html
    .replaceAll(/<[^>]*>/g, " ")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .replaceAll(/\s+/g, " ")
    .trim();
}

function chips(html: string): string[] {
  return [...html.matchAll(/data-fo-destination="([A-Z]{2})"/g)].map(
    (match) => match[1] ?? "",
  );
}

/** The hub link as the home page builds it: the hub's path and the hub's own count. */
function hubLink(locale: string) {
  const href = destinationsHubHref(locale);
  if (href === undefined) throw new Error("the hub is unpublished");
  return { href, count: hubView(locale).destinations.length };
}

describe("the home destinations block at featured size (AC-20, T-20)", () => {
  it.each(["en", "en-gb"] as const)(
    "%s: a chip for exactly featuredDestinations(), in its order, and no guide-only destination",
    async (locale) => {
      const featured = await featuredDestinations(locale);
      const html = render(
        <DestinationsGrid
          featured={featured}
          hub={hubLink(locale)}
          locale={locale}
        />,
        locale,
      );
      expect(chips(html)).toEqual(["FR", "DE", "IT", "NL", "PL", "RO", "ES"]);
      expect(chips(html)).toEqual([...featured]);
      // The 21 guide-only destinations have no chip.
      expect(html).not.toContain('data-fo-destination="AT"');
      expect(html).not.toContain('data-fo-destination="GB"');
      // The seven share one state: said once, as the caption, and no chip repeats it.
      expect(text(html).split("Ordering opens soon")).toHaveLength(2);
      expect(html).not.toContain("Waiting list open");
    },
  );

  it.each(["en", "en-gb"] as const)(
    "%s: then one link to the hub, stating the hub's own count of 28, after the chips",
    async (locale) => {
      const link = hubLink(locale);
      expect(link.count).toBe(28);
      const html = render(
        <DestinationsGrid
          featured={await featuredDestinations(locale)}
          hub={link}
          locale={locale}
        />,
        locale,
      );
      const all = html.slice(html.indexOf("data-fo-destinations-all"));
      expect(all).toContain(`href="/${locale}/send-flowers-to"`);
      expect(text(all)).toContain("See all 28 destinations");
      // On its own line under the row of chips.
      expect(html.indexOf("data-fo-destinations-all")).toBeGreaterThan(
        html.indexOf("data-fo-destination-chips"),
      );
    },
  );

  it("the hub link's number is the hub's count, so a 29th destination moves it with no copy change", () => {
    const html = render(
      <DestinationsGrid
        featured={["PL"]}
        hub={{ href: "/en/send-flowers-to", count: 29 }}
        locale="en"
      />,
      "en",
    );
    expect(text(html)).toContain("See all 29 destinations");
    const one = render(
      <DestinationsGrid
        featured={["PL"]}
        hub={{ href: "/en/send-flowers-to", count: 1 }}
        locale="en"
      />,
      "en",
    );
    expect(text(one)).toContain("See our 1 destination");
  });

  it("with no featured destination: eyebrow, heading, line and the hub link only (no caption, no row)", () => {
    const html = render(
      <DestinationsGrid featured={[]} hub={hubLink("en")} locale="en" />,
      "en",
    );
    expect(chips(html)).toEqual([]);
    expect(html).not.toContain("data-fo-destination-chips");
    expect(html).not.toContain("data-fo-destinations-state");
    expect(text(html)).toBe(
      [
        "Destinations",
        "Where we can send flowers",
        "We open one country at a time, and only when we can promise the same flowers and the same care.",
        "See all 28 destinations",
      ].join(" "),
    );
  });

  it("when the featured states differ, each chip carries its own state and there is no caption", async () => {
    // Fixture: Poland's delivery dates open through the partners seam (the board's "featured
    // states differ" frame, spec 043 AC-9's mixed half).
    const featured = await featuredDestinations("en");
    const html = await withActivePartnersProvider(
      { hasActivePartners: (iso2) => iso2 === "PL" },
      () =>
        render(
          <DestinationsGrid
            featured={featured}
            hub={hubLink("en")}
            locale="en"
          />,
          "en",
        ),
    );
    expect(chips(html)).toEqual(["FR", "DE", "IT", "NL", "PL", "RO", "ES"]);
    expect(html).not.toContain("data-fo-destinations-state");
    expect(text(html).split("Ordering opens soon")).toHaveLength(7);
    expect(text(html).split("Delivering now")).toHaveLength(2);
    expect(html).not.toContain("Waiting list open");
  });

  it("without a featured list (a gallery, a seam test) it draws every destination the provider lists", () => {
    const html = render(<DestinationsGrid locale="en" />, "en");
    expect(chips(html)).toHaveLength(28);
    expect(html).not.toContain("data-fo-destinations-all");
  });
});
