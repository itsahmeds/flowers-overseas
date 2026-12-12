/**
 * The all-destinations hub: view model, grouping, the two destination states and the data flip
 * (spec 007 §5.3, §6, AC-7, AC-17, AC-20; **T-08**, T-21; TASK-092).
 *
 * Three properties are pinned here, because each is a way the page could lie:
 *
 *  1. **A destination is a link iff its page exists in this locale.** `en`/`en-gb` have seven
 *     authored guides; `de`/`pl` have none (§13 Q1), so the German and Polish hubs render the
 *     same seven destinations as text and link nothing. A link that ignored the locale would be
 *     a link to the router's own 404 (spec 004 AC-14).
 *  2. **The grouping is spec 051 §2.6's four regions** (which replaced the founder's 2026-09-15
 *     ruling (b)), in its order, with the order *inside* a group coming from `collator(locale)`
 *     over the translated names; a region with no guide in the locale still lists its members as
 *     text, and only a locale with no guide at all renders the empty state instead (T-19).
 *  3. **The flip is data.** Unpublishing a country's guide removes its URL and its link from the
 *     hub, the finder and the grid at once, through the same predicate and with no template edit
 *     (AC-7's "a new country is data"; the `git diff --stat src/app` half of T-08 is recorded in
 *     the PR body, because a test cannot prove a diff that was never made).
 */
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  COUNTRIES,
  countryRegions,
  deliveryDatesOpen,
} from "../../src/config/countries.ts";
import { isPublished } from "../../src/config/site-links.ts";
import { DestinationsHubPage, hubView } from "../../src/modules/geo/index.ts";
import { loadMessages } from "../../src/modules/i18n/messages.ts";
import { DestinationsGrid } from "../../src/modules/ui/home/DestinationsGrid.tsx";

const LOCALES = ["en", "en-gb", "de", "pl"] as const;

/** `alternatesFor()` refuses a non-`https` origin, so the cluster assertions use the real one. */
const BASE_URL = "https://flowersoverseas.com";

/** The destinations whose guide is published: the seven (spec 051's 21 are text until theirs). */
const PUBLISHED = COUNTRIES.filter((country) => country.guidePublished);

/** Every namespace the hub resolves — the page is server-rendered, so it gets the catalogue. */
function render(locale: string): string {
  const messages = loadMessages(locale, [
    "meta",
    "a11y",
    "common",
    "breadcrumb",
    "destinations",
    "destinationsHub",
  ]);
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <DestinationsHubPage locale={locale} />
    </NextIntlClientProvider>,
  );
}

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]*)"/g)].map((match) => match[1] ?? "");
}

function text(html: string): string {
  return html.replaceAll(/<[^>]+>/g, " ").replaceAll(/\s+/g, " ");
}

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("../../src/config/countries.ts");
});

