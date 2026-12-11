/**
 * The hubs' first screens (spec 004 §14 A23 R1–R6, clause 6; A24 clauses 2, 5 and 10; AC-35,
 * AC-37's state half, AC-38 for A1–A5, A8, P4 and P5; T-37, T-39, T-40; TASK-188).
 *
 * Unit half: the view model's facts (R2's lead, R3's links, R5's order, the deck) and the rendered
 * first screen read off server HTML. The viewport half (what lies inside the first viewport at
 * 1440 × 900, 1280 × 800 and 390 × 844, the gaps, the per-width priority image as the browser
 * loads it) is `tests/e2e/hub-first-screens.spec.ts`.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  type ListingOccasionEntry,
  type ListingView,
  listingView,
} from "../../src/modules/catalog";
// Two pure helpers of the view model, read where they live rather than widened into the barrel.
import {
  introSentences,
  nextOccasionsOf,
} from "../../src/modules/catalog/listing.ts";
import { CategoryHubPage } from "../../src/modules/catalog/ui/CategoryHubPage.tsx";
import { OccasionHubPage } from "../../src/modules/catalog/ui/OccasionHubPage.tsx";
import { OccasionsIndexPage } from "../../src/modules/catalog/ui/OccasionsIndexPage.tsx";
import { loadMessages } from "../../src/modules/i18n";
import { ledgerMeta } from "./support/approval.ts";

/**
 * The destinations hub reads spec 007's `corridorState()`; the R6 cases flip it per country here,
 * the way a `live` flip in the registry would, with no component change.
 */
const state = vi.hoisted(() => ({ live: new Set<string>() }));
vi.mock("../../src/modules/geo/corridor.ts", async (original) => {
  const actual =
    await original<typeof import("../../src/modules/geo/corridor.ts")>();
  return {
    ...actual,
    corridorState: (iso2: string, locale: string) =>
      state.live.has(iso2) ? "live" : actual.corridorState(iso2, locale),
  };
});
const { DestinationsHubPage } =
  await import("../../src/modules/geo/ui/DestinationsHubPage.tsx");

const FROM = "2026-10-18";
const NAMESPACES = [
  "home",
  "shop",
  "categoryHub",
  "occasionHub",
  "occasionsIndex",
  "breadcrumb",
  "catalog",
  "common",
  "a11y",
  "media",
  "occasions",
  "destinations",
  "destinationsHub",
  "footer",
  "meta",
] as const;

function render(node: ReactElement, locale = "en-gb"): string {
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

async function view(
  pageType: "categoryHub" | "occasionHub" | "occasionsIndex",
  entity?: string,
  locale = "en-gb",
): Promise<ListingView> {
  const built = await listingView(
    { locale, pageType, ...(entity === undefined ? {} : { entity }) },
    { from: FROM },
  );
  if (built === undefined) throw new Error(`${pageType} ${entity ?? ""}`);
  return built;
}

/** The attribute values of `name`, in document order. */
function hooks(html: string, name: string): readonly string[] {
  return [...html.matchAll(new RegExp(`${name}="([^"]*)"`, "gu"))].map(
    (match) => match[1] ?? "",
  );
}

const EN = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../../messages/en.json"), "utf8"),
) as Record<string, unknown>;
const EN_META = ledgerMeta("en") as Record<
  string,
  { reviewed: boolean; reviewedBy?: string; sourceHash: string }
>;

function valueOf(key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        typeof node === "object" && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      EN,
    );
}

const birthday = await view("occasionHub", "birthday");
const sympathy = await view("occasionHub", "sympathy");
const anniversary = await view("occasionHub", "anniversary");
const apology = await view("occasionHub", "i-am-sorry");
const roses = await view("categoryHub", "roses");
const bouquets = await view("categoryHub", "hand-tied-bouquets");
const index = await view("occasionsIndex");

