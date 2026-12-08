/**
 * The locale home's hero and promise band (spec 004 §14 A21, AC-10, AC-14, AC-15; TASK-177, the
 * v3 hero by TASK-386). The sentence picker and its `/api/send` route left with TASK-543.
 *
 * Rendered with `react-dom/server` against the **real** `messages/*.json`, so the asserted copy is
 * the shipped copy in all four locales.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";

import { NextIntlClientProvider } from "next-intl";

import { bannedVoiceWordsIn } from "../../src/config/voice.ts";
import { loadMessages } from "../../src/modules/i18n";
import { DestinationsGrid } from "../../src/modules/ui/home/DestinationsGrid.tsx";
import { HomeFaq } from "../../src/modules/ui/home/HomeFaq.tsx";
import { HOME_BLEED, HomeHero } from "../../src/modules/ui/home/HomeHero.tsx";
import { HomeComingUp } from "../../src/modules/ui/home/HomeComingUp.tsx";
import { HomeOccasionTabs } from "../../src/modules/ui/home/HomeOccasionTabs.tsx";
import { HomePriceWords } from "../../src/modules/ui/home/HomePriceWords.tsx";
import { HomeSelection } from "../../src/modules/ui/home/HomeSelection.tsx";
import type { HomeView } from "../../src/modules/ui/home/home-view.ts";
import { HowItWorks } from "../../src/modules/ui/home/HowItWorks.tsx";
import { PROOF_FACTS, ProofRow } from "../../src/modules/ui/home/ProofRow.tsx";
import { ReviewsSection } from "../../src/modules/ui/home/ReviewsSection.tsx";
import { setMediaManifest } from "../../src/modules/ui/media/manifest.ts";

import { dayCountIn } from "../support/day-count.ts";

const LOCALES = ["en", "en-gb", "de", "pl"] as const;

/** The namespaces the hero, its picker and the promise band read. */
const NAMESPACES = [
  "home",
  "finder",
  "destinations",
  "destinationsHub",
  "corridor",
  "occasions",
  "nav",
  "trust",
  "faq",
  "media",
  "a11y",
  "common",
  "shop",
  "catalog",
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

/** The picker as `homeView()` hands it in: two buttons, two datalist names. */
const PICKER: HomeView["picker"] = {
  action: "/api/choose/en",
  chips: [
    { code: "fr", name: "France" },
    { code: "pl", name: "Poland" },
  ],
  datalist: ["France", "Poland"],
};

const hero = (locale: string, notOpen = true): string =>
  render(
    <HomeHero locale={locale} picker={PICKER} notOpen={notOpen} />,
    locale,
  );

/** The visible text of the rendered markup: tags stripped, entities decoded. */
function text(html: string): string {
  return html
    .replaceAll(/<[^>]*>/g, " ")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .replaceAll(/\s+/g, " ");
}

describe("the hero band, v3 (spec 004 §14 A-founder-2026-10-24a item 4.2; TASK-386)", () => {
  it("renders exactly one `<h1>`, and it is the reviewed headline", () => {
    const html = hero("en");

    expect([...html.matchAll(/<h1/g)]).toHaveLength(1);
    // The reviewed words, with the one italic phrase in `<em>` (TASK-231; spec 004 §14 A21), and
    // after its words motion 5's decorative underline (TASK-283), which adds no text.
    expect(html).toMatch(
      /<h1[^>]*>Flowers for someone <em data-fo-em="">far away\.<svg aria-hidden="true"[^>]*><path [^>]*><\/path><\/svg><\/em><\/h1>/,
    );
  });

  it("renders the eyebrow and the founder-reviewed proposition, byte for byte", () => {
    const rendered = text(hero("en"));

    expect(rendered).toContain("International flower delivery");
    // The founder, 2026-10-04: "dont say will just keep makes". The reviewed present-tense
    // sentence stays exactly as attested on 2026-09-09.
    expect(rendered).toContain(
      "Our florist in your recipient's town makes it and hands it over in person. We never ship a box.",
    );
    expect(rendered).not.toMatch(/\bwill make\b/u);
  });

  it("holds the picker: a GET form to the chooser with the shop buttons, the field and the remember line", () => {
    const html = hero("en");
    const form = /<form [^>]*>/u.exec(html)?.[0] ?? "";

    expect(form).toContain('action="/api/choose/en"');
    expect(form).toContain('method="get"');
    expect(form).toContain("data-fo-home-picker");
    // No history hook on the home: Back from the shop root returns here.
    expect(form).not.toContain("data-fo-choose=");
    expect(
      [...html.matchAll(/data-fo-choose-chip="([a-z]{2})"/gu)].map((m) => m[1]),
    ).toStrictEqual(["fr", "pl"]);
    const field = /<input [^>]*type="search"[^>]*>/u.exec(html)?.[0] ?? "";
    expect(field).toContain('name="to"');
    expect(field).toContain('list="fo-countries"');
    expect(text(html)).toContain("Where should the flowers go?");
    expect(text(html)).toContain("Show prices");
    expect(text(html)).toContain(
      "We will remember this country on this device. Change it any time under Sending to.",
    );
    // The header's "Send flowers" still lands on it.
    expect([...html.matchAll(/ id="send"/g)]).toHaveLength(1);
  });

  it("states that ordering is not open, and the no-money line once, beside the picker", () => {
    const html = hero("en");

    expect([...html.matchAll(/data-fo-no-money=""/gu)]).toHaveLength(1);
    expect(text(html)).toContain(
      "We show no price on this page, because the price depends on where the flowers are going.",
    );
    // Spec 043 AC-8: the not-open key's value, once, in `en` and `en-gb` (its first-viewport box
    // is `tests/e2e/home-v3-products.spec.ts`).
    for (const locale of ["en", "en-gb"]) {
      const lines = [
        ...hero(locale).matchAll(
          /<p [^>]*data-fo-home-state=""[^>]*>([^<]*)<\/p>/gu,
        ),
      ].map((match) => match[1]);
      expect(lines, locale).toEqual(["Ordering opens soon"]);
    }
    // With a destination open, the state line is data and leaves.
    expect(hero("en", false)).not.toContain("data-fo-home-state");
  });

  it("makes the photograph the LCP candidate from `md` up only, with one preload carrying that `media`", () => {
    const html = hero("en");

    expect(html).toContain('data-fo-media-asset="home-hero"');
    expect(html).toContain('fetchPriority="high"');
    expect([...html.matchAll(/rel="preload"/g)]).toHaveLength(1);
    expect(html).toMatch(
      /rel="preload"[^>]*media="\(min-width: 48rem\)"|media="\(min-width: 48rem\)"[^>]*rel="preload"/u,
    );
    // Below `md` the box is not drawn: no photograph above the first product on a phone.
    const box =
      /<div class="([^"]*)" data-fo-home-photo=/u.exec(html)?.[1] ?? "";
    expect(box.split(/\s+/u)).toEqual(
      expect.arrayContaining(["max-md:hidden", "h-[370px]"]),
    );
  });

  it("falls back to the captioned box and no `<img>` when the dataset has no photograph", () => {
    const previous = setMediaManifest({ assets: [], variants: [], alt: {} });
    try {
      const html = hero("en");

      expect(html).not.toContain("<img");
      expect(html).toContain('data-fo-media-slot="hero"');
      expect(html).toMatch(/data-fo-media-placeholder="[^"]+"/u);
    } finally {
      setMediaManifest(previous);
    }
  });

  it("draws one card with the airmail edge, the picker, and no round-1 device (A24 clause 7)", () => {
    const html = hero("en");

    expect([...html.matchAll(/airmail-edge/gu)]).toHaveLength(1);
    expect(html).toMatch(/<form [^>]*class="airmail-edge[^"]*"/u);
    expect(html).not.toContain("data-fo-postmark");
    expect(html).not.toContain("--tilt-");
  });

  it("puts the hero on the page frame: the logo's edge at every width (AC-31)", async () => {
    const layout = await import("../../src/modules/ui/primitives/layout.tsx");
    expect(layout.PAGE_FRAME).toContain(
      "max-w-[calc(var(--container-page)+2*var(--gutter))]",
    );
    expect(hero("en")).toContain(HOME_BLEED);
    expect(HOME_BLEED).toBe(
      "px-(--gutter-s) md:px-[max(var(--gutter),calc((100%-var(--container-page))/2))]",
    );
  });

  it("renders in every launch locale, with no sentence picker", () => {
    for (const locale of LOCALES) {
      const html = hero(locale);
      expect([...html.matchAll(/<h1/g)], locale).toHaveLength(1);
      expect(html, locale).not.toContain("data-fo-sentence");
    }
  });
});