describe("the hub's view model (AC-20)", () => {
  it("lists every destination in every locale, and links only the ones with a page", () => {
    for (const locale of LOCALES) {
      const view = hubView(locale, (nameKey) => nameKey);
      expect(view.destinations.map((d) => d.iso2).sort(), locale).toEqual(
        COUNTRIES.map((country) => country.iso2).sort(),
      );
      const linked = view.destinations.filter((d) => d.href !== undefined);
      if (locale === "de" || locale === "pl") {
        // §13 Q1: no human has written a German or Polish guide, so there is no page to link.
        expect(linked, locale).toEqual([]);
        expect(view.empty, locale).toBe(true);
        expect(view.regions, locale).toEqual([]);
        expect(view.anyReviewed, locale).toBe(false);
      } else {
        // Spec 051: the 21 new destinations are listed as text until their guides are published.
        expect(linked.length, locale).toBe(
          COUNTRIES.filter((country) => country.guidePublished).length,
        );
        expect(view.empty, locale).toBe(false);
        expect(view.anyReviewed, locale).toBe(true);
      }
    }
  });

  it("groups the destinations the way the founder ruled, in that order", () => {
    const view = hubView("en", (nameKey) => nameKey);
    // Spec 051 §2.6's four, in that order: a locale that links anything draws every region with
    // a member, Northern Europe's rows as text until a guide exists (TASK-662 redraws the hub).
    expect(view.regions.map((region) => region.region)).toEqual([
      "westernEurope",
      "northernEurope",
      "southernEurope",
      "centralEasternEurope",
    ]);
    const members = (region: string): string[] =>
      view.regions
        .find((candidate) => candidate.region === region)
        ?.destinations.map((destination) => destination.iso2) ?? [];
    // Spec 051 §2.6: a region with a page here lists every member, linked or as text.
    expect(members("westernEurope").sort()).toEqual([
      "AT",
      "BE",
      "DE",
      "FR",
      "LU",
      "NL",
    ]);
    expect(members("northernEurope").sort()).toEqual([
      "DK",
      "EE",
      "FI",
      "GB",
      "IE",
      "LT",
      "LV",
      "SE",
    ]);
    expect(members("southernEurope").sort()).toEqual([
      "CY",
      "ES",
      "GR",
      "HR",
      "IT",
      "MT",
      "PT",
      "SI",
    ]);
    expect(members("centralEasternEurope").sort()).toEqual([
      "BG",
      "CZ",
      "HU",
      "PL",
      "RO",
      "SK",
    ]);
  });

  it("orders each group by `collator(locale)` over the reader's own names, not the registry", () => {
    const names: Readonly<Record<string, string>> = {
      "destinations.at.name": "Österreich",
      "destinations.be.name": "Belgien",
      "destinations.fr.name": "Frankreich",
      "destinations.de.name": "Deutschland",
      "destinations.lu.name": "Luxemburg",
      "destinations.nl.name": "Niederlande",
    };
    const view = hubView("en", (nameKey) => names[nameKey] ?? nameKey);
    const western = view.regions.find(
      (region) => region.region === "westernEurope",
    );
    expect(western?.destinations.map((d) => d.iso2)).toEqual([
      "BE",
      "DE",
      "FR",
      "LU",
      "NL",
      "AT",
    ]);
  });

  it("carries the guide's own authored teaser, and nothing for a destination without one", () => {
    const view = hubView("en", (nameKey) => nameKey);
    const pl = view.destinations.find((d) => d.iso2 === "PL");
    expect(pl?.teaser).toBeTypeOf("string");
    expect((pl?.teaser ?? "").length).toBeGreaterThan(0);
    for (const destination of hubView("de", (nameKey) => nameKey)
      .destinations) {
      expect(destination.teaser, destination.iso2).toBeUndefined();
    }
  });

  it("carries a breadcrumb whose leaf is the hub itself and is never a link", () => {
    const view = hubView("en", (nameKey) => nameKey);
    expect(view.breadcrumb.map((crumb) => crumb.labelKey)).toEqual([
      "common.homeLink",
      "breadcrumb.destinations",
    ]);
    expect(view.breadcrumb[0]?.href).toBe("/en");
    expect(view.breadcrumb[1]?.href).toBeUndefined();
    expect(view.breadcrumb[1]?.current).toBe(true);
  });

  it("publishes the hub's own link id, so the footer and the breadcrumb may link it", () => {
    expect(isPublished("destinations")).toBe(true);
    expect(hubView("pl", (nameKey) => nameKey).path).toBe("/pl/wyslij-kwiaty");
    expect(hubView("de", (nameKey) => nameKey).path).toBe(
      "/de/blumen-verschicken",
    );
  });
});

/**
 * Spec 051 T-19 (AC-19; A-orchestrator-2026-12-11a items 1 and 3; TASK-662): `hubView()` with a
 * stub name function lists all 28 under the four regions in §2.6's order, each region's rows in
 * collation order, each row a link iff its guide exists in the locale, and the state per row.
 */