describe("T-40: the approved hub strings, byte for byte (AC-38: A1–A5, A8; A24 clause 10 P4, P5)", () => {
  const APPROVED: Readonly<Record<string, string>> = {
    // A1
    "occasionHub.deck.birthday":
      "Bright flowers for the day itself, made by our florist in the town where they live.",
    // A2
    "categoryHub.h1": "{entity} to send abroad",
    // A3
    "occasionHub.productsHeading": "{entity} flowers",
    // A4
    "occasionHub.about.birthday.eyebrow": "About birthdays",
    "occasionHub.aboutHeading": "What people send",
    "categoryHub.about.roses.eyebrow": "About roses",
    "categoryHub.about.roses.heading": "Which rose says what",
    // A5
    "categoryHub.deck.roses":
      "Red for love, white for a loss, pink and orange for everything in between.",
    "categoryHub.deck.bouquet":
      "Tied by hand the morning they go, and handed over wrapped, ready for water.",
    "categoryHub.deck.plant": "Something that is still there next season.",
    // A8
    "occasionsIndex.eyebrow": "Every occasion, on every calendar",
    "occasionsIndex.undatedEyebrow": "Dated elsewhere",
    // A24 clause 10's `destinationsHub.phoneIntro` left this list when TASK-431 replaced its
    // "Seven countries in Europe" with the data's count (spec 007 §14 A-orchestrator-2026-11-01b);
    // its new text is pinned in `destinations-hub-count.test.tsx`.
    // `shop.card.noPrice` was deleted with the hubs' per-card line (spec 004 §14
    // A-founder-2026-10-19b clause 4; TASK-285).
    // A3's exception (open item (iii)): the shipped wording, under its own key
    "occasionHub.productsHeadingPlain": "Flowers for {entity}",
  };

  for (const [key, text] of Object.entries(APPROVED)) {
    it(`${key} is the approved text, ships unreviewed, and has no em dash`, () => {
      expect(valueOf(key)).toBe(text);
      // The founder attests with his own script; no agent sets `reviewed: true` (A23 clause 6).
      // Unreviewed, unless the founder's own `record-approval-batch5.py` run recorded it.
      const recorded =
        /^founder, \d{4}-\d{2}-\d{2}: ran record-approval-batch5\.py /u.test(
          EN_META[key]?.reviewedBy ?? "",
        );
      expect(EN_META[key]?.reviewed, key).toBe(recorded);
      expect(EN_META[key]?.sourceHash, key).toBe(
        createHash("sha256").update(text).digest("hex"),
      );
      expect(text).not.toMatch(/—/u);
    });
  }
});

// R1 (the band's register), R2 (the lead figure), R3 (the dated hub's first-screen date cards)
// and R4 (the category hub's destinations in the band) left with the band: the products-first hub
// (spec 008 §14 A-founder-2026-10-24a "Hubs", AC-89; TASK-388) draws the head, the picker and the
// grid, then the dates table, the copy and the destination rows. Their order and links are pinned
// in `catalog-hub-pages.test.tsx` and `catalog-hub-core-cards.test.tsx`.

describe("the deck and the about block (A23 clause 6, open item (iii))", () => {
  const deckOf = (html: string): string | undefined =>
    /<p[^>]*data-fo-hub-deck[^>]*>([^<]*)<\/p>/u.exec(html)?.[1];

  it("prints A1 on Birthday and A5 on roses", () => {
    expect(deckOf(render(<OccasionHubPage view={birthday} />))).toBe(
      valueOf("occasionHub.deck.birthday"),
    );
    expect(deckOf(render(<CategoryHubPage view={roses} />))).toBe(
      valueOf("categoryHub.deck.roses"),
    );
  });

  it("prints a verbatim sentence of the hub's own intro where no deck is approved", () => {
    const deck = deckOf(render(<OccasionHubPage view={sympathy} />));
    expect(deck).toBe(
      "Tell us the date you want and we will not deliver early, which matters more here than anywhere else.",
    );
    expect(introSentences(sympathy.intro ?? "")).toContain(deck);
  });

  it("prints no deck at all on a hub with neither", () => {
    expect(anniversary.hubDeck).toBeUndefined();
    expect(render(<OccasionHubPage view={anniversary} />)).not.toContain(
      "data-fo-hub-deck",
    );
  });

  it("moves the intro under the grid, under A4's pair where approved", () => {
    const html = render(<OccasionHubPage view={birthday} />);
    const grid = html.indexOf("data-fo-listing-grid");
    const about = html.indexOf("data-fo-hub-about");
    expect(about).toBeGreaterThan(grid);
    const block = html.slice(about);
    expect(block).toContain("About birthdays");
    expect(block).toContain("What people send");
    expect(block).toContain(birthday.intro?.slice(0, 40) ?? "-");
    // Bouquets: no eyebrow and no heading, the intro alone.
    const plain = render(<CategoryHubPage view={bouquets} />);
    const bouquetAbout = plain.slice(
      plain.indexOf("data-fo-hub-about"),
      plain.indexOf("data-fo-hub-destinations="),
    );
    expect(bouquetAbout).not.toMatch(/<h2/u);
    expect(bouquetAbout).not.toContain('class="eyebrow');
  });

  it("names the grid with A3, and keeps the shipped heading where A3 reads badly", () => {
    expect(render(<OccasionHubPage view={birthday} />)).toMatch(
      /<section aria-label="Birthday flowers" data-fo-hub-products/u,
    );
    // "I am sorry" carries no core product today, so its grid (and the name) is absent; with
    // cards the grid takes the shipped heading as its name.
    expect(apology.hubAbout?.plainProductsHeading).toBe(true);
    expect(
      render(
        <OccasionHubPage view={{ ...apology, hubItems: birthday.hubItems }} />,
      ),
    ).toContain('aria-label="Flowers for I am sorry"');
  });
});