describe("the promise band (AC-10's trust strip in v2, AC-15)", () => {
  const band = (locale: string): string => render(<ProofRow />, locale);

  it('renders three facts under the reviewed "Our promise" heading, the guarantee as the founder worded it', () => {
    const rendered = text(band("en"));

    expect(PROOF_FACTS).toHaveLength(3);
    expect(band("en")).toMatch(
      /<h2 id="promise-heading"[^>]*>Our <em data-fo-em="">promise<\/em><\/h2>/,
    );
    expect(rendered).toContain("Fresh-flower promise");
    expect(rendered).toContain(
      "If your flowers don't arrive fresh and in good condition, send us a photo within 72 hours of delivery and we'll replace them or refund you in full.",
    );
  });

  it("promises no day count and invents no number beyond the guarantee's 72 hours", () => {
    const rendered = text(band("en"));

    expect(rendered.replace("72 hours", "")).not.toMatch(/\d/);
    // Every locale, with the widened matcher: spelled numbers, words between, week words (H4).
    for (const locale of LOCALES) {
      expect(dayCountIn(text(band(locale))), locale).toBeUndefined();
    }
  });

  it("is round 2's three cards on paper, the guarantee first on leaf-wash, and no photo (TASK-196)", () => {
    const html = band("en");

    expect(html).not.toContain("surface-inverse");
    expect([...html.matchAll(/<li/g)]).toHaveLength(3);
    expect(
      /<li class="([^"]*)"[^>]*data-fo-trust-claim="guarantee"/u.exec(
        html,
      )?.[1],
    ).toContain("bg-leaf-wash");
    expect(html).not.toContain("<img");
  });

  it("draws as many desktop columns as it has facts, so no empty cell shows the rule colour", () => {
    // Baseline run 37171984787: with the price fact gone, a four-column grid left a blank
    // ink-muted cell at the inline end of the band.
    const list = /<ul class="([^"]*)"/.exec(band("en"))?.[1] ?? "";

    expect(list.split(/\s+/).filter((c) => /grid-cols-\d/.test(c))).toEqual([
      "grid-cols-1",
      `md:grid-cols-${String(PROOF_FACTS.length)}`,
    ]);
  });
});