describe("spec 051 T-19: the hub at 28", () => {
  const PRICED = new Set(["PL", "DE", "FR", "ES", "IT", "RO", "NL"]);

  it("lists 28 under the four regions, in order, each region sorted by the stub's names", () => {
    // A stub that sorts by code reversed: the order must follow the names, never the registry.
    const stub = (nameKey: string): string =>
      [...(nameKey.split(".")[1] ?? "")].reverse().join("");
    for (const locale of ["en", "en-gb"]) {
      const view = hubView(locale, stub);
      expect(view.destinations, locale).toHaveLength(28);
      expect(
        view.regions.map((region) => region.region),
        locale,
      ).toEqual([
        "westernEurope",
        "northernEurope",
        "southernEurope",
        "centralEasternEurope",
      ]);
      for (const region of view.regions) {
        const names = region.destinations.map((d) =>
          stub(`x.${d.iso2.toLowerCase()}`),
        );
        expect(names, `${locale} ${region.region}`).toEqual(
          [...names].sort((a, b) => a.localeCompare(b, "en")),
        );
      }
      expect(
        view.regions.flatMap((region) => region.destinations).length,
        locale,
      ).toBe(28);
    }
  });

  it("links a row iff its guide exists in the locale, and states each row's own state", () => {
    for (const locale of ["en", "en-gb"]) {
      const view = hubView(locale, (nameKey) => nameKey);
      for (const destination of view.destinations) {
        const published = PUBLISHED.some(
          (country) => country.iso2 === destination.iso2,
        );
        expect(destination.href !== undefined, destination.iso2).toBe(
          published,
        );
        expect(destination.stateKey, `${locale} ${destination.iso2}`).toBe(
          PRICED.has(destination.iso2)
            ? "destinations.state.guideNotDelivering"
            : "destinations.state.waitingList",
        );
      }
    }
  });

  it("keeps the region with no guide in the locale, as text rows (Northern Europe before its batch)", () => {
    const northern = hubView("en-gb", (nameKey) => nameKey).regions.find(
      (region) => region.region === "northernEurope",
    );
    expect(northern?.destinations).toHaveLength(8);
    expect(northern?.destinations.every((d) => d.href === undefined)).toBe(
      true,
    );
    const html = render("en-gb");
    const section =
      /data-fo-hub-region="northernEurope"[\s\S]*?<\/section>/u.exec(
        html,
      )?.[0] ?? "";
    expect([...section.matchAll(/data-fo-hub-linked="false"/gu)]).toHaveLength(
      8,
    );
    expect(section).toContain("<h2");
    expect(section).not.toContain("href=");
  });
});

describe("the hub, rendered (T-08, AC-19, AC-20)", () => {
  it("renders one `h1`, the intro and one region section per group in `en`", () => {
    const html = render("en");
    expect([...html.matchAll(/<h1/g)]).toHaveLength(1);
    expect(text(html)).toContain("Where we can send flowers");
    // Spec 051 §2.6's four, Northern Europe too: its eight rows are text until a guide exists.
    expect(
      [...html.matchAll(/data-fo-hub-region="([A-Za-z]+)"/g)].map(
        (match) => match[1],
      ),
    ).toEqual([
      "westernEurope",
      "northernEurope",
      "southernEurope",
      "centralEasternEurope",
    ]);
    expect([...html.matchAll(/<h2/g)]).toHaveLength(countryRegions.length);
    for (const country of COUNTRIES) {
      expect(html, country.iso2).toContain(
        `data-fo-hub-destination="${country.iso2}"`,
      );
    }
    expect(html).not.toContain("data-fo-hub-empty");
  });

  it("links every destination that has a page, as a real `<a>`", () => {
    const html = render("en");
    for (const country of PUBLISHED) {
      expect(html, country.iso2).toContain(
        `data-fo-hub-destination="${country.iso2}"`,
      );
    }
    expect([...html.matchAll(/data-fo-hub-linked="true"/g)]).toHaveLength(
      PUBLISHED.length,
    );
    // Besides the breadcrumb's home crumb and the four region jumps (in-page anchors), every link
    // is a guide.
    const guides = hrefs(html).filter(
      (href) => href !== "/en" && !href.startsWith("#"),
    );
    expect(guides).toHaveLength(PUBLISHED.length);
    for (const href of guides) {
      expect(href).toMatch(/^\/en\/send-flowers-to\/[a-z-]+$/);
    }
    expect(hrefs(html).filter((href) => href.startsWith("#"))).toEqual(
      countryRegions.map((region) => `#hub-${region}`),
    );
  });

  it("draws a linked destination as one whole-tile `<a>`, named by the country alone", () => {
    // `docs/design/wireframes/all-destinations-{desktop,mobile}.dc.html`: the tile *is* the link
    // (`<a class="tile">`), it carries the canvas's chrome link treatment (no underline) and the
    // accent "Read the guide →" affordance, and its accessible name is the country name.
    const html = render("en");
    const tiles = [
      ...html.matchAll(
        /<li data-fo-hub-destination="([A-Z]{2})" data-fo-hub-linked="true"><a([^>]*)>/g,
      ),
    ];
    expect(tiles).toHaveLength(PUBLISHED.length);
    for (const [, iso2 = "", attributes = ""] of tiles) {
      expect(attributes, iso2).toContain(
        `aria-labelledby="hub-destination-${iso2.toLowerCase()}"`,
      );
      expect(attributes, iso2).toContain('href="/en/send-flowers-to/');
      expect(attributes, iso2).not.toContain("underline");
      // The element the name comes from is the country name, and it is visible text.
      expect(html, iso2).toContain(
        `id="hub-destination-${iso2.toLowerCase()}"`,
      );
    }
    expect(text(html)).toContain("Read the guide →");
  });

  it("renders a destination with no page as text plus one state line, never a link", () => {
    const html = render("de");
    expect(html).toContain("data-fo-hub-empty");
    expect([...html.matchAll(/data-fo-hub-linked="false"/g)]).toHaveLength(
      COUNTRIES.length,
    );
    // The only link target on the German hub is the breadcrumb's home crumb: in the trail, and
    // in the phone's back link to it (spec 004 §14 A24 clause 4 (e); TASK-195).
    expect(hrefs(html)).toEqual(["/de", "/de"]);
    expect(html).toMatch(/data-fo-back-link[^>]*href="\/de"/u);
    // The no-guide line in the page's own language (`de`'s agent draft, spec 003 §14 A15), read
    // from the catalogue up to its `{country}` argument rather than pinned as English.
    const noGuide = (
      loadMessages("de", ["destinationsHub"])["destinationsHub"] as {
        noGuide: string;
      }
    ).noGuide;
    const stem = noGuide.slice(0, noGuide.indexOf("{")).trim();
    expect(stem.length).toBeGreaterThan(10);
    expect(stem).not.toContain("We have not written");
    expect(text(html)).toContain(stem);
    // No region heading for a group with nothing to link to (§5.3's empty-group state).
    for (const region of countryRegions) {
      expect(html, region).not.toContain(`data-fo-hub-region="${region}"`);
    }
  });

  it("claims nothing: no price, no count, no photo, no featured section", () => {
    for (const locale of LOCALES) {
      const html = render(locale);
      const body = text(html);
      expect(body, locale).not.toMatch(/\d[\d\s.,]*\s?(?:zł|€|£|EUR|PLN|GBP)/u);
      expect(body, locale).not.toMatch(/same[- ]day/iu);
      expect(html, locale).not.toContain("<img");
      expect(html, locale).not.toContain("<input");
      expect(html, locale).not.toContain("<form");
      expect(body, locale).not.toMatch(/featured/iu);
    }
  });
});