describe("R5 (T-37): the occasions index's next six, in date order", () => {
  const entry = (
    key: string,
    nextDate: string | null,
    kind: "seasonal" | "evergreen" = "seasonal",
  ): ListingOccasionEntry => ({
    key,
    name: key,
    href: `/en/occasions/${key}`,
    kind,
    nextDate,
  });

  it("orders by date, not by name, and stops at six", () => {
    const collated = [
      entry("a-christmas", "2026-12-25"),
      entry("b-all-saints", "2026-11-01"),
      entry("c-birthday", null, "evergreen"),
      entry("d-name-day", null),
      entry("e-new-year", "2027-01-01"),
      entry("f-valentines", "2027-02-14"),
      entry("g-womens-day", "2027-03-08"),
      entry("h-grandparents", "2027-01-21"),
      entry("i-mothers-day", "2027-05-26"),
    ];
    expect(nextOccasionsOf(collated).map((row) => row.key)).toEqual([
      "b-all-saints",
      "a-christmas",
      "e-new-year",
      "h-grandparents",
      "f-valentines",
      "g-womens-day",
    ]);
  });

  it("is empty when no occasion is dated", () => {
    expect(nextOccasionsOf([entry("x", null)])).toEqual([]);
  });

  it("is the view's block, with the same dates the table prints", () => {
    const next = index.nextOccasions ?? [];
    expect(next.length).toBe(6);
    const dates = next.map((row) => row.nextDate ?? "");
    expect(dates).toEqual([...dates].sort());
    for (const row of next) {
      expect(
        index.occasions?.find((candidate) => candidate.key === row.key)
          ?.nextDate,
      ).toBe(row.nextDate);
    }
  });

  it("renders the block in the view's order, and nothing when there is none", () => {
    const html = render(<OccasionsIndexPage view={index} />);
    expect(hooks(html, "data-fo-next-occasion")).toEqual(
      (index.nextOccasions ?? []).map((row) => row.key),
    );
    const none: ListingView = { ...index };
    delete (none as { nextOccasions?: unknown }).nextOccasions;
    const empty = render(<OccasionsIndexPage view={none} />);
    expect(empty).not.toContain("data-fo-next-occasion");
    expect(empty).not.toContain("data-fo-occasions-next");
  });

  it("puts no image on the index (its LCP element is the `<h1>`)", () => {
    expect(render(<OccasionsIndexPage view={index} />)).not.toMatch(/<img/u);
  });
});