describe("the home says nothing about VAT or delivery being included, but the one no-money line (founder, 2026-10-04; spec 004 §14 A-founder-2026-10-24a item 2)", () => {
  // "Every price includes VAT and delivery. dont write this on home": the home shows no price,
  // so no section of it may carry an inclusion claim, in any locale. One sentence is the later
  // ruling's: item 2 puts the reviewed `shop.hub.noMoney` once on every country-less page, the
  // home included ("Choose a destination and every price you see there includes VAT and
  // delivery"), which explains the absence rather than claiming a price. It is the one
  // `[data-fo-no-money]` element and is taken out before the sweep. The header's utility strip is
  // the chrome's (TASK-176) and is not rendered here.
  const views = new Map<string, HomeView>();
  beforeAll(async () => {
    const { homeView } = await import("../../src/modules/catalog/home.ts");
    for (const locale of LOCALES) views.set(locale, await homeView(locale));
  });
  const viewOf = (locale: string): HomeView => {
    const view = views.get(locale);
    if (view === undefined) throw new Error(`no view for ${locale}`);
    return view;
  };
  const withoutNoMoney = (html: string): string =>
    html.replace(/<p [^>]*data-fo-no-money=""[^>]*>[^<]*<\/p>/u, "");
  const home = (locale: string, withDates = true): string => {
    const view = viewOf(locale);
    return render(
      <>
        <HomeHero locale={locale} picker={view.picker} notOpen={view.notOpen} />
        <HomeSelection selection={view.selection} />
        <HomeOccasionTabs occasions={view.occasions} />
        <HomePriceWords bands={view.priceBands} />
        {withDates ? <HomeComingUp comingUp={view.comingUp} /> : null}
        <ReviewsSection locale={locale} />
        <DestinationsGrid locale={locale} />
        <HowItWorks short />
        <HomeFaq />
      </>,
      locale,
    );
  };

  /**
   * A token denylist per locale, over the rendered text (PR 174 breaker H3): any word that taxes,
   * VAT, an inclusion or a delivery charge would need, not a list of sentences someone might
   * write. The home's own copy is free to say "delivered" and "delivery": the founder's guarantee
   * does ("72 hours of delivery"), so delivery is denied only in the charge and inclusion forms.
   */
  const PRICE_TALK: Record<(typeof LOCALES)[number], RegExp> = {
    en: /\b(?:vat|tax|taxes|taxed|duty|duties|delivery (?:charge|fee|cost)s?|shipping|postage|includ\w* (?:\w+ )?delivery|delivery(?:'s| is| are)? included)\b/iu,
    "en-gb":
      /\b(?:vat|tax|taxes|taxed|duty|duties|delivery (?:charge|fee|cost)s?|shipping|postage|includ\w* (?:\w+ )?delivery|delivery(?:'s| is| are)? included)\b/iu,
    de: /MwSt|Mehrwertsteuer|Steuer|Abgabe|inkl\.|inklusive|inbegriffen|einschließlich|enthalten|zzgl|zuzüglich|Endpreis|Gesamtpreis|Versand|Zustellung|Porto|Gebühr|Lieferung(?:skosten)?\b|Lieferkosten/iu,
    pl: /\bVAT\b|podat|dostaw|wliczon|w cenie|opłat|koszt|zawiera(?:ją)? (?:dostaw|VAT)/iu,
  };

  it("renders no tax, VAT or delivery-charge word in any of the four locales (H3)", () => {
    for (const locale of LOCALES) {
      const html = home(locale);
      expect([...html.matchAll(/data-fo-no-money=""/gu)], locale).toHaveLength(
        1,
      );
      const rendered = text(withoutNoMoney(html));
      expect(rendered, locale).not.toMatch(PRICE_TALK[locale]);
      // The sections are really there, so the absence is not an empty render.
      expect(rendered.length, locale).toBeGreaterThan(1500);
    }
  });

  it("renders none of the price-claim messages, in any locale", () => {
    for (const locale of LOCALES) {
      const messages = loadMessages(locale, ["catalog", "nav"]) as {
        catalog: { price: Record<string, string> };
        nav: { utility: Record<string, string> };
      };
      const rendered = text(withoutNoMoney(home(locale)));
      const claims = [
        messages.nav.utility.pricesInclude ?? "",
        messages.catalog.price.inclusive ?? "",
      ];
      for (const claim of claims) {
        expect(claim, locale).not.toBe("");
        expect(rendered, `${locale}: ${claim}`).not.toContain(claim);
      }
    }
  });

  /**
   * The whole home, in the page's order, less "Coming up" (PR 174 breaker round 2, hole 4): its
   * occasions print real dates ("Fri 25 Dec"), which a day-count matcher reads as a count.
   * Everything else a reader sees on the home is swept.
   */
  it("promises no day count anywhere on the home, in any locale (hole 4)", () => {
    for (const locale of LOCALES) {
      // Element by element: a card's "… each one" beside the "Birthday" tab is two elements, not
      // a count of days, so a tag boundary breaks a match ("|" is no separator the matcher reads).
      const rendered = text(home(locale, false).replaceAll(/<[^>]*>/gu, " | "));
      expect(rendered.length, locale).toBeGreaterThan(1500);
      expect(dayCountIn(rendered), locale).toBeUndefined();
    }
  });

  it("the denylist bites on the breaker's sentences and spares the guarantee's own words", () => {
    expect("Lieferung und Steuern inklusive").toMatch(PRICE_TALK.de);
    expect("Cena obejmuje dostawę i podatek").toMatch(PRICE_TALK.pl);
    expect("delivery and tax included").toMatch(PRICE_TALK.en);
    expect("Prices include delivery and VAT").toMatch(PRICE_TALK.en);
    // PR 174 breaker round 3, hole 1.
    expect("every price includes local delivery and duties").toMatch(
      PRICE_TALK.en,
    );
    expect("Delivery's included.").toMatch(PRICE_TALK["en-gb"]);
    // PR 174 breaker round 2, hole 2: the paraphrases.
    expect("Endpreis: Zustellung und Abgaben inbegriffen.").toMatch(
      PRICE_TALK.de,
    );
    expect("Kurier i wszystkie opłaty w cenie.").toMatch(PRICE_TALK.pl);
    expect(
      "send us a photo within 72 hours of delivery and we'll replace them",
    ).not.toMatch(PRICE_TALK.en);
  });
});

describe("the copy obeys the brand voice (§14 A5)", () => {
  const BANNED = [
    "relay",
    "corridor",
    "partner",
    "third party",
    "third-party",
    "vendor",
    "anywhere in the world",
    "super fresh",
    "network",
  ];

  it("uses none of the nine banned words in any locale's home-page copy", () => {
    for (const locale of LOCALES) {
      const messages = loadMessages(locale, [
        "home",
        "finder",
        "trust",
        "faq",
        "occasions",
      ]);
      // Spec 004 §14 A22: the who option "my partner" is the one sanctioned use of "partner";
      // it is set aside by the voice register's own exception, scoped to its key.
      const home = messages.home as Record<string, unknown> & {
        sentence: Record<string, string>;
      };
      const who = home.sentence.who ?? "";
      expect(
        bannedVoiceWordsIn(who, { locale, messageKey: "home.sentence.who" }),
        `${locale}: home.sentence.who`,
      ).toStrictEqual([]);
      const serialised = JSON.stringify({
        ...messages,
        home: { ...home, sentence: { ...home.sentence, who: "" } },
      }).toLowerCase();
      for (const word of BANNED) {
        expect(serialised, `${locale}: ${word}`).not.toContain(word);
      }
    }
  });

  it("claims no delivery in Poland today and no country count", () => {
    const messages = JSON.stringify(loadMessages("en", ["finder", "home"]));
    expect(messages).not.toContain("Poland today");
    expect(messages).not.toMatch(/\b(seven|7) countries\b/i);
  });
});