describe("a new country is data (AC-7; T-08)", () => {
  it("removes a destination's link everywhere when its guide is unpublished", async () => {
    vi.doMock("../../src/config/countries.ts", async () => {
      const actual = await vi.importActual<
        typeof import("../../src/config/countries.ts")
      >("../../src/config/countries.ts");
      return {
        ...actual,
        // Germany's guide, withdrawn. Poland cannot be withdrawn this way: its registry `status`
        // is `live`, which is the other half of `plan/02` §5.1's existence rule.
        isGuidePublished: (iso2: string) => iso2 !== "DE",
      };
    });

    const {
      hubView: flipped,
      listCorridorPages,
      corridorAlternatePaths,
    } = await import("../../src/modules/geo/index.ts");
    const { alternatesFor } = await import("../../src/modules/i18n/index.ts");
    const view = flipped("en", (nameKey) => nameKey);
    const germany = view.destinations.find((d) => d.iso2 === "DE");

    expect(germany).toBeDefined();
    expect(germany?.href).toBeUndefined();
    expect(germany?.teaser).toBeUndefined();
    // The URL is gone from the built set too: one predicate, one answer.
    expect(listCorridorPages().filter((page) => page.iso2 === "DE")).toEqual(
      [],
    );
    // ...and so is the hreflang cluster: the same predicate feeds `corridorAlternatePaths()`, so
    // a withdrawn guide has no per-locale path left and `alternatesFor()` has nothing to
    // annotate. This is the hreflang half of AC-7, asserted rather than asserted-in-prose.
    expect(corridorAlternatePaths("DE")).toEqual({});
    expect(
      alternatesFor(
        { pathByLocale: corridorAlternatePaths("DE") },
        { baseUrl: BASE_URL },
      ),
    ).toEqual([]);
    // A country whose guide is still published keeps its cluster, so the flip is Germany's alone.
    expect(
      alternatesFor(
        { pathByLocale: corridorAlternatePaths("PL") },
        { baseUrl: BASE_URL },
      ).length,
    ).toBeGreaterThan(0);
    // Every other destination is untouched: each published guide keeps its link.
    expect(
      view.destinations
        .filter(
          (d) =>
            d.iso2 !== "DE" &&
            PUBLISHED.some((country) => country.iso2 === d.iso2),
        )
        .every((d) => d.href !== undefined),
    ).toBe(true);
  });

  it("puts the link back when the guide is published again, with no template edit", async () => {
    const {
      hubView: shipped,
      listCorridorPages,
      corridorAlternatePaths,
    } = await import("../../src/modules/geo/index.ts");
    const { alternatesFor } = await import("../../src/modules/i18n/index.ts");
    const germany = shipped("en", (nameKey) => nameKey).destinations.find(
      (d) => d.iso2 === "DE",
    );
    expect(germany?.href).toBe("/en/send-flowers-to/germany");
    expect(
      listCorridorPages().filter((page) => page.iso2 === "DE").length,
    ).toBeGreaterThan(0);
    // The hreflang entry comes back with the URL: `en` and `en-gb` both annotate Germany, and the
    // cluster each of them carries names the other and an `x-default`.
    const cluster = alternatesFor(
      { pathByLocale: corridorAlternatePaths("DE") },
      { baseUrl: BASE_URL },
    );
    expect(cluster.map((page) => page.url)).toEqual([
      `${BASE_URL}/en/send-flowers-to/germany`,
      `${BASE_URL}/en-gb/send-flowers-to/germany`,
    ]);
    for (const page of cluster) {
      expect(page.alternates.map((alternate) => alternate.hreflang)).toContain(
        "x-default",
      );
      expect(
        page.alternates.filter((alternate) =>
          alternate.href.endsWith("/en-gb/send-flowers-to/germany"),
        ).length,
      ).toBeGreaterThan(0);
    }
  });
});