describe("R6 (T-37, T-39) and spec 051 A-orchestrator-2026-12-11a items 1 and 3: the destinations hub states the state per row", () => {
  const GUIDE = "Ordering opens soon";
  const WAITING = "Waiting list open";
  const LIVE = "Delivering now";
  /** The seven priced destinations; spec 051's 21 are guide-only (no pricing record). */
  const PRICED = ["PL", "DE", "FR", "ES", "IT", "RO", "NL"];

  function renderHub(locale = "en-gb"): string {
    return render(<DestinationsHubPage locale={locale} />, locale);
  }
  /** Each region row's code and its state line's words, in document order. */
  const rowStates = (
    html: string,
  ): readonly { readonly iso2: string; readonly state: string }[] =>
    [
      ...html.matchAll(
        /<li data-fo-hub-destination="([A-Z]{2})" data-fo-hub-linked="(?:true|false)">([\s\S]*?)<\/li>/gu,
      ),
    ].map((match) => ({
      iso2: match[1] ?? "",
      state: (
        /data-fo-hub-state="[^"]*"[^>]*><span[^>]*><\/span>([^<]*)</u.exec(
          match[2] ?? "",
        )?.[1] ?? ""
      )
        .replace(/<[^>]+>/gu, "")
        .trim(),
    }));

  it("says each destination's own state on its row, and has no shared caption (en, en-gb)", () => {
    state.live.clear();
    for (const locale of ["en", "en-gb"]) {
      const html = renderHub(locale);
      expect(html, locale).not.toContain("data-fo-hub-state-caption");
      const rows = rowStates(html);
      // Every destination once, in the four regions (spec 051 AC-19).
      expect(rows, locale).toHaveLength(28);
      for (const row of rows) {
        expect(row.state, `${locale} ${row.iso2}`).toBe(
          PRICED.includes(row.iso2) ? GUIDE : WAITING,
        );
      }
      expect(html, locale).not.toContain(LIVE);
      expect(html, locale).not.toMatch(/<img/u);
    }
  });

  it("lists a region with no guide in this locale as text rows with their state (Northern Europe)", () => {
    state.live.clear();
    const html = renderHub();
    const northern =
      /data-fo-hub-region="northernEurope"[\s\S]*?<\/section>/u.exec(
        html,
      )?.[0] ?? "";
    expect(hooks(northern, "data-fo-hub-destination")).toEqual([
      "DK",
      "EE",
      "FI",
      "IE",
      "LV",
      "LT",
      "SE",
      "GB",
    ]);
    expect(northern).not.toContain("<a ");
    expect(northern.split(WAITING)).toHaveLength(9);
  });

  it("says live on a live destination's row only, and the other rows keep their own state", () => {
    state.live = new Set(["PL"]);
    const html = renderHub();
    state.live.clear();
    expect(html).not.toContain("data-fo-hub-state-caption");
    for (const row of rowStates(html)) {
      expect(row.state, row.iso2).toBe(
        row.iso2 === "PL" ? LIVE : PRICED.includes(row.iso2) ? GUIDE : WAITING,
      );
    }
    // Poland's one row says it, once: the jump list carries no state.
    expect(html.split(LIVE)).toHaveLength(2);
  });

  it("replaces the 28 pills with the four-region jump list: plain anchors to each section, the same members", () => {
    state.live.clear();
    const html = renderHub();
    expect(html).not.toContain("data-fo-hub-pill");
    expect(html).not.toContain("Region · ");
    const jumps = [
      ...html.matchAll(
        /<a [^>]*data-fo-hub-jump="([a-zA-Z]+)"[^>]*href="#([^"]+)"[^>]*>([\s\S]*?)<\/a>/gu,
      ),
    ];
    expect(jumps.map((match) => match[1])).toEqual([
      "westernEurope",
      "northernEurope",
      "southernEurope",
      "centralEasternEurope",
    ]);
    for (const [, region = "", anchor = "", inner = ""] of jumps) {
      // The anchor is the region section's own id, so the jump needs no script.
      expect(html, region).toMatch(
        new RegExp(
          `<section [^>]*data-fo-hub-region="${region}" id="${anchor}"`,
          "u",
        ),
      );
      const section =
        new RegExp(
          `data-fo-hub-region="${region}"[\\s\\S]*?</section>`,
          "u",
        ).exec(html)?.[0] ?? "";
      const members = [
        ...section.matchAll(
          /data-fo-hub-destination="[A-Z]{2}"[\s\S]*?<span[^>]*class="display[^"]*"[^>]*>([^<]+)<\/span>/gu,
        ),
      ].map((match) => match[1]);
      // The jump row names exactly the section's members, in its order.
      expect(inner.replace(/<[^>]+>/gu, "|"), region).toContain(
        members.join(" · "),
      );
    }
    // The phone line counts the same list (spec 007 AC-37; spec 051 AC-19).
    expect(html).toContain(
      "28 countries. For each one we write a guide first, then open ordering.",
    );
  });
});
