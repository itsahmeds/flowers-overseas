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

describe("R6 (T-37, T-39) and spec 043 AC-9: the destinations hub's state, said once", () => {
  const GUIDE = "Ordering opens soon";
  const LIVE = "Delivering now";
  const ALL = ["PL", "DE", "FR", "ES", "IT", "RO", "NL"];

  function renderHub(locale = "en-gb"): string {
    return render(<DestinationsHubPage locale={locale} />, locale);
  }
  /** The caption's text, or `undefined` when the page has none. */
  const caption = (html: string): string | undefined => {
    const line = /data-fo-hub-state-caption[^>]*>([\s\S]*?)<\/p>/u.exec(
      html,
    )?.[1];
    return line?.replace(/<[^>]+>/gu, "");
  };
  /**
   * Every linked row's markup: the desktop region rows and the phone rows of the seven guides.
   * Spec 051's 21 are text rows until their guides exist (TASK-662 states the state per row).
   */
  const rows = (html: string): string[] => [
    ...[
      ...html.matchAll(
        /<li [^>]*data-fo-hub-destination="[A-Z]{2}" data-fo-hub-linked="true"[^>]*>([\s\S]*?)<\/li>/gu,
      ),
    ].map((match) => match[1] ?? ""),
    ...[
      ...html.matchAll(/data-fo-hub-row="[A-Z]{2}"[^>]*>([\s\S]*?)<\/a>/gu),
    ].map((match) => match[1] ?? ""),
  ];

  it("says the shared guide state once, as the caption, and on no row (en, en-gb)", () => {
    state.live.clear();
    for (const locale of ["en", "en-gb"]) {
      const html = renderHub(locale);
      expect(caption(html), locale).toBe(GUIDE);
      expect(html.split(GUIDE), locale).toHaveLength(2);
      expect(rows(html), locale).toHaveLength(14);
      for (const row of rows(html)) expect(row).not.toContain(GUIDE);
      expect(html, locale).not.toContain(LIVE);
      expect(html, locale).not.toMatch(/<img/u);
    }
  });

  it("says live on every guide's row once all seven are live, with no caption while spec 051's 21 are guides", () => {
    state.live = new Set(ALL);
    const html = renderHub();
    state.live.clear();
    // Spec 051's 21 have no guide and stay in the guide state, so the states differ.
    expect(caption(html)).toBeUndefined();
    expect(rows(html)).toHaveLength(14);
    for (const row of rows(html)) expect(row).toContain(LIVE);
  });

  it("gives every row its own state and drops the caption when the states differ", () => {
    state.live = new Set(["PL"]);
    const html = renderHub();
    state.live.clear();
    expect(caption(html)).toBeUndefined();
    const all = rows(html);
    expect(all).toHaveLength(14);
    for (const row of all) {
      expect(row.includes(LIVE) !== row.includes(GUIDE)).toBe(true);
    }
    // Poland's two rows (region and phone) and its pill say it is live.
    expect(html.split(LIVE)).toHaveLength(4);
  });

  it("gives a live destination its live state, and a guide never reads as live", () => {
    state.live = new Set(["PL"]);
    const html = renderHub();
    state.live.clear();
    const pills = [
      ...html.matchAll(
        /data-fo-hub-pill="([A-Z]{2})"[^>]*>([\s\S]*?)<\/(?:a|span)><\/li>/gu,
      ),
    ].map((match) => ({
      iso2: match[1],
      text: (match[2] ?? "").replace(/<[^>]+>/gu, " "),
    }));
    // All 28 pills; spec 051's 21 are text pills.
    expect(pills).toHaveLength(28);
    for (const pill of pills) {
      expect(pill.text.includes(LIVE), pill.iso2).toBe(pill.iso2 === "PL");
    }
  });

  it("lists the same destinations, in the same order, with the same links, as the page below", () => {
    state.live.clear();
    const html = renderHub();
    const pills = hooks(html, "data-fo-hub-pill");
    const rows = hooks(html, "data-fo-hub-row");
    expect(pills).toEqual([
      "AT",
      "BE",
      "BG",
      "HR",
      "CY",
      "CZ",
      "DK",
      "EE",
      "FI",
      "FR",
      "DE",
      "GR",
      "HU",
      "IE",
      "IT",
      "LV",
      "LT",
      "LU",
      "MT",
      "NL",
      "PL",
      "PT",
      "RO",
      "SK",
      "SI",
      "ES",
      "SE",
      "GB",
    ]);
    // The linked phone rows are the seven guides, in the pills' order.
    expect(rows).toEqual(pills.filter((iso2) => ALL.includes(iso2)));
    // The phone line counts the same list (spec 007 AC-37; TASK-431).
    expect(html).toContain(
      `${pills.length} countries, each with a guide we wrote ourselves.`,
    );
  });
});