/**
 * PR 174 item 6 (the live crawl, 2026-10-04): the home's Poland chip said "Delivering now" while
 * nobody can order. Delivery is claimed only where delivery dates are open
 * (`deliveryDatesOpen()`), on the home and on this hub alike, never on `status: "live"` alone.
 */
describe("no destination claims delivery before a florist is signed (PR 174 item 6)", () => {
  it.each(["en", "en-gb", "de", "pl"])(
    "%s: neither the home's destinations nor the hub print the delivering-now word",
    (locale) => {
      const messages = loadMessages(locale, [
        "meta",
        "a11y",
        "common",
        "breadcrumb",
        "destinations",
        "destinationsHub",
        "home",
      ]) as { destinations: { state: { deliveringNow: string } } };
      const claim = messages.destinations.state.deliveringNow;
      expect(claim, locale).not.toBe("");
      expect(deliveryDatesOpen("PL")).toBe(false);
      const home = renderToStaticMarkup(
        <NextIntlClientProvider locale={locale} messages={messages}>
          <DestinationsGrid locale={locale} />
        </NextIntlClientProvider>,
      );
      expect(home, `${locale} home`).toContain('data-fo-destination="PL"');
      expect(home, `${locale} home`).not.toContain(claim);
      expect(render(locale), `${locale} hub`).not.toContain(claim);
    },
  );
});

/**
 * The hub's `<h1>` is marked in the catalogue (`<em>send flowers</em>`) but the artboard draws it
 * upright, so the page strips the marker (TASK-231, breaker HOLE 1): a hub that rendered the
 * `<em>` would put an italic phrase on a heading the design draws plain.
 */
describe("the hub's h1 draws no italic phrase (TASK-231)", () => {
  it.each(LOCALES)(
    "%s: one <h1>, its exact words, and no <em> inside it",
    (locale) => {
      const html = render(locale);
      const h1s = [...html.matchAll(/<h1[^>]*>(.*?)<\/h1>/gu)];
      expect(h1s, locale).toHaveLength(1);
      const inner = h1s[0]?.[1] ?? "";
      // The catalogue's heading in that locale, with the italic marker stripped: the shipped
      // words, not an English literal (`de` and `pl` are drafts, spec 003 §14 A15).
      const h1 = (
        loadMessages(locale, ["destinationsHub"])["destinationsHub"] as {
          h1: string;
        }
      ).h1.replaceAll(/<\/?em>/gu, "");
      expect(h1, locale).toBe(
        locale === "de"
          ? "Wohin wir Blumen senden können"
          : locale === "pl"
            ? "Dokąd możemy wysłać kwiaty"
            : "Where we can send flowers",
      );
      expect(inner, locale).toBe(h1);
      expect(inner, locale).not.toContain("<em");
    },
  );
});
