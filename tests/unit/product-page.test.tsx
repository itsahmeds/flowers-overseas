/**
 * The product page and its six primitives, rendered from the real `productView()` (spec 009 §2,
 * §5.3; AC-7's render half, AC-8, AC-9, AC-10, AC-21, AC-22, AC-23, AC-25; T-07 unit half, T-08,
 * T-09 unit half, T-10, T-21, T-22, T-23, T-25 unit half; TASK-126, TASK-127).
 *
 * **No fixture view and no mocked module.** Every view here is `productView()` over the committed
 * dataset: Poland's authored `operations` block makes its picker `preview`, the six other
 * destinations have none and are `unavailable`, and `withActivePartnersProvider` — the one seam
 * spec 007 gives for "a florist exists" — turns the same route's Poland page `live`. The clocks are
 * chosen for what they make the data do:
 *
 *  - `WOMENS_DAY_WEEK` is 09:00 Warsaw on Monday 1 March 2027, the drawing's own clock: the
 *    fourteen-day window holds Women's Day (Monday 8 March), an authored `peak_day` row of
 *    `dateSurcharges("PL", …)`, so a **selectable surcharged date** exists in `live`. The FX
 *    snapshot is stale by then, so the page quotes the destination's own currency (`fallback`).
 *  - `IN_WINDOW` is inside the committed ECB snapshot's window, so `en` converts (`converted`).
 *
 * The page is mounted exactly as the route mounts it (`mount()` below): `ProductPage` with spec
 * 008's breadcrumb and spec 007's delivery facts in its two slots.
 *
 * Every money expectation is **derived**, never typed: a chip's expected text is the difference of
 * two `priceProjection()` calls, an add-on's is its `AddonLine.price`, the total is the view's own
 * `displayPrice`. A component that printed a hard-coded fee, or computed one, goes red here.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { NextIntlClientProvider, createTranslator } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { COUNTRY_CODES } from "../../src/config/countries.ts";
import {
  ListingBreadcrumb,
  type ProductView,
  priceEquivalents,
  priceProjection,
  productView,
} from "../../src/modules/catalog";
import { dateSurcharges } from "../../src/modules/catalog/pricing/resolve.ts";
import { getProduct } from "../../src/modules/catalog/read.ts";
import {
  infoPageExists,
  infoPagePath,
  infoPageView,
} from "../../src/modules/content";
import type { PickerState } from "../../src/modules/geo/delivery/types.ts";
import { withActivePartnersProvider } from "../../src/modules/geo/partners.ts";
import { formatDate, formatMoney, loadMessages } from "../../src/modules/i18n";
import {
  CHOSEN_DATE_SELECTOR,
  CHOSEN_SIZE_SELECTOR,
  FEE_ROW_SELECTOR,
  type SayCarrier,
  sayFor,
  showSelection,
  TIER_SLOT_SELECTOR,
} from "../../src/modules/ui/product/DateAndTierEnhancer.ts";
import {
  ProductPage,
  type ProductPageProps,
} from "../../src/modules/ui/product/ProductPage.tsx";
import { CHECKOUT_START_PATH } from "../../src/config/checkout-entry.ts";
import { PRODUCT_SELECT_PATH } from "../../src/config/product-select.ts";
import { checkoutEntryFor } from "../../src/modules/geo";
import { zoneCity } from "../../src/modules/ui/product/labels.ts";
import { equivalentsMessageValues } from "../../src/modules/ui/shop/equivalents.ts";
import { lcpNominations } from "../support/lcp-nomination.ts";
import { listingHonestyViolations, textOf } from "../support/listing-honesty";

const LOCALES = ["en", "en-gb", "de", "pl"] as const;
type Locale = (typeof LOCALES)[number];

/** 09:00 Europe/Warsaw, Monday 1 March 2027 — Women's Day (8 March) is in the window. */
const WOMENS_DAY_WEEK = new Date("2027-03-01T08:00:00Z");
/** 15:30 Europe/Warsaw, the same Monday: past the 14:00 cutoff, so today closes as `pastCutoff`. */
const PAST_CUTOFF = new Date("2027-03-01T14:30:00Z");
/** Wednesday 9 September 2026, 09:00 Warsaw — inside the committed FX snapshot's window. */
const IN_WINDOW = new Date("2026-09-09T07:00:00Z");

const AMBER = "FO-BQ-001"; // three tiers, photographed
const ANTHURIUM = "FO-PT-005"; // one tier, photographed since TASK-168
const VASED = "FO-AR-002"; // ships in a vase, photographed since TASK-168

const NAMESPACES = [
  "product",
  "delivery",
  "catalog",
  "corridor",
  "breadcrumb",
  "shop",
  "media",
  "a11y",
  "destinations",
  "occasions",
  "common",
  "nav",
] as const;

const partnered = { hasActivePartners: (iso2: string) => iso2 === "PL" };

type ViewOptions = Partial<Parameters<typeof productView>[1]>;

async function viewOf(
  locale: string,
  countryIso: string,
  sku: string,
  options: ViewOptions = {},
): Promise<ProductView> {
  const view = await productView(
    { locale, countryIso, sku },
    { parameterised: false, productLinks: true, ...options },
  );
  if (view === undefined) {
    throw new Error(`${locale}/${countryIso}/${sku} must be a page`);
  }
  return view;
}

/**
 * A real view with the product's media removed: the gallery as `productView()` builds it for a
 * product with no approved, alt-texted asset. Since TASK-168 approved photo batch 2 every
 * committed product has a photograph, so a no-photograph case builds its subject here and asserts
 * it started from a photographed view, so the removal is what the case measures.
 */
function withoutMedia(view: ProductView): ProductView {
  expect(view.gallery.kind).toBe("photos");
  return { ...view, gallery: { kind: "placeholder" } };
}

function liveViewOf(
  locale: string,
  sku: string,
  options: ViewOptions = {},
): Promise<ProductView> {
  return withActivePartnersProvider(partnered, () =>
    viewOf(locale, "PL", sku, options),
  );
}

/** The checkout entry a production route hands the page for `view` (spec 010 §5.3, AC-5). */
function routeEntry(view: ProductView): ProductPageProps["checkout"] {
  return {
    entry: checkoutEntryFor(view.delivery.state, { environment: "production" }),
    action: CHECKOUT_START_PATH,
  };
}

/**
 * The page as the route mounts it: the breadcrumb slot is the route's own component. Without
 * `checkout` it renders no checkout entry (the status pill), as before TASK-206.
 */
function mount(
  view: ProductView,
  checkout?: ProductPageProps["checkout"],
): ReactElement {
  return (
    <ProductPage
      breadcrumb={<ListingBreadcrumb crumbs={view.breadcrumb} />}
      {...(checkout === undefined ? {} : { checkout })}
      view={view}
    />
  );
}

function render(
  view: ProductView,
  checkout?: ProductPageProps["checkout"],
): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={view.locale}
      messages={loadMessages(view.locale as Locale, [...NAMESPACES])}
      timeZone="UTC"
    >
      {mount(view, checkout)}
    </NextIntlClientProvider>,
  );
}

function readable(html: string): string {
  return textOf(
    html
      .replaceAll("&#x27;", "'")
      .replaceAll("&quot;", '"')
      .replaceAll("&amp;", "&"),
  );
}

/** One chip's markup: from its `<label data-fo-date=…>` to its closing `</label>`. */
function chips(html: string): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  for (const match of html.matchAll(
    /<label[^>]*data-fo-date="(\d{4}-\d{2}-\d{2})"[\s\S]*?<\/label>/gu,
  )) {
    found.set(match[1] ?? "", match[0]);
  }
  return found;
}

/**
 * A closed chip's own reason as v3's buy column prints it (TASK-197): not inside the chip but on
 * the caption line under the row that the chip's radio names in `aria-labelledby`, beside the
 * date it closes. Returns the reason's text and the caption line's whole text.
 */
function ownReason(
  html: string,
  date: string,
): { readonly reason: string; readonly line: string } {
  const chip = chips(html).get(date) ?? "";
  const ids = /aria-labelledby="([^"]+)"/u.exec(chip)?.[1]?.split(" ") ?? [];
  const id = ids.find((candidate) => candidate !== `date-${date}`) ?? "";
  const reason = readable(
    new RegExp(`id="${id}"[^>]*>([^<]+)<`, "u").exec(html)?.[1] ?? "",
  );
  const line = readable(
    new RegExp(
      `<p[^>]*data-fo-date-why-line[^>]*>((?:(?!</p>)[\\s\\S])*id="${id}"[\\s\\S]*?)</p>`,
      "u",
    ).exec(html)?.[1] ?? "",
  );
  return { reason, line };
}

/** The markup between `data-fo-<block>` and the end of its element's subtree, approximately. */
function block(html: string, marker: string): string {
  const start = html.indexOf(marker);
  if (start === -1) return "";
  const open = html.lastIndexOf("<", start);
  const tag = /^<([a-z]+)/u.exec(html.slice(open))?.[1] ?? "div";
  let depth = 0;
  const re = new RegExp(`<(/?)${tag}[\\s>]`, "gu");
  re.lastIndex = open;
  for (let hit = re.exec(html); hit !== null; hit = re.exec(html)) {
    depth += hit[1] === "/" ? -1 : 1;
    if (depth === 0) return html.slice(open, html.indexOf(">", hit.index) + 1);
  }
  return html.slice(open);
}

/** Every run of white space (the formatter's no-break spaces included) as one plain space. */
const spaced = (text: string): string => text.replace(/\s+/gu, " ");

/** The page without its `hidden` surcharge lines: the summary lines of the dates not chosen. */
const shown = (html: string): string =>
  html.replaceAll(
    /<div[^>]*data-fo-fee-date="[^"]*"[^>]*hidden=""[^>]*>[\s\S]*?<\/div>/gu,
    "",
  );

const decode = (text: string): string =>
  text.replaceAll("&#x27;", "'").replaceAll("&amp;", "&");

/* -------------------------------------------------------------------------- */
/* AC-8 — three states, chosen by data, one template.                         */
/* -------------------------------------------------------------------------- */

describe("AC-8: the picker says only what the destination's data allows, in one template", () => {
  it("renders `unavailable` for every destination with no `operations` block, in four locales", async () => {
    let checked = 0;
    for (const locale of LOCALES) {
      for (const iso2 of COUNTRY_CODES) {
        const view = await productView(
          { locale, countryIso: iso2, sku: AMBER },
          { parameterised: false },
        );
        if (view === undefined || view.delivery.state !== "unavailable") {
          continue;
        }
        const html = render(view);
        expect(html, `${locale}/${iso2}`).toContain(
          'data-fo-picker-state="unavailable"',
        );
        expect(chips(html).size, `${locale}/${iso2}: dates`).toBe(0);
        expect(html, `${locale}/${iso2}: cutoff`).not.toContain(
          "data-fo-cutoff",
        );
        expect(html, `${locale}/${iso2}: radios`).not.toContain('name="date"');
        checked += 1;
      }
    }
    // Six destinations have no `operations` block; Poland has one. Four locales each.
    expect(checked).toBe(6 * LOCALES.length);
  });

  it("renders Poland as `preview`: the full grid, nothing selectable, the preview notice", async () => {
    for (const locale of LOCALES) {
      const view = await viewOf(locale, "PL", AMBER, { now: WOMENS_DAY_WEEK });
      expect(view.delivery.state).toBe("preview");
      const html = render(view);
      const grid = chips(html);
      expect(grid.size, locale).toBe(view.delivery.dates.length);
      expect(grid.size, locale).toBeGreaterThan(0);
      for (const [date, chip] of grid) {
        expect(chip, `${locale} ${date}`).toMatch(/<input[^>]*disabled/u);
      }
      expect(html).not.toMatch(/<input(?![^>]*disabled)[^>]*name="date"/u);
      expect(html).not.toContain(">Use this date<");
      expect(html).toContain('data-fo-picker-state="preview"');
    }
  });

  it("renders the same route `live` when a florist exists: selectable dates, cutoff, earliest preselected", async () => {
    const view = await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK });
    expect(view.delivery.state).toBe("live");
    const html = render(view);
    const selectable = view.delivery.dates.filter((date) => date.selectable);
    expect(selectable.length).toBeGreaterThan(0);
    const enabled = [...chips(html).values()].filter(
      (chip) => !/<input[^>]*disabled/u.test(chip),
    );
    expect(enabled).toHaveLength(selectable.length);
    // The earliest selectable date is the checked one, and it is the view's own choice.
    const checked = [...chips(html)].filter(([, chip]) =>
      /<input[^>]*checked/u.test(chip),
    );
    expect(checked.map(([date]) => date)).toEqual([selectable[0]?.date]);
    expect(html).toContain("data-fo-cutoff");
    expect(readable(html)).toContain(
      "Order by 14:00 in Warsaw, the recipient's time, not yours",
    );
    expect(html).toContain(">Use this date<");
  });
});

/* -------------------------------------------------------------------------- */
/* AC-7 (render half) — the reason in words, and in the accessible name.      */
/* -------------------------------------------------------------------------- */

describe("AC-7: a closed date says why, in words, beside its date and in its name", () => {
  it("v3: prints every calendar reason on the caption line under the row with the date it closes, and names the radio by it", async () => {
    const view = await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK });
    const html = render(view);
    const grid = chips(html);
    const closed = view.delivery.dates.filter((date) => !date.selectable);
    expect(closed.length).toBeGreaterThan(0);
    for (const date of closed) {
      const chip = grid.get(date.date) ?? "";
      // Out of the chip (every chip is the same card), onto its own line.
      expect(chip, date.date).not.toContain("data-fo-date-why");
      const { reason, line } = ownReason(html, date.date);
      expect(reason, date.date).not.toBe("");
      // Beside the date it closes, in words: the line starts with that date.
      expect(line, date.date).toContain(printedDate(date.date, "en"));
      expect(line, date.date).toContain(reason);
      expect(chip, date.date).toMatch(/<input[^>]*disabled/u);
      expect(chip).toContain(`data-fo-date-reason="${date.reasonKey ?? ""}"`);
    }
    // The Sunday is closed for the Sunday rule, said as the destination's own sentence.
    expect(readable(html)).toContain("We do not deliver on Sundays in Poland");
  });

  it("names the shared `preview` sentence in every not-yet-orderable chip's accessible name (Q6)", async () => {
    const view = await viewOf("en", "PL", AMBER, { now: WOMENS_DAY_WEEK });
    const html = render(view);
    const noticeId =
      /id="([^"]+)"[^>]*>This is how delivery dates will work in Poland/u.exec(
        html,
      )?.[1];
    expect(noticeId).toBeDefined();
    const shared = view.delivery.dates.filter(
      (date) => date.reasonKey === "delivery.reason.notOrderable",
    );
    expect(shared.length).toBeGreaterThan(0);
    for (const date of shared) {
      const chip = chips(html).get(date.date) ?? "";
      expect(chip, date.date).toContain(
        `aria-labelledby="date-${date.date} ${noticeId ?? ""}"`,
      );
      // …and prints no per-chip copy of it: the sentence is visible once (Q6).
      expect(chip).not.toContain("data-fo-date-why");
    }
  });
});

/* -------------------------------------------------------------------------- */
/* AC-9 — every selectable chip prints its money; selection moves one total.   */
/* -------------------------------------------------------------------------- */

describe("AC-9: the fee is on the chip before selection, and selecting moves exactly one total", () => {
  it("prints “included” or the exact surcharge — the difference of two projections — on every selectable chip", async () => {
    const view = await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK });
    const html = render(view);
    const authored = await dateSurcharges("PL", {
      from: view.delivery.dates[0]?.date ?? "",
      to: view.delivery.dates.at(-1)?.date ?? "",
    });
    const surchargedDates = new Set(authored.map((row) => row.date));
    let fees = 0;
    for (const date of view.delivery.dates.filter((day) => day.selectable)) {
      const query = {
        productId: AMBER,
        tierKey: view.selectedTierKey,
        countryIso: "PL" as const,
        now: WOMENS_DAY_WEEK,
      };
      const dated = await priceProjection("en", {
        ...query,
        deliveryDate: date.date,
      });
      const bare = await priceProjection("en", query);
      const delta =
        dated.displayPrice.amountMinor - bare.displayPrice.amountMinor;
      const chip = chips(html).get(date.date) ?? "";
      if (surchargedDates.has(date.date)) {
        expect(delta, date.date).toBeGreaterThan(0);
        const expected = formatMoney(
          { amountMinor: delta, currency: dated.displayPrice.currency },
          "en",
          { signDisplay: "always" },
        );
        expect(decode(chip), date.date).toContain(`>${expected}</bdi>`);
        fees += 1;
      } else {
        expect(delta, date.date).toBe(0);
        expect(chip, date.date).toContain(
          'data-fo-date-fee="included">included<',
        );
      }
    }
    // Women's Day 2027 is the window's one selectable surcharged date.
    expect(fees).toBe(1);
  });

  it("changes the one total by exactly the chip, and adds no second charge", async () => {
    const plain = await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK });
    const surcharged = plain.delivery.dates.find(
      (date) => date.selectable && date.surcharge !== undefined,
    );
    expect(surcharged).toBeDefined();
    const chosen = await liveViewOf("en", AMBER, {
      now: WOMENS_DAY_WEEK,
      selection: { date: surcharged?.date ?? "" },
    });
    const before = render(plain);
    const after = render(chosen);

    const totals = (html: string): string[] =>
      [...html.matchAll(/data-fo-price-total[^>]*>([^<]+)</gu)].map(
        (match) => match[1] ?? "",
      );
    expect(totals(before)).toEqual([
      formatMoney(plain.price.displayPrice, "en"),
    ]);
    expect(totals(after)).toEqual([
      formatMoney(chosen.price.displayPrice, "en"),
    ]);
    expect(
      chosen.price.displayPrice.amountMinor -
        plain.price.displayPrice.amountMinor,
    ).toBe(surcharged?.surcharge?.amountMinor);

    // The fee appears on its chip and as the summary's line — and nowhere else.
    const fee = formatMoney(
      surcharged?.surcharge ?? { amountMinor: 0, currency: "PLN" },
      "en",
      { signDisplay: "always" },
    );
    // Counted where it shows: the summary's other dates' lines are `hidden` (TASK-129).
    const count = (html: string): number =>
      shown(html).split(`>${fee}<`).length - 1;
    expect(count(before)).toBe(1);
    expect(count(after)).toBe(2);
    expect(block(after, "data-fo-price-summary")).toContain(`>${fee}<`);
    // Every other amount on the page is unmoved.
    const amounts = (html: string): string[] =>
      [
        ...html.matchAll(
          /<bdi(?![^>]*data-fo-price-total)[^>]*>([^<]*\d[^<]*)<\/bdi>/gu,
        ),
      ]
        .map((match) => match[1] ?? "")
        .filter((text) => text !== fee);
    expect(amounts(after)).toEqual(amounts(before));
  });

  it("v3: the phone's docked bar repeats the selected tier's price beside the demo or the link to the status; the total stays in the flow, once (AC-48, A12; `d1210`)", async () => {
    for (const view of [
      await viewOf("en", "PL", AMBER, { now: WOMENS_DAY_WEEK }),
      await viewOf("en", "PL", AMBER, {
        now: WOMENS_DAY_WEEK,
        selection: { tierKey: "stems_11" },
      }),
      await viewOf("en", "DE", AMBER, { now: WOMENS_DAY_WEEK }),
    ]) {
      const html = render(view, routeEntry(view));
      const where = `${view.delivery.state} ${view.selectedTierKey}`;
      // Nothing docks but the bar: the summary's total is an ordinary row now.
      expect(html, where).not.toMatch(/max-sm:fixed/u);
      expect([...html.matchAll(/data-fo-price-total/gu)], where).toHaveLength(
        1,
      );
      expect([...html.matchAll(/aria-live=/gu)], where).toHaveLength(1);
      const bar = block(html, "data-fo-action-bar=");
      expect(bar, where).not.toBe("");
      const tier = view.tiers.find(
        (option) => option.tierKey === view.selectedTierKey,
      );
      const price = formatMoney(tier!.price, "en");
      // The bar's price is the sheet's price, from the same `TierOption`.
      expect(
        decode(
          firstText(
            block(bar, "data-fo-action-bar-price"),
            /<strong[^>]*>(?:<bdi[^>]*>)?([^<]*)</u,
          ),
        ),
        where,
      ).toBe(price);
      expect(
        decode(
          firstText(
            block(html, "data-fo-pdp-price"),
            /<bdi[^>]*>([^<]*)<\/bdi>/u,
          ),
        ),
        where,
      ).toBe(price);
      if (view.delivery.state === "preview") {
        // The demo bar: the price, then "Try a demo order", a twin of the flow's submit of the
        // buy form, and no "Add to basket" (spec 009 AC-41).
        expect(
          [...bar.matchAll(/<button\s[^>]*value="([^"]+)"/gu)].map((m) => m[1]),
          where,
        ).toEqual(["checkout"]);
        expect(bar, where).toContain('form="buy-form"');
        expect(bar, where).not.toContain("<a ");
      } else {
        // Its action is an in-page link to the status in the flow (repeats, never replaces).
        expect(bar, where).toMatch(/<a[^>]*href="#buy"/u);
        expect(html, where).toMatch(
          /id="buy"[^>]*>[\s\S]*?data-fo-pdp-status/u,
        );
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* AC-10 — no relative day label, no countdown; an absolute cutoff.           */
/* -------------------------------------------------------------------------- */

const RELATIVE =
  /\b(today|tomorrow|tonight|heute|morgen|dzisiaj|dziś|jutro)\b|\bin \d+ ?(h|hours?|min|minutes?)\b|order within|noch \d+|countdown/iu;

/**
 * The page without spec 004's delivery countdown box (§14 A-founder-2026-10-24a item 10, AC-109;
 * spec 009 §14 A-founder-2026-10-24a: the price block "carries the countdown's `data-fo-slots`";
 * TASK-393), which the amendment brings in as the one exception to AC-10 and AC-22: its line is in
 * the served HTML, `hidden`, with no duration, and only the motion module may show it. Each box
 * is lifted out by its own element, present in `live` and never otherwise, and its line must be
 * hidden; everything else is scanned whole.
 */
function withoutCountdown(
  html: string,
  state: PickerState,
  where: string,
): string {
  // The price block's box and, in `live`, each related card's (spec 004 AC-109).
  let rest = html;
  let boxes = 0;
  for (
    let box = block(rest, "data-fo-slots=");
    box !== "";
    box = block(rest, "data-fo-slots=")
  ) {
    expect(box, where).toContain('<span data-fo-countdown="" hidden="">');
    expect(box, where).toContain('<span data-fo-countdown-duration=""></span>');
    rest = rest.replace(box, "");
    boxes += 1;
  }
  expect(boxes > 0, where).toBe(state === "live");
  return rest;
}

/** The one countdown key the amendment adds (spec 004 item 10's i18n table). */
const COUNTDOWN_KEY = "countdown";

describe("AC-10: absolute dates and an absolute cutoff, in every state and locale", () => {
  it("renders no relative day label and no countdown", async () => {
    for (const locale of LOCALES) {
      for (const view of [
        await viewOf(locale, "DE", AMBER),
        await viewOf(locale, "PL", AMBER, { now: WOMENS_DAY_WEEK }),
        await liveViewOf(locale, AMBER, { now: WOMENS_DAY_WEEK }),
      ]) {
        // No exemption but the countdown box: the facts heading's "today" left the page with the
        // facts block (spec 009 §14 A-founder-2026-10-14d, AC-35), so the scan covers every word.
        const where = `${locale} ${view.delivery.state}`;
        const text = readable(
          withoutCountdown(render(view), view.delivery.state, where),
        );
        expect(RELATIVE.exec(text)?.[0], where).toBe(undefined);
      }
    }
  });

  it("AC-109: the live price block carries the next two slots, the same for every visitor", async () => {
    // Monday 1 March 2027, 09:00 in Warsaw: today and Tuesday, each closing at 14:00 CET.
    const view = await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK });
    expect(view.slots).toEqual({
      timeZone: "Europe/Warsaw",
      slots: [
        { date: "2027-03-01", cutoff: "2027-03-01T13:00:00.000Z" },
        { date: "2027-03-02", cutoff: "2027-03-02T13:00:00.000Z" },
      ],
    });
    const box = block(render(view), "data-fo-slots=");
    expect(readable(/data-fo-slots="([^"]*)"/u.exec(box)?.[1] ?? "")).toBe(
      JSON.stringify(view.slots),
    );
    expect(
      (await viewOf("en", "PL", AMBER, { now: WOMENS_DAY_WEEK })).slots,
    ).toBe(null);
  });

  it("ships no relative-day or countdown string in the page's own namespaces", () => {
    for (const locale of LOCALES) {
      const messages = loadMessages(locale, ["product", "delivery"]);
      const delivery = messages["delivery"] as Record<string, unknown>;
      expect(Object.keys(delivery), locale).toContain(COUNTDOWN_KEY);
      const { [COUNTDOWN_KEY]: countdown, ...rest } = delivery;
      expect(countdown, locale).toEqual({
        tomorrow: expect.any(String) as unknown,
      });
      expect(
        RELATIVE.exec(JSON.stringify({ ...messages, delivery: rest }))?.[0],
        locale,
      ).toBe(undefined);
    }
  });

  it("names the cutoff's time and its zone's city in `live`", async () => {
    const live = readable(
      render(await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK })),
    );
    expect(live).toContain(
      "Order by 14:00 in Warsaw, the recipient's time, not yours",
    );
  });
});

/* -------------------------------------------------------------------------- */
/* AC-8 / §14 A8 — `preview` states no cutoff time; only `live` does.         */
/* -------------------------------------------------------------------------- */

/**
 * Any clock time, in any of the shapes a locale writes one: `H:MM`, `HH:MM`, `H.MM`, `HH.MM` and
 * `HH h MM` (`/break 151` round 1, hole 2). Run over the **raw markup**, attributes included,
 * so a time in a `title`, an `aria-*` or a `data-*` value is found as well as one in the text
 * (hole 1).
 */
const ANY_TIME = /(?<![\d.,])\d{1,2}(?:[:.]|\s?h\s?)\d{2}(?![\d.,])/gu;

/**
 * The clock times in a picker's raw markup. Two kinds of number are not times and are removed
 * first, each by its known value: the `class` tokens (`leading-[1.35]`), which are styling, and
 * the chips' printed fees, which are the view's own money through `formatMoney` in both sign
 * forms `DateChip` uses. Nothing else is stripped.
 */
function timesInPicker(markup: string, view: ProductView): readonly string[] {
  let scanned = markup.replaceAll(/\sclass="[^"]*"/gu, "");
  const locale = view.locale as Locale;
  for (const date of view.delivery.dates) {
    if (date.surcharge === undefined) continue;
    for (const signDisplay of ["always", "auto"] as const) {
      scanned = scanned.replaceAll(
        formatMoney(date.surcharge, locale, { signDisplay }),
        "",
      );
    }
  }
  return [...decode(scanned).matchAll(ANY_TIME)].map((match) => match[0]);
}

describe("A8: the `preview` picker states no cutoff time, in every locale", () => {
  it("finds a time in every shape it claims, in text and in an attribute", () => {
    for (const time of ["9:30", "14:00", "9.30", "14.00", "14 h 00", "14h00"]) {
      expect([...`<p>${time}</p>`.matchAll(ANY_TIME)], time).toHaveLength(1);
      expect(
        [...`<i title="at ${time}"></i>`.matchAll(ANY_TIME)],
        time,
      ).toHaveLength(1);
    }
    for (const notTime of ["25.00", "1 234,50", "2027-03-01", "18 zł"]) {
      expect(
        [...`${notTime}`.matchAll(ANY_TIME)].map((match) => match[0]),
        notTime,
      ).toEqual(notTime === "25.00" ? ["25.00"] : []);
    }
  });

  it("renders no cutoff line and no cutoff time in the `preview` picker", async () => {
    for (const locale of LOCALES) {
      const view = await viewOf(locale, "PL", AMBER, { now: WOMENS_DAY_WEEK });
      expect(view.delivery.state, locale).toBe("preview");
      // The data still carries Poland's authored cutoff: its absence below is the template's
      // choice, not a missing input.
      const time = view.delivery.cutoffLocal ?? "";
      expect(time, locale).toMatch(/^\d{2}:\d{2}$/u);
      const html = render(view);
      const picker = block(html, 'data-fo-picker-state="preview"');
      expect(picker, locale).not.toBe("");
      expect(picker, `${locale}: cutoff element`).not.toContain(
        "data-fo-cutoff",
      );
      expect(readable(picker), `${locale}: cutoff time`).not.toContain(time);
      expect(timesInPicker(picker, view), `${locale}: raw markup`).toEqual([]);
      expect(html, `${locale}: anywhere on the page`).not.toContain(
        "data-fo-cutoff",
      );
    }
  });

  it("still renders the `live` cutoff line (`delivery.picker.live`) on the same route, in every locale", async () => {
    for (const locale of LOCALES) {
      const view = await liveViewOf(locale, AMBER, { now: WOMENS_DAY_WEEK });
      expect(view.delivery.state, locale).toBe("live");
      const picker = block(render(view), 'data-fo-picker-state="live"');
      const cutoff = block(picker, "data-fo-cutoff");
      expect(cutoff, locale).not.toBe("");
      const t = createTranslator({
        locale,
        messages: loadMessages(locale as Locale, ["delivery"]),
      });
      const time = view.delivery.cutoffLocal ?? "";
      expect(time, locale).toMatch(/^\d{2}:\d{2}$/u);
      expect(readable(cutoff).trim(), locale).toBe(
        t("delivery.picker.live", {
          time,
          city: zoneCity(view.delivery.timeZone ?? ""),
        }),
      );
    }
  });

  it("prints no cutoff time on a past-cutoff `preview` chip: the shared sentence covers it (E-1)", async () => {
    for (const locale of LOCALES) {
      const view = await viewOf(locale, "PL", AMBER, { now: PAST_CUTOFF });
      expect(view.delivery.state, locale).toBe("preview");
      // The calendar still computes the reason; only the `preview` render withholds its text.
      const past = view.delivery.dates.filter(
        (date) => date.reasonKey === "delivery.reason.pastCutoff",
      );
      expect(
        past.map((date) => date.date),
        locale,
      ).toEqual(["2027-03-01"]);
      const time = view.delivery.cutoffLocal ?? "";
      expect(time, locale).toMatch(/^\d{2}:\d{2}$/u);
      const html = render(view);
      const picker = block(html, 'data-fo-picker-state="preview"');
      expect(readable(picker), `${locale}: cutoff time`).not.toContain(time);
      expect(timesInPicker(picker, view), `${locale}: raw markup`).toEqual([]);
      const chip = chips(html).get("2027-03-01") ?? "";
      expect(chip, locale).toMatch(/<input[^>]*disabled/u);
      expect(chip, `${locale}: per-chip reason`).not.toContain(
        "data-fo-date-why",
      );
      // Its accessible name carries the shared `preview` sentence instead (§13 Q6).
      const noticeId = /<p[^>]*id="([^"]+)"/u.exec(picker)?.[1] ?? "";
      expect(noticeId, locale).not.toBe("");
      expect(chip, locale).toContain(
        `aria-labelledby="date-2027-03-01 ${noticeId}"`,
      );
    }
  });

  it("keeps the `live` past-cutoff chip's own reason with its time", async () => {
    const view = await liveViewOf("en", AMBER, { now: PAST_CUTOFF });
    expect(view.delivery.state).toBe("live");
    const html = render(view);
    const chip = chips(html).get("2027-03-01") ?? "";
    expect(chip).toMatch(/<input[^>]*disabled/u);
    expect(chip).toContain('data-fo-date-reason="delivery.reason.pastCutoff"');
    // v3: its own line under the row, never the shared notice.
    expect(ownReason(html, "2027-03-01").reason).toBe(
      "Ordering closed at 14:00 in Warsaw",
    );
    expect(chip).not.toMatch(
      /aria-labelledby="date-2027-03-01 delivery-notice"/u,
    );
  });

  it("leaves no `delivery.cutoffPreview` key in any message or meta file", () => {
    const dir = join(process.cwd(), "messages");
    const files = readdirSync(dir).filter((file) => file.endsWith(".json"));
    // Four catalogues and their four meta files.
    expect(files).toHaveLength(8);
    for (const file of files) {
      const text = readFileSync(join(dir, file), "utf8");
      expect(text, file).not.toMatch(/cutoffPreview/u);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* AC-21 — one all-in price, its rows, and the stale-FX state.                */
/* -------------------------------------------------------------------------- */

describe("AC-21: one all-in price with its formula, VAT and delivery rows, and the exclusion", () => {
  it("prints the view's `displayPrice` once, with the inclusive formula and both rows", async () => {
    for (const locale of LOCALES) {
      const view = await viewOf(locale, "PL", AMBER, { now: IN_WINDOW });
      const html = render(view);
      const totals = [...html.matchAll(/data-fo-price-total/gu)];
      expect(totals, locale).toHaveLength(1);
      const summary = block(html, "data-fo-price-summary");
      expect(decode(summary)).toContain(
        `>${formatMoney(view.price.displayPrice, view.locale as Locale)}<`,
      );
      expect(summary).toContain('data-fo-summary-row="vat"');
      expect(summary).toContain('data-fo-summary-row="delivery"');
      expect(summary).toContain(view.price.vatRateText);
      const messages = loadMessages(locale, ["catalog"]) as {
        catalog: { price: { inclusive: string; from: string } };
      };
      expect(decode(summary)).toContain(messages.catalog.price.inclusive);
      // v2 moves the sentence out of the summary into the "Good to know" band (TASK-179); the
      // page still prints it, once.
      expect([...html.matchAll(/data-fo-price-excludes/gu)]).toHaveLength(1);
      // No "from", no strike-through, no reference price on the page's own price. The related
      // row's cards are country cards, which say "from" their smallest size (spec 004 §14
      // A-founder-2026-10-24a item 8; TASK-389), so they are cut out before the scan.
      const fromWord = messages.catalog.price.from
        .replace("{price}", "")
        .trim();
      let own = html;
      for (let card = block(own, "data-fo-product-card="); card !== "";) {
        own = own.replace(card, "");
        card = block(own, "data-fo-product-card=");
      }
      expect(
        new RegExp(`\\b${fromWord}\\s+\\S*\\d`, "iu").exec(readable(own))?.[0],
        `${locale}: a "from" price`,
      ).toBe(undefined);
      expect(html).not.toMatch(/<(s|del|strike)[\s>]|line-through/u);
    }
  });

  it("states the destination's currency when the FX snapshot is stale, and only then", async () => {
    const stale = await viewOf("en", "PL", AMBER, { now: WOMENS_DAY_WEEK });
    const fresh = await viewOf("en", "PL", AMBER, { now: IN_WINDOW });
    expect(stale.fx.state).toBe("fallback");
    expect(fresh.fx.state).not.toBe("fallback");
    expect(stale.price.displayPrice.currency).toBe("PLN");
    expect(render(stale)).toContain("data-fo-fx-notice");
    expect(readable(render(stale))).toContain(
      "We are showing this price in the currency of the delivery country.",
    );
    expect(render(fresh)).not.toContain("data-fo-fx-notice");
  });

  // The vase sentence renders only beside a photograph (TASK-126 E-5, ruled 2026-10-03), where a
  // picture could otherwise suggest one; the vase itself stays a priced add-on row.
  // Each case below differs from the rendering branch by exactly one input.
  const EXCLUDES = (
    loadMessages("en", ["product"]) as { product: { excludes: string } }
  ).product.excludes;

  it("prints the vase sentence beside a photograph of a product sold without one", async () => {
    const view = await viewOf("en", "PL", AMBER, { now: IN_WINDOW });
    expect(view.gallery.kind).toBe("photos");
    expect(view.product.vaseIncluded).toBe(false);
    const excludes = block(render(view), "data-fo-price-excludes");
    expect(readable(excludes)).toBe(EXCLUDES);
  });

  // QA-10 (`docs/audits/qa-2026-12-08.md`; TASK-534): the sentence used to say "The photograph is
  // styled with one", and the bouquet photographs show no vase. It now names only what the price
  // leaves out, which is true whatever the photograph shows.
  it("QA-10: the vase sentence claims nothing about the photograph, in every locale", async () => {
    const view = await viewOf("en", "PL", AMBER, { now: IN_WINDOW });
    expect(readable(block(render(view), "data-fo-price-excludes"))).toBe(
      "What the price does not include: a vase.",
    );
    const excludesIn = (locale: string): string =>
      (loadMessages(locale, ["product"]) as { product: { excludes: string } })
        .product.excludes;
    expect(excludesIn("de")).toBe("Was der Preis nicht enthält: eine Vase.");
    expect(excludesIn("pl")).toBe("Czego cena nie obejmuje: wazonu.");
  });

  it("omits the vase sentence on the no-photo placeholder, and keeps the vase in the add-on list", async () => {
    const view = withoutMedia(
      await viewOf("en", "PL", ANTHURIUM, { now: IN_WINDOW }),
    );
    expect(view.gallery.kind).toBe("placeholder");
    expect(view.product.vaseIncluded).toBe(false);
    const html = render(view);
    expect(html).not.toContain("data-fo-price-excludes");
    expect(readable(html)).not.toContain(EXCLUDES);
    expect(block(html, "data-fo-addon-list")).toContain('data-fo-addon="vase"');
  });

  it("omits the vase sentence for a product that ships in a vase, photograph or not", async () => {
    // Since TASK-168 every committed vased product is photographed, so the real vased view is the
    // photographed half and the placeholder half is the same view with its media removed. The
    // older half (a photographed non-vase product with the one field set) is kept beside them.
    const vased = await viewOf("en", "PL", VASED, { now: IN_WINDOW });
    expect(vased.product.vaseIncluded).toBe(true);
    expect(vased.gallery.kind).toBe("photos");
    expect(render(vased)).not.toContain("data-fo-price-excludes");
    expect(render(withoutMedia(vased))).not.toContain("data-fo-price-excludes");
    const photographed = await viewOf("en", "PL", AMBER, { now: IN_WINDOW });
    expect(photographed.gallery.kind).toBe("photos");
    expect(
      render({
        ...photographed,
        product: { ...photographed.product, vaseIncluded: true },
      }),
    ).not.toContain("data-fo-price-excludes");
  });

  it("prints a single tier as text, not as a one-radio control", async () => {
    const view = await viewOf("en", "PL", ANTHURIUM, { now: IN_WINDOW });
    expect(view.tiers).toHaveLength(1);
    const html = render(view);
    expect(html).toContain('data-fo-tier-selector="single"');
    expect(html).not.toContain('name="tier"');
  });
});

/* -------------------------------------------------------------------------- */
/* `/break 135` round 1 HOLES 3, 4 and 5 — the values a buyer reads.          */
/* -------------------------------------------------------------------------- */

/** One tier radio's markup: from its `<label data-fo-tier=…>` to its closing `</label>`. */
function tierLabels(html: string): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  for (const match of html.matchAll(
    /<label[^>]*data-fo-tier="([^"]+)"[\s\S]*?<\/label>/gu,
  )) {
    found.set(match[1] ?? "", match[0]);
  }
  return found;
}

/** The text of the first element `pattern` opens in `markup`, entity-decoded. */
function firstText(markup: string, pattern: RegExp): string {
  return decode(pattern.exec(markup)?.[1] ?? "");
}

/**
 * A calendar date as a buyer must read it, built **without** the component's `instantOf()`: its
 * own midday-UTC instant, formatted in UTC. A component that shifted the printed day — a different
 * instant, a different zone — disagrees with this by a whole day.
 */
function printedDate(date: string, locale: Locale): string {
  return formatDate(
    new Date(`${date}T12:00:00Z`),
    locale,
    "deliveryDate",
    "UTC",
  );
}

describe("HOLE 3: each tier radio prints its own price, its own stem count, and the selected size is the checked one", () => {
  it("prints every tier's own `formatMoney(price)` and stem-count label, in three locales", async () => {
    for (const locale of ["en", "de", "pl"] as const) {
      const view = await viewOf(locale, "PL", AMBER, { now: IN_WINDOW });
      expect(view.tiers.length, locale).toBe(3);
      const translate = createTranslator({
        locale,
        messages: loadMessages(locale, ["catalog"]),
      }) as unknown as (key: string, values?: Record<string, number>) => string;
      const radios = tierLabels(render(view));
      expect([...radios.keys()], locale).toEqual(
        view.tiers.map((tier) => tier.tierKey),
      );
      const prices = new Set<string>();
      for (const tier of view.tiers) {
        const radio = radios.get(tier.tierKey) ?? "";
        const where = `${locale} ${tier.tierKey}`;
        const price = formatMoney(tier.price, locale);
        prices.add(price);
        expect(firstText(radio, /<bdi[^>]*>([^<]*)<\/bdi>/u), where).toBe(
          price,
        );
        // The stem count is the tier's own, through the catalogue's ICU plural.
        expect(tier.stems, where).not.toBeNull();
        const label = translate(tier.labelKey, { count: tier.stems ?? 0 });
        expect(label, where).toContain(String(tier.stems));
        expect(
          firstText(
            radio,
            /<(?:span|b)[^>]*data-fo-tier-label[^>]*>([^<]*)<\/(?:span|b)>/u,
          ),
          where,
        ).toBe(label);
      }
      // Three tiers, three different amounts: one price on every radio cannot pass.
      expect(prices.size, locale).toBe(3);
    }
  });

  it("prints a one-tier product's own price and its own label, in `en` and `pl` (HOLE 8)", async () => {
    for (const locale of ["en", "pl"] as const) {
      const view = await viewOf(locale, "PL", ANTHURIUM, { now: IN_WINDOW });
      const [only] = view.tiers;
      expect(view.tiers, locale).toHaveLength(1);
      if (only === undefined) throw new Error("one tier");
      const translate = createTranslator({
        locale,
        messages: loadMessages(locale, ["catalog"]),
      }) as unknown as (key: string, values?: Record<string, number>) => string;
      // The committed one-tier products are the eight plants: `catalog.tier.single`, no stem
      // count. The label is still the tier's own key, through the same plural rule if it had one.
      const label =
        only.stems === null
          ? translate(only.labelKey)
          : translate(only.labelKey, { count: only.stems });
      const single = block(render(view), 'data-fo-tier-selector="single"');
      expect(single, locale).not.toBe("");
      expect(
        firstText(single, /<b[^>]*data-fo-tier-label[^>]*>([^<]*)<\/b>/u),
        locale,
      ).toBe(label);
      expect(firstText(single, /<bdi[^>]*>([^<]*)<\/bdi>/u), locale).toBe(
        formatMoney(only.price, locale),
      );
    }
  });

  it("checks exactly the selected tier — the `is_default` one, or the one the visitor chose", async () => {
    const byDefault = await viewOf("en", "PL", AMBER, { now: IN_WINDOW });
    const chosen = await viewOf("en", "PL", AMBER, {
      now: IN_WINDOW,
      selection: { tierKey: "stems_11" },
    });
    // The default is the middle tier, so neither "the first" nor "the last" is it by accident.
    expect(byDefault.selectedTierKey).toBe("stems_15");
    expect(chosen.selectedTierKey).toBe("stems_11");
    for (const view of [byDefault, chosen]) {
      const checked = [...tierLabels(render(view))]
        .filter(([, radio]) => /<input[^>]*checked/u.test(radio))
        .map(([key]) => key);
      expect(checked).toEqual([view.selectedTierKey]);
    }
  });
});

describe("HOLE 4: a chip prints the date it carries, and the summary's surcharge line the chosen one", () => {
  it("prints each chip's own `data-fo-date` as its date, in `en` and `pl`, `preview` and `live`", async () => {
    for (const locale of ["en", "pl"] as const) {
      for (const view of [
        await viewOf(locale, "PL", AMBER, { now: WOMENS_DAY_WEEK }),
        await liveViewOf(locale, AMBER, { now: WOMENS_DAY_WEEK }),
      ]) {
        const grid = chips(render(view));
        expect(grid.size, locale).toBe(view.delivery.dates.length);
        for (const [date, chip] of grid) {
          const where = `${locale} ${view.delivery.state} ${date}`;
          // The radio's name: the one `deliveryDate` string, read once.
          const printed = firstText(
            chip,
            /<span[^>]*data-fo-date-name[^>]*>([^<]*)<\/span>/u,
          );
          expect(printed, where).toBe(printedDate(date, locale));
          // Drawn as two fixed lines (TASK-654): the weekday over the day and month, each one
          // unbreakable line, hidden from the name, together the same string less its separator.
          const weekday =
            /<span([^>]*data-fo-date-weekday[^>]*)>([^<]*)<\/span>/u.exec(chip);
          const dayMonth = /<b([^>]*data-fo-date-day[^>]*)>([^<]*)<\/b>/u.exec(
            chip,
          );
          for (const line of [weekday, dayMonth]) {
            expect(line?.[1], where).toContain('aria-hidden="true"');
            expect(line?.[1], where).toContain("whitespace-nowrap");
          }
          const [drawnWeekday, drawnDay] = [
            decode(weekday?.[2] ?? ""),
            decode(dayMonth?.[2] ?? ""),
          ];
          expect(drawnWeekday, where).not.toBe("");
          expect(printed.startsWith(drawnWeekday), where).toBe(true);
          expect(printed.endsWith(drawnDay), where).toBe(true);
          expect(drawnDay, where).not.toContain(drawnWeekday);
          // And independently of any formatter: the day of the month is the value's.
          expect(drawnDay, where).toMatch(
            new RegExp(`(?<!\\d)${String(Number(date.slice(8)))}(?!\\d)`, "u"),
          );
        }
      }
    }
  });

  it("dates the summary's surcharge line with the chosen chip's date", async () => {
    for (const locale of ["en", "pl"] as const) {
      const plain = await liveViewOf(locale, AMBER, { now: WOMENS_DAY_WEEK });
      const surcharged = plain.delivery.dates.find(
        (date) => date.selectable && date.surcharge !== undefined,
      );
      expect(surcharged, locale).toBeDefined();
      const day = surcharged?.date ?? "";
      const chosen = await liveViewOf(locale, AMBER, {
        now: WOMENS_DAY_WEEK,
        selection: { date: day },
      });
      expect(chosen.selectedDate, locale).toBe(day);
      const html = render(chosen);
      const expected = printedDate(day, locale);
      const line = firstText(
        block(html, `data-fo-fee-date="${day}"`),
        /<dt[^>]*>([^<]*)<\/dt>/u,
      );
      expect(line.split(" · ").at(-1), locale).toBe(expected);
    }
  });
});

describe("HOLE 5: a closed date never says “included”", () => {
  it("prints no `included` fee on any closed chip, in `preview` and `live`, in every locale", async () => {
    for (const locale of LOCALES) {
      for (const view of [
        await viewOf(locale, "PL", AMBER, { now: WOMENS_DAY_WEEK }),
        await liveViewOf(locale, AMBER, { now: WOMENS_DAY_WEEK }),
      ]) {
        const where = `${locale} ${view.delivery.state}`;
        const included = loadMessages(locale, ["product"]).product.included;
        const closed = [...chips(render(view))].filter(([, chip]) =>
          chip.includes('data-fo-date-state="closed"'),
        );
        // Both states have closed dates (every `preview` date; Sundays and the past cutoff live).
        expect(closed.length, where).toBeGreaterThan(0);
        for (const [date, chip] of closed) {
          expect(chip, `${where} ${date}`).not.toContain(
            'data-fo-date-fee="included"',
          );
          expect(readable(chip), `${where} ${date}`).not.toContain(included);
        }
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* AC-22 — nothing the page has no backing for.                               */
/* -------------------------------------------------------------------------- */

const UNBACKED: readonly { name: string; pattern: RegExp }[] = [
  { name: "basket", pattern: /basket|warenkorb|koszyk|add to (cart|bag)/iu },
  { name: "withdrawal", pattern: /withdraw|widerruf|odstąpieni/iu },
  // Spec 009 §14 A-founder-2026-10-24a: T-22's delivery-photo marker is dropped, because spec 004's
  // trust points state the photo claim under `deliveryPhotoRequired()` (TASK-394).
  {
    name: "florist name",
    pattern: /florist (named|called)|meet (our|your) florist/iu,
  },
  { name: "florist count", pattern: /\d+\s+florists/iu },
  { name: "countdown", pattern: RELATIVE },
  {
    name: "rating",
    pattern: /★|\b\d(\.\d)? ?\/ ?5\b|trustpilot|reviews?\b|testimonial/iu,
  },
];

describe("AC-22: no claim without backing, in every locale and picker state", () => {
  it("renders no review, rating, florist, basket, add-on input, countdown or withdrawal marker", async () => {
    for (const locale of LOCALES) {
      for (const view of [
        await viewOf(locale, "DE", AMBER),
        await viewOf(locale, "PL", AMBER, { now: WOMENS_DAY_WEEK }),
        await liveViewOf(locale, AMBER, { now: WOMENS_DAY_WEEK }),
      ]) {
        const where = `${locale} ${view.delivery.state}`;
        const html = withoutCountdown(render(view), view.delivery.state, where);
        const text = readable(html);
        // The listing scan forbids any "order by 14:00": a listing has no calendar to back one.
        // The picker's cutoff line is the one place the PDP may print it — in `live` only, since
        // spec 009 §14 A8 took it out of `preview` — so it is lifted out by its own element, and
        // the `unavailable` and `preview` pages, which have no cutoff at all, are scanned whole.
        // v3 (TASK-197) has no docked summary any more, so `live` prints it once.
        let scanned = html;
        let cutoffs = 0;
        for (
          let cutoff = block(scanned, "data-fo-cutoff");
          cutoff !== "";
          cutoff = block(scanned, "data-fo-cutoff")
        ) {
          scanned = scanned.replace(cutoff, "");
          cutoffs += 1;
        }
        expect(cutoffs, where).toBe(
          { unavailable: 0, preview: 0, live: 1 }[view.delivery.state],
        );
        // Spec 024 §5.3 (TASK-497): an open peak date's earlier order-by, backed by its calendar
        // row, is the picker's own line too: in the chip's name and under the row.
        for (
          let line = block(scanned, "data-fo-date-order-by");
          line !== "";
          line = block(scanned, "data-fo-date-order-by")
        ) {
          scanned = scanned.replace(line, "");
        }
        expect(
          listingHonestyViolations({
            text: readable(scanned),
            html: scanned,
          }),
          where,
        ).toEqual([]);
        for (const { name, pattern } of UNBACKED) {
          expect(pattern.exec(text)?.[0], `${where}: ${name}`).toBe(undefined);
        }
        expect(html, where).not.toMatch(/type="checkbox"/u);
        expect(block(html, "data-fo-addon-list"), where).not.toContain(
          "<input",
        );
        expect(html, where).not.toMatch(/<button(?![^>]*type="submit")/u);
      }
    }
  });

  // TASK-127 rendered the substitution claim alone until the founder ruled on the freshness claim.
  // He did on 2026-10-04: the "Fresh-flower promise" with its 72-hour photo terms, and never a
  // number of days of freshness. The florist claim stays off (TASK-179).
  it("renders substitution and the fresh-flower promise with its terms, and nothing else", async () => {
    const view = await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK });
    expect(view.trust).toContain("freshnessGuarantee");
    const trust = readable(block(render(view), "data-fo-pdp-trust"));
    const en = loadMessages("en", ["product"]) as {
      product: { trust: { freshness: { title: string; body: string } } };
    };
    expect(trust).toContain("If something is unavailable");
    expect(trust).toContain(en.product.trust.freshness.title);
    expect(trust).toContain(en.product.trust.freshness.body);
    expect(trust).not.toMatch(/\d+[-\s]day|hand-made in the recipient/iu);
    const without = readable(
      block(render({ ...view, trust: ["substitution"] }), "data-fo-pdp-trust"),
    );
    expect(without).not.toContain(en.product.trust.freshness.title);
  });
});

describe("spec 009 §14 A11 bullet 1 (TASK-287): the promise is the guarantee page's sentence, and links to it", () => {
  type Freshness = { title: string; body: string };

  /** The PDP's promise as the page reads it: `product.trust.freshness.*` in the locale. */
  function pdpPromise(locale: Locale): Freshness {
    return (
      loadMessages(locale, ["product"]) as {
        product: { trust: { freshness: Freshness } };
      }
    ).product.trust.freshness;
  }

  /** The guarantee page's promise section (spec 041 Appendix A.3), as its page renders it. */
  function guaranteePromise(locale: Locale): Freshness | undefined {
    const section = infoPageView("guarantee", locale)?.sections.find(
      (candidate) => candidate.id === "promise",
    );
    return section === undefined
      ? undefined
      : { title: section.heading, body: section.paragraphs[0] ?? "" };
  }

  /** The page as the route mounts it, with the guarantee path the route hands in (or none). */
  function renderWith(view: ProductView, guaranteeHref?: string): string {
    return renderToStaticMarkup(
      <NextIntlClientProvider
        locale={view.locale}
        messages={loadMessages(view.locale as Locale, [...NAMESPACES])}
        timeZone="UTC"
      >
        <ProductPage
          breadcrumb={<ListingBreadcrumb crumbs={view.breadcrumb} />}
          guaranteeHref={guaranteeHref}
          view={view}
        />
      </NextIntlClientProvider>,
    );
  }

  it.each(["en", "en-gb"] as const)(
    "%s has the guarantee page, and the PDP's promise title and sentence are its promise section's",
    (locale) => {
      expect(infoPageExists("guarantee", locale)).toBe(true);
      const page = guaranteePromise(locale);
      const pdp = pdpPromise(locale);
      expect(pdp.title).toBe("Fresh-flower promise");
      expect(page?.title).toBe(pdp.title);
      expect(page?.body).toBe(pdp.body);
    },
  );

  it.each([
    ["de", "/de/garantie"],
    ["pl", "/pl/gwarancja"],
  ] as const)(
    "%s has its guarantee draft (TASK-184), so its product page links to %s",
    (locale, path) => {
      expect(infoPageExists("guarantee", locale)).toBe(true);
      expect(infoPagePath("guarantee", locale)).toBe(path);
    },
  );

  it("wraps the promise title, and only it, in a link to the path the route hands in", async () => {
    const view = await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK });
    expect(view.trust).toContain("freshnessGuarantee");
    const title = pdpPromise("en").title;
    const trust = block(renderWith(view, "/en/guarantee"), "data-fo-pdp-trust");
    const links = [...trust.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gu)];
    expect(links).toHaveLength(1);
    expect(/href="([^"]*)"/u.exec(links[0]?.[0] ?? "")?.[1]).toBe(
      "/en/guarantee",
    );
    expect(readable(links[0]?.[1] ?? "")).toBe(title);
    // The link is the promise's own heading, not a new line beside it.
    const headings = trust.match(/<h3\b[^>]*>[\s\S]*?<\/h3>/gu) ?? [];
    expect(
      headings.filter((heading) => heading.includes(links[0]?.[0] ?? "\u0000")),
    ).toHaveLength(1);
    // The promise text itself is unchanged by the link.
    expect(readable(trust)).toContain(pdpPromise("en").body);
  });

  it("renders no link in the trust block where the route hands no path", async () => {
    const view = await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK });
    const trust = block(renderWith(view), "data-fo-pdp-trust");
    expect(readable(trust)).toContain(pdpPromise("en").title);
    expect(trust).not.toMatch(/<a\b/u);
  });
});

/* -------------------------------------------------------------------------- */
/* AC-23 — add-ons are read-only rows; the free card is a zero line.          */
/* -------------------------------------------------------------------------- */

describe("A21 / AC-21 (v2, TASK-179): the price under the H1 is the price charged", () => {
  it("prints the selected tier's `formatMoney` under the H1, equal to the one total, with no JSON-LD price", async () => {
    for (const locale of LOCALES) {
      for (const view of [
        await viewOf(locale, "PL", AMBER, { now: IN_WINDOW }),
        await viewOf(locale, "PL", AMBER, { now: WOMENS_DAY_WEEK }),
        await viewOf(locale, "PL", AMBER, {
          now: IN_WINDOW,
          selection: { tierKey: "stems_11" },
        }),
      ]) {
        const html = render(view);
        const where = `${locale} ${view.fx.state} ${view.selectedTierKey}`;
        const tier = view.tiers.find(
          (option) => option.tierKey === view.selectedTierKey,
        );
        const shown = firstText(
          block(html, "data-fo-pdp-price"),
          /<bdi[^>]*>([^<]*)<\/bdi>/u,
        );
        const total = firstText(
          block(html, "data-fo-summary-total"),
          /<bdi[^>]*data-fo-price-total[^>]*>([^<]*)<\/bdi>/u,
        );
        expect(decode(shown), where).toBe(
          formatMoney(view.price.displayPrice, view.locale as Locale),
        );
        expect(tier, where).toBeDefined();
        expect(decode(shown), where).toBe(
          formatMoney(
            tier?.price ?? view.price.displayPrice,
            view.locale as Locale,
          ),
        );
        expect(shown, where).toBe(total);
        // No structured-data price on a Phase 0 PDP (BreadcrumbList only), so nothing can differ.
        expect(html, where).not.toMatch(/"price"\s*:/u);
        // The equivalents line left the price line for "The price" (spec 009 §14 A12 move 2): the
        // price element holds the amount and the inclusive text and nothing else;
        // `tests/unit/product-equivalents.test.tsx` pins its text.
        expect(
          [
            ...block(html, "data-fo-pdp-price").matchAll(
              /data-fo-price-equivalents/gu,
            ),
          ],
          where,
        ).toHaveLength(0);
      }
    }
  });

  it('prints the view\'s one equivalents line in "The price", never in the price element, and never a second amount (A12 move 2, AC-31)', async () => {
    const view = await viewOf("en", "PL", AMBER, { now: IN_WINDOW });
    expect(view.equivalents.price).toBeDefined();
    const html = render(view);
    expect([
      ...block(html, "data-fo-pdp-price").matchAll(
        /data-fo-price-equivalents/gu,
      ),
    ]).toHaveLength(0);
    // The price element: the amount and the inclusive text, nothing else.
    const selected = view.tiers.find(
      (tier) => tier.tierKey === view.selectedTierKey,
    );
    expect(readable(block(html, "data-fo-pdp-price"))).toBe(
      `${formatMoney(selected!.price, "en")} ${loadMessages("en", ["catalog"]).catalog.price.inclusive}`,
    );
    expect([
      ...block(html, "data-fo-price-summary").matchAll(
        /data-fo-price-equivalents/gu,
      ),
    ]).toHaveLength(1);
    expect([...html.matchAll(/data-fo-price-total/gu)]).toHaveLength(1);
  });
});

describe("no N-day freshness promise on the product page (founder, 2026-10-04)", () => {
  // "cant promise staying fresh": the guarantee is fresh-on-arrival, and its remedy wording waits
  // for the founder, so the page renders no freshness promise of any length (TASK-179).
  const N_DAY_FRESHNESS =
    /\b(?:\d+|seven)[-\s]days?\b[^.]{0,40}\bfresh|\bfresh[^.]{0,40}\b(?:\d+|seven)[-\s]days?\b|\b7-day\b/iu;

  it("renders none in any locale or picker state, though the view model carries the claim", async () => {
    expect(N_DAY_FRESHNESS.test("a 7-day freshness guarantee")).toBe(true);
    for (const locale of LOCALES) {
      for (const view of [
        await viewOf(locale, "DE", AMBER),
        await viewOf(locale, "PL", AMBER, { now: IN_WINDOW }),
        await liveViewOf(locale, AMBER, { now: WOMENS_DAY_WEEK }),
      ]) {
        expect(view.trust).toContain("freshnessGuarantee");
        const body = readable(render(view));
        expect(
          N_DAY_FRESHNESS.exec(body)?.[0],
          `${locale} ${view.delivery.state}`,
        ).toBe(undefined);
      }
    }
  });
});

describe("spec 009 §14 A11: the guarantee node is the same for every freshnessDays (TASK-172)", () => {
  // A11 withdrew A9's `{days}` plural: the promise is the condition on arrival, never a number of
  // days, so the product's own `freshnessDays` changes nothing on the page. The dataset requires
  // `freshnessDays` (spec 005), so "none" is the view itself: it carries no `freshnessDays` for a
  // page to read.
  const FIVE_DAY = "FO-FN-001"; // Farewell Wreath, freshnessDays 5
  const SEVEN_DAY = AMBER; // freshnessDays 7
  const THIRTY_DAY = ANTHURIUM; // a plant, freshnessDays 30

  it("renders the same trust text for a 5-day, a 7-day and a 30-day product, in every locale", async () => {
    const days = await Promise.all(
      [FIVE_DAY, SEVEN_DAY, THIRTY_DAY].map(
        async (sku) => (await getProduct(sku))?.freshnessDays,
      ),
    );
    expect(days).toEqual([5, 7, 30]);
    for (const locale of LOCALES) {
      const texts = await Promise.all(
        [FIVE_DAY, SEVEN_DAY, THIRTY_DAY].map(async (sku) => {
          const view = await viewOf(locale, "PL", sku, { now: IN_WINDOW });
          expect(view.trust, `${locale} ${sku}`).toContain(
            "freshnessGuarantee",
          );
          expect(JSON.stringify(view), `${locale} ${sku}`).not.toContain(
            "freshnessDays",
          );
          return readable(block(render(view), "data-fo-pdp-trust"));
        }),
      );
      const [five, seven, thirty] = texts;
      expect(five, locale).not.toBe("");
      expect(seven, locale).toBe(five);
      expect(thirty, locale).toBe(five);
      // No number token on the node equals any of the products' freshnessDays; "72" is allowed.
      const numbers = five?.match(/\d+/gu) ?? [];
      expect(numbers, locale).toContain("72");
      for (const value of days) {
        expect(numbers, `${locale} ${String(value)}`).not.toContain(
          String(value),
        );
      }
    }
  });
});

describe('AC-23 as amended, AC-34 (T-38 render half): add-ons in the page\'s currency, no VAT rate, the card "Included"', () => {
  /** The destination currency's own spellings, which a converted page's add-on may not print. */
  const ZLOTY = /zł|PLN/u;

  it.each([
    ["en", "EUR"],
    ["en-gb", "GBP"],
    ["pl", "PLN"],
  ] as const)(
    "%s: every add-on row prints its projected amount in %s, no %% rate, and the card reads Included",
    async (locale, currency) => {
      const view = await viewOf(locale, "PL", AMBER, { now: IN_WINDOW });
      expect(view.price.displayPrice.currency).toBe(currency);
      const html = render(view);
      const list = block(html, "data-fo-addon-list");
      const say = createTranslator({
        locale,
        messages: loadMessages(locale, ["product", "catalog", "nav"]),
      }) as unknown as (key: string) => string;
      // The approved `product.included`, its first letter set upright by CSS
      // (`first-letter:uppercase`), so the row reads "Included" with no new string.
      const included = say("product.included");
      expect(view.addons.length).toBeGreaterThan(1);
      // Read-only rows (§13 Q6, AC-22): nothing to tick.
      expect(list).not.toMatch(/<(input|button|select|textarea)[\s>]/u);
      for (const addon of view.addons) {
        const row = readable(block(list, `data-fo-addon="${addon.key}"`));
        // No VAT rate on any row (AC-34): no percentage at all.
        expect(row, addon.key).not.toContain("%");
        if (addon.key === "card") {
          // "Included", with no digit and no currency (A-founder-2026-10-14c clause 3).
          expect(row, addon.key).toContain(included);
          expect(
            /<span[^>]*class="([^"]*)"[^>]*data-fo-addon-price="included"/u.exec(
              block(list, 'data-fo-addon="card"'),
            )?.[1],
            addon.key,
          ).toMatch(/\bfirst-letter:uppercase\b/u);
          expect(row, addon.key).not.toMatch(/\d/u);
          expect(spaced(row), addon.key).not.toContain(
            spaced(formatMoney({ amountMinor: 0, currency }, locale)),
          );
          continue;
        }
        expect(addon.price.currency, addon.key).toBe(currency);
        expect(spaced(row), addon.key).toContain(
          spaced(formatMoney(addon.price, locale)),
        );
        if (currency !== "PLN") {
          expect(ZLOTY.exec(row)?.[0], addon.key).toBe(undefined);
        }
      }
      // The section says once that its prices include VAT, with the approved key item 8A draws
      // (`nav.utility.pricesInclude`, "Prices include delivery and VAT"; TASK-278, TASK-286).
      const note = readable(block(html, "data-fo-addon-vat"));
      expect(note).toBe(say("nav.utility.pricesInclude"));
      expect(html.split("data-fo-addon-vat").length - 1).toBe(1);
    },
  );

  it("with stale FX the bouquet and every add-on show the destination currency together", async () => {
    const view = await viewOf("en-gb", "PL", AMBER, { now: WOMENS_DAY_WEEK });
    expect(view.fx.state).toBe("fallback");
    const list = block(render(view), "data-fo-addon-list");
    for (const addon of view.addons.filter((line) => line.key !== "card")) {
      expect(addon.price.currency, addon.key).toBe("PLN");
      expect(
        spaced(readable(block(list, `data-fo-addon="${addon.key}"`))),
      ).toContain(spaced(formatMoney(addon.price, "en-gb")));
    }
  });
});

describe("AC-23 as rebound, T-23 (TASK-286, item 8A): the add-ons are a plain ruled price list", () => {
  /** A class that would make a row read as a box, a card or a control (8A: "no box, no hover, no pointer"). */
  const CONTROL_LOOK =
    /(?:^|\s)(?:bg-[a-z]|rounded|shadow|ring|cursor-pointer|hover:|focus:|active:|outline)/u;

  /** Every class token on the element `marker` opens. */
  function classesOf(html: string, marker: string): readonly string[] {
    const open = block(html, marker).slice(
      0,
      block(html, marker).indexOf(">") + 1,
    );
    return (/class="([^"]*)"/u.exec(open)?.[1] ?? "").split(/\s+/u);
  }

  it.each(["en", "en-gb", "de", "pl"] as const)(
    "%s: ruled rows under one rule, the VAT sentence once above them, no box and no control",
    async (locale) => {
      const view = await viewOf(locale, "PL", AMBER, { now: IN_WINDOW });
      const html = render(view);
      const section = block(html, "data-fo-pdp-addons");
      const list = block(section, "data-fo-addon-list");
      expect(view.addons.length).toBeGreaterThan(1);

      // The list opens with one rule, and every row closes with its own (`.ao-list`, `.ao-row`).
      expect(classesOf(section, "data-fo-addon-list")).toEqual(
        expect.arrayContaining(["border-t", "border-rule"]),
      );
      for (const addon of view.addons) {
        const marker = `data-fo-addon="${addon.key}"`;
        const classes = classesOf(list, marker);
        expect(classes, addon.key).toEqual(
          expect.arrayContaining(["border-b", "border-rule"]),
        );
        expect(classes.join(" "), addon.key).not.toMatch(CONTROL_LOOK);
        expect(block(list, marker), addon.key).not.toMatch(
          /<(?:input|button|select|textarea|label|a)[\s>]/u,
        );
      }
      expect(classesOf(section, "data-fo-addon-list").join(" ")).not.toMatch(
        CONTROL_LOOK,
      );

      // One VAT sentence for the section, under the heading and above the rows.
      expect(section.split("data-fo-addon-vat").length - 1).toBe(1);
      expect(section.indexOf("data-fo-addon-vat")).toBeLessThan(
        section.indexOf("data-fo-addon-list"),
      );
      expect(section.indexOf("pdp-addons-heading")).toBeLessThan(
        section.indexOf("data-fo-addon-vat"),
      );
    },
  );
});

describe("AC-25: one `priority` image with a matching preload, and none without a photograph", () => {
  it("preloads the hero, and only the hero, from the srcset it renders", async () => {
    const view = await viewOf("en", "PL", AMBER, { now: IN_WINDOW });
    expect(view.gallery.kind).toBe("photos");
    const html = render(view);
    const nominations = lcpNominations(html);
    expect(nominations.high).toBe(1);
    expect(nominations.preloaded).toHaveLength(1);
    const gallery = block(html, 'data-fo-gallery="photos"');
    const heroSource = /<source[^>]*srcSet="([^"]+)"/iu.exec(gallery)?.[1];
    expect(nominations.preloaded[0]?.srcset).toBe(heroSource);
    expect(gallery).toMatch(/<img[^>]*fetchpriority="high"/iu);
  });

  it("renders no `<img>` and no honesty label in the gallery of a product with no photograph", async () => {
    const view = withoutMedia(
      await viewOf("en", "PL", ANTHURIUM, { now: IN_WINDOW }),
    );
    expect(view.gallery.kind).toBe("placeholder");
    const gallery = block(render(view), 'data-fo-gallery="placeholder"');
    expect(gallery).not.toContain("<img");
    expect(gallery).not.toContain("Example arrangement");
    // The wordless, `aria-hidden` box (spec 043 AC-14; TASK-290): no text at all.
    expect(gallery).not.toContain("Photography to supply");
    expect(gallery).toMatch(
      /<div[^>]*data-fo-media-placeholder="no-asset"[^>]*aria-hidden="true"[^>]*><\/div>/u,
    );
  });
});

/* -------------------------------------------------------------------------- */
/* `/dev/components` — the gallery's fixtures are values the page could get.  */
/* -------------------------------------------------------------------------- */

describe("the gallery's product fixtures are shapes `productView()` could produce (T-09, T-23 via /dev/components)", () => {
  it("parses every picker state and every chip with the calendar's own schema", async () => {
    const { DeliveryWindowSchema } =
      await import("../../src/modules/geo/delivery/schemas.ts");
    const gallery =
      await import("../../src/app/(dev)/dev/components/product.ts");
    for (const delivery of [
      gallery.PRODUCT_DELIVERY_LIVE,
      gallery.PRODUCT_DELIVERY_PREVIEW,
      gallery.PRODUCT_DELIVERY_UNAVAILABLE,
    ]) {
      expect(
        DeliveryWindowSchema.safeParse(delivery).error,
        delivery.state,
      ).toBe(undefined);
    }
    for (const [name, chip] of Object.entries(gallery.PRODUCT_CHIPS)) {
      const window = {
        state: "live",
        timeZone: gallery.PRODUCT_CHIP_ZONE,
        cutoffLocal: gallery.PRODUCT_CHIP_CUTOFF,
        noticeKey: "delivery.picker.live",
        dates: [chip],
      };
      expect(DeliveryWindowSchema.safeParse(window).error, name).toBe(
        undefined,
      );
    }
  });

  it("prices each summary as the configuration it names — the tier, plus the chosen date's chip", async () => {
    const gallery =
      await import("../../src/app/(dev)/dev/components/product.ts");
    for (const [name, view] of Object.entries(gallery.PRODUCT_SUMMARIES)) {
      const tier = view.tiers.find(
        (option) => option.tierKey === view.selectedTierKey,
      );
      const fee =
        view.selectedDate === undefined
          ? undefined
          : view.delivery.dates.find((date) => date.date === view.selectedDate)
              ?.surcharge;
      expect(view.price.displayPrice.currency, name).toBe(tier?.price.currency);
      expect(view.price.displayPrice.amountMinor, name).toBe(
        (tier?.price.amountMinor ?? Number.NaN) + (fee?.amountMinor ?? 0),
      );
      expect(view.fx.state === "fallback", name).toBe(
        view.fx.noticeKey !== undefined,
      );
    }
    expect(gallery.PRODUCT_SUMMARIES["surcharge"]?.selectedDate).toBe(
      gallery.PRODUCT_SURCHARGE_DATE,
    );
  });
});

describe("the preview picker closes every date on the radio itself (TASK-197; breaker H4)", () => {
  it("renders every `preview` chip's radio `disabled`, in every locale, with no disabled fieldset", async () => {
    for (const locale of LOCALES) {
      const view = await viewOf(locale, "PL", AMBER, { now: WOMENS_DAY_WEEK });
      expect(view.delivery.state, locale).toBe("preview");
      const html = render(view);
      const grid = chips(html);
      expect(grid.size, locale).toBe(view.delivery.dates.length);
      for (const [date, chip] of grid) {
        expect(chip, `${locale} ${date}`).toMatch(/<input[^>]*\bdisabled\b/u);
      }
      // The row stays focusable: the group is not a disabled fieldset.
      expect(block(html, 'data-fo-picker-state="preview"'), locale).not.toMatch(
        /^<fieldset[^>]*\bdisabled\b/u,
      );
    }
  });
});

describe("withdrawn photographs render the honest placeholder (TASK-190, TASK-197 carry-forward (d))", () => {
  it("draws Peace Lily (FO-PT-004) and Olive Sapling (FO-PT-006) as the placeholder: no <img>, no preload", async () => {
    for (const sku of ["FO-PT-004", "FO-PT-006"]) {
      const view = await viewOf("en", "PL", sku, { now: IN_WINDOW });
      expect(view.gallery.kind, sku).toBe("placeholder");
      const html = render(view);
      expect(html, sku).toMatch(/data-fo-gallery="placeholder"/u);
      expect(block(html, "data-fo-pdp-gallery"), sku).not.toMatch(/<img/u);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* TASK-228 — every figure of the size follows the buyer (spec 009 §14 A12,   */
/* AC-31, T-34 unit half; spec 004 AC-48).                                    */
/* -------------------------------------------------------------------------- */

/** Every `data-fo-say-<slot>` of each size radio, by tier key, entity-decoded. */
function sayOf(
  html: string,
): ReadonlyMap<string, Readonly<Record<string, string>>> {
  const found = new Map<string, Record<string, string>>();
  for (const match of html.matchAll(/<input[^>]*name="tier"[^>]*>/gu)) {
    const tag = match[0];
    const say: Record<string, string> = {};
    for (const attr of tag.matchAll(/data-fo-say-([a-z0-9-]+)="([^"]*)"/gu)) {
      say[attr[1] ?? ""] = decode(attr[2] ?? "");
    }
    found.set(/value="([^"]+)"/u.exec(tag)?.[1] ?? "", say);
  }
  return found;
}

/** Every element that shows a figure of the size: its slot and its server text, in order. */
function slotsOf(html: string): readonly (readonly [string, string])[] {
  return [
    ...html.matchAll(
      /<([a-z]+)[^>]*data-fo-tier-slot="([a-z]+)"[^>]*>([^<]*)<\/\1>/gu,
    ),
  ].map((match) => [match[2] ?? "", decode(match[3] ?? "")] as const);
}

/** The views T-34 names: fresh and stale FX, a non-default size, and `live` with a chosen date. */
async function sizeCases(): Promise<readonly ProductView[]> {
  const fresh = await viewOf("en", "PL", AMBER, { now: IN_WINDOW });
  // Read the other size from the dataset, never by name (TASK-240 moves the stem counts).
  const other = fresh.tiers.find((tier) => !tier.isDefault)?.tierKey;
  if (other === undefined) throw new Error("Amber Hour has more than one size");
  return [
    fresh,
    await viewOf("en-gb", "PL", AMBER, {
      now: IN_WINDOW,
      selection: { tierKey: other },
    }),
    await viewOf("pl", "PL", AMBER, { now: WOMENS_DAY_WEEK }),
    await viewOf("de", "DE", AMBER, { now: IN_WINDOW }),
    await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK }),
  ];
}

describe("TASK-228 (spec 009 AC-31, T-34 unit half; spec 004 AC-48): each size carries what every place shows for it", () => {
  it("each size's radio carries its own price, label, total and equivalents line, from the view model", async () => {
    for (const view of await sizeCases()) {
      const where = `${view.locale} ${view.fx.state} ${view.delivery.state} ${view.selectedTierKey}`;
      const html = render(view);
      const say = sayOf(html);
      const labels = tierLabels(html);
      const t = createTranslator({
        locale: view.locale,
        messages: loadMessages(view.locale as Locale, ["catalog"]),
      }) as unknown as (key: string, values?: Record<string, string>) => string;
      expect([...say.keys()], where).toEqual(
        view.tiers.map((tier) => tier.tierKey),
      );
      for (const tier of view.tiers) {
        const own = say.get(tier.tierKey) ?? {};
        const at = `${where}: ${tier.tierKey}`;
        expect(own.price, at).toBe(
          formatMoney(tier.price, view.locale as Locale),
        );
        expect(own.label, at).toBe(
          firstText(
            labels.get(tier.tierKey) ?? "",
            /data-fo-tier-label[^>]*>([^<]*)</u,
          ),
        );
        // With no date chosen, the size's total is its own price; with one, the size carries its
        // total on every selectable date, each the totals table's entry. Read off the view, never
        // summed (TASK-129).
        const money = (amountMinor: number): string =>
          formatMoney(
            { amountMinor, currency: tier.price.currency },
            view.locale as Locale,
          );
        const expected =
          view.selectedDate === undefined
            ? { total: money(tier.price.amountMinor) }
            : Object.fromEntries(
                Object.entries(view.totals[tier.tierKey] ?? {}).map(
                  ([date, amount]) => [`total-${date}`, money(amount)],
                ),
              );
        expect(
          Object.fromEntries(
            Object.entries(own).filter(([slot]) => slot.startsWith("total")),
          ),
          at,
        ).toEqual(expected);
        const line = view.equivalents.tiers?.[tier.tierKey];
        if (line === undefined) {
          expect(own.equivalents, at).toBeUndefined();
        } else {
          expect(own.equivalents, at).toBe(
            t(
              "catalog.price.equivalents",
              equivalentsMessageValues(line, view.locale as Locale),
            ),
          );
        }
      }
    }
  });

  it("in `live` with a surcharged date chosen, every size's total carries the date's fee (breaker H5)", async () => {
    const plain = await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK });
    const surcharged = plain.delivery.dates.find(
      (date) => date.selectable && date.surcharge !== undefined,
    );
    if (surcharged?.surcharge === undefined) {
      throw new Error("the Women's Day week has a surcharged selectable date");
    }
    const view = await liveViewOf("en", AMBER, {
      now: WOMENS_DAY_WEEK,
      selection: { date: surcharged.date },
    });
    expect(view.selectedDate).toBe(surcharged.date);
    const html = render(view);
    const say = sayOf(html);
    // The page's one total for the selected size, as the server prints it.
    const pageTotal = decode(
      /data-fo-price-total[^>]*>([^<]+)</u.exec(html)?.[1] ?? "",
    );
    expect(say.get(view.selectedTierKey)?.[`total-${surcharged.date}`]).toBe(
      pageTotal,
    );
    for (const tier of view.tiers) {
      const at = tier.tierKey;
      const undated = formatMoney(tier.price, "en");
      const own = say.get(tier.tierKey)?.[`total-${surcharged.date}`];
      // Not the size's own price: the chosen date's fee is in it, for every size.
      expect(own, at).not.toBe(undated);
      const entry = view.totals[tier.tierKey]?.[surcharged.date];
      expect(entry, at).toBe(
        tier.price.amountMinor + surcharged.surcharge.amountMinor,
      );
      expect(own, at).toBe(
        formatMoney(
          { amountMinor: entry ?? -1, currency: tier.price.currency },
          "en",
        ),
      );
    }
  });

  it("every place that shows the size prints the selected size's server string, so the island and the server agree", async () => {
    for (const view of await sizeCases()) {
      const where = `${view.locale} ${view.fx.state} ${view.delivery.state} ${view.selectedTierKey}`;
      const html = render(view, routeEntry(view));
      const checked = sayOf(html).get(view.selectedTierKey) ?? {};
      const slots = slotsOf(html);
      // The buy price, "The price" tier row and the bar (whose live twins carry no price, `d1210`);
      // the tier row's and the bar's label; the one total; the one equivalents line where FX is
      // fresh. The bar's price is two slots: the drawn amount and the unseen copy that holds its
      // edge (TASK-677), so a new size's price resizes the cell it is drawn in.
      const count = (slot: string): number =>
        slots.filter(([kind]) => kind === slot).length;
      const inBar = view.delivery.state === "live" ? 0 : 1;
      expect(count("price"), where).toBe(2 + 2 * inBar);
      expect(count("label"), where).toBe(1 + inBar);
      expect(count("total"), where).toBe(1);
      expect(count("equivalents"), where).toBe(
        view.equivalents.price === undefined ? 0 : 1,
      );
      // Read the way the island reads it: the slot's string on the chosen date, else undated.
      const carrier = {
        getAttribute: (name: string) =>
          checked[name.replace("data-fo-say-", "")] ?? null,
      };
      for (const [slot, text] of slots) {
        expect(text, `${where}: ${slot}`).toBe(
          sayFor(carrier, slot, view.selectedDate),
        );
      }
      // The total slot is the one `aria-live` total, and it is the view's price, byte for byte.
      expect(
        firstText(html, /data-fo-tier-slot="total"[^>]*>([^<]*)</u),
        where,
      ).toBe(formatMoney(view.price.displayPrice, view.locale as Locale));
    }
  });

  it("each size's equivalents line converts that size's price, not the selected one's", async () => {
    const view = await viewOf("en", "PL", AMBER, { now: IN_WINDOW });
    const lines = view.equivalents.tiers ?? {};
    expect(Object.keys(lines).sort()).toEqual(
      view.tiers.map((tier) => tier.tierKey).sort(),
    );
    expect(lines[view.selectedTierKey]).toEqual(view.equivalents.price);
    for (const tier of view.tiers) {
      const expected = await priceEquivalents(
        await priceProjection("en", {
          productId: AMBER,
          tierKey: tier.tierKey,
          countryIso: "PL",
          now: IN_WINDOW,
        }),
        IN_WINDOW,
      );
      expect(lines[tier.tierKey], tier.tierKey).toEqual({
        asOf: expected?.asOf,
        amounts: [...(expected?.amounts ?? [])],
      });
    }
    // Three sizes, three prices, three different lines.
    expect(
      new Set(Object.values(lines).map((line) => JSON.stringify(line))).size,
    ).toBe(view.tiers.length);
  });
});

/* -------------------------------------------------------------------------- */
/* Spec 009 AC-35 / T-39 — no delivery-facts block on the product page.       */
/* -------------------------------------------------------------------------- */

describe("spec 009 AC-35 / T-39 (unit half): the product page has no delivery-facts block", () => {
  /** Every `corridor.facts.*` sentence a reader could recognise: whole phrases, no placeholder. */
  function factsPhrases(locale: Locale): readonly string[] {
    const found: string[] = [];
    const walk = (node: unknown): void => {
      if (typeof node === "string") {
        // Three words or more: a label such as "Order by" is also the live picker's own
        // cutoff line, which the page keeps (AC-8); the block's sentences are its own.
        if (!node.includes("{") && node.trim().split(/\s+/u).length >= 3) {
          found.push(node);
        }
        return;
      }
      if (node !== null && typeof node === "object") {
        for (const value of Object.values(node)) walk(value);
      }
    };
    walk(
      (loadMessages(locale, ["corridor"]) as { corridor: { facts: unknown } })
        .corridor.facts,
    );
    return found;
  }

  it("renders no facts block and no `corridor.facts` value in four locales and three picker states, and the sections follow A12's order without it", async () => {
    for (const locale of LOCALES) {
      const phrases = factsPhrases(locale);
      expect(phrases.length, locale).toBeGreaterThan(5);
      for (const view of [
        await viewOf(locale, "DE", AMBER),
        await viewOf(locale, "PL", AMBER, { now: WOMENS_DAY_WEEK }),
        await liveViewOf(locale, AMBER, { now: WOMENS_DAY_WEEK }),
      ]) {
        const where = `${locale} ${view.delivery.state}`;
        const html = render(view);
        expect(html, where).not.toContain("data-fo-pdp-facts");
        expect(html, where).not.toContain("data-fo-facts");
        const text = readable(html);
        for (const phrase of phrases) {
          expect(text.includes(readable(phrase)), `${where}: ${phrase}`).toBe(
            false,
          );
        }
        // A12's order below the action, without the facts and without the card, which sits in the
        // buy form since spec 009 §14 A-orchestrator-2026-12-10d: about, trust, add-ons, "The
        // price", then related products, and no other section between them.
        const more = block(html, "data-fo-pdp-more");
        const sections = [
          ...more.matchAll(
            /data-fo-pdp-(about|trust|card|addons|the-price)(?=[\s=>])/gu,
          ),
        ].map((match) => match[1]);
        expect(sections, where).toEqual([
          "about",
          "trust",
          "addons",
          "the-price",
        ]);
        expect(html.indexOf("data-fo-pdp-related"), where).toBeGreaterThan(
          html.indexOf("data-fo-pdp-the-price"),
        );
      }
    }
  });

  it("the view model carries no facts field, so no template can render one", async () => {
    const view = await viewOf("en", "PL", AMBER, { now: WOMENS_DAY_WEEK });
    expect(Object.keys(view)).not.toContain("facts");
  });
});

/* -------------------------------------------------------------------------- */
/* TASK-230 — a date chip that cannot be chosen looks it (spec 009 AC-7, AC-28). */
/* -------------------------------------------------------------------------- */

describe("TASK-230 (spec 009 AC-7, AC-28): every disabled chip is muted beside its worded reason, never struck", () => {
  it("mutes exactly the chips whose radio is disabled, in `preview` and `live`, in four locales", async () => {
    for (const locale of LOCALES) {
      for (const view of [
        await viewOf(locale, "PL", AMBER, { now: WOMENS_DAY_WEEK }),
        await liveViewOf(locale, AMBER, { now: WOMENS_DAY_WEEK }),
      ]) {
        const where = `${locale} ${view.delivery.state}`;
        const html = render(view);
        const found = chips(html);
        expect(found.size, where).toBe(view.delivery.dates.length);
        let muted = 0;
        for (const [date, chip] of found) {
          const open = /<label[^>]*>/u.exec(chip)?.[0] ?? "";
          const disabled = /<input[^>]*\sdisabled=""/u.test(chip);
          expect(open.includes("data-fo-date-muted"), `${where} ${date}`).toBe(
            disabled,
          );
          if (!disabled) {
            expect(open, `${where} ${date}`).toContain("bg-card");
            expect(open, `${where} ${date}`).not.toContain("border-dashed");
            continue;
          }
          muted += 1;
          // The muted band, the subtle ink and a dashed edge: a shape cue as well as a colour.
          expect(open, `${where} ${date}`).toContain("bg-surface-muted");
          expect(open, `${where} ${date}`).toContain("text-ink-subtle");
          expect(open, `${where} ${date}`).toContain("border-dashed");
          expect(open, `${where} ${date}`).not.toMatch(/\bbg-card\b/u);
          // Its reason is still words in its accessible name (AC-7): its own caption line or
          // the picker's shared notice, named by `aria-labelledby`.
          const ids =
            /aria-labelledby="([^"]+)"/u.exec(chip)?.[1]?.split(" ") ?? [];
          expect(ids.length, `${where} ${date}: named by its reason`).toBe(2);
          const reason = readable(
            new RegExp(`id="${ids[1] ?? "!"}"[^>]*>([^<]+)<`, "u").exec(
              html,
            )?.[1] ?? "",
          );
          expect(
            reason.length,
            `${where} ${date}: reason words`,
          ).toBeGreaterThan(10);
        }
        // `preview` closes every date; `live` closes at least the Sundays.
        expect(muted, where).toBeGreaterThan(0);
        if (view.delivery.state === "preview") {
          expect(muted, where).toBe(found.size);
        }
        // Never struck through (AC-21; the README's 2026-10-14 ruling).
        expect(block(html, "data-fo-date-grid"), where).not.toMatch(
          /line-through/u,
        );
      }
    }
  });
});

describe("TASK-249 (N-07, spec 004 AC-50, §8 WCAG 2.4.3): the trail is the first stop in <main>, in one DOM order", () => {
  /** The route's own mount: the trail on the phone too (`phone="trail"`, no back link). */
  function routeRender(view: ProductView): string {
    return renderToStaticMarkup(
      <NextIntlClientProvider
        locale={view.locale}
        messages={loadMessages(view.locale as Locale, [...NAMESPACES])}
        timeZone="UTC"
      >
        <ProductPage
          breadcrumb={
            <ListingBreadcrumb crumbs={view.breadcrumb} phone="trail" />
          }
          view={view}
        />
      </NextIntlClientProvider>,
    );
  }

  /** The first element in `<main>` a Tab can stop at, as its opening tag. */
  function firstTabStop(html: string): string {
    const main = html.slice(html.indexOf("<main"));
    const stop =
      /<(?:a\s[^>]*href=|button\b|input\b|select\b|textarea\b|summary\b|[a-z]+\s[^>]*tabindex="0")[^>]*>/u.exec(
        main.slice(main.indexOf(">") + 1),
      );
    return stop?.[0] ?? "";
  }

  it("en-gb Amber Hour: main's first tab stop is the trail's Home link, and the trail precedes the gallery and the buy section", async () => {
    const view = await viewOf("en-gb", "PL", AMBER);
    const html = routeRender(view);
    // The one value: the Home crumb's link, restated rather than read from the view.
    expect(firstTabStop(html)).toMatch(/^<a [^>]*href="\/en-gb"/u);
    const first = html.slice(html.indexOf("data-fo-pdp-first"));
    const trail = first.indexOf("data-fo-pdp-trail");
    const gallery = first.indexOf("data-fo-pdp-gallery");
    const buy = first.indexOf("data-fo-pdp-buy");
    expect(trail).toBeGreaterThan(-1);
    expect(trail).toBeLessThan(gallery);
    expect(gallery).toBeLessThan(buy);
    expect(first.slice(trail, gallery)).toContain("data-fo-breadcrumb-trail");
  });

  it("the trail is placed, not moved: row 3 under the buy section below md, row 1 from md, and the phone grid's focus follows its rows", async () => {
    const html = routeRender(await viewOf("en-gb", "PL", AMBER));
    const grid = /<div class="([^"]*)" data-fo-pdp-first/u.exec(html)?.[1];
    expect(grid?.split(" ")).toContain("max-md:[reading-flow:grid-rows]");
    const trail = /<div class="([^"]*)" data-fo-pdp-trail/u.exec(html)?.[1];
    expect(trail?.split(" ")).toEqual(
      expect.arrayContaining(["max-md:row-start-3", "md:row-start-1"]),
    );
  });
});

/**
 * The page's one `GET` form (spec 009 §2, §5.2, §14 A10, AC-15; AC-13's JS-off half is built here
 * and asserted in TASK-129's T-13; TASK-128). It submits to the **bare** product URL, holds every
 * size radio and every date radio, holds the submit only in `live`, and draws nothing of its own.
 */
describe("the product form (TASK-128)", () => {
  /** The one `<form …>…</form>` of the markup, and its opening tag. */
  const formOf = (html: string): { open: string; body: string } => {
    const forms = html.match(/<form\b[^>]*>[\s\S]*?<\/form>/gu) ?? [];
    expect(forms).toHaveLength(1);
    const [form = ""] = forms;
    return { open: /^<form\b[^>]*>/u.exec(form)?.[0] ?? "", body: form };
  };
  const count = (html: string, pattern: RegExp): number =>
    html.match(pattern)?.length ?? 0;

  for (const [state, make] of [
    ["live", () => liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK })],
    ["preview", () => viewOf("en", "PL", AMBER, { now: WOMENS_DAY_WEEK })],
    ["unavailable", () => viewOf("en", "DE", AMBER, { now: WOMENS_DAY_WEEK })],
  ] as const) {
    it(`${state}: one form that posts to the select route, holding every size and date radio and the card message (spec 009 §14 A-orchestrator-2026-12-10d)`, async () => {
      const view = await make();
      expect(view.delivery.state).toBe(state);
      const html = render(view);
      const { open, body } = formOf(html);
      // The form holds the card message, so it never submits by `GET` (AC-39): its own submit
      // ("Use this date") posts to the thin route that answers 303 to `?tier=…&date=…`.
      expect(open).toContain('method="post"');
      expect(open).toContain(`action="${PRODUCT_SELECT_PATH}"`);
      expect(body).toMatch(/<textarea[^>]*\sname="cardMessage"/u);
      expect(html).not.toMatch(/method="get"|formMethod="get"/iu);
      // What the select route needs to find this page again, and nothing personal.
      for (const [name, value] of [
        ["locale", view.locale],
        ["countryIso", view.country.iso2],
        ["sku", view.product.sku],
      ] as const) {
        expect(body).toContain(
          `<input type="hidden" name="${name}" value="${value}"/>`,
        );
      }
      // `display: contents`: the buy section's grid places its two blocks as before.
      expect(open).toMatch(/class="contents"/u);
      const tiers = count(html, /name="tier"/gu);
      expect(tiers).toBe(view.tiers.length);
      expect(count(body, /name="tier"/gu)).toBe(tiers);
      const dates = count(html, /name="date"/gu);
      expect(count(body, /name="date"/gu)).toBe(dates);
      // The submit renders only where a date can be chosen (TASK-126), inside the form.
      const submits = count(html, /type="submit"/gu);
      expect(submits).toBe(state === "live" ? 1 : 0);
      expect(count(body, /type="submit"/gu)).toBe(submits);
      if (state === "live") expect(dates).toBeGreaterThan(0);
    });
  }

  it("is never an `<a href>` carrying `tier` or `date` (AC-15)", async () => {
    for (const view of [
      await liveViewOf("en", AMBER, { now: WOMENS_DAY_WEEK }),
      await viewOf("de", "PL", AMBER, { now: WOMENS_DAY_WEEK }),
    ]) {
      const hrefs = [
        ...render(view).matchAll(/<a\b[^>]*\bhref="([^"]*)"/gu),
      ].map((match) => match[1] ?? "");
      expect(hrefs.length).toBeGreaterThan(5);
      expect(hrefs.filter((href) => /[?&](?:tier|date)=/u.test(href))).toEqual(
        [],
      );
    }
  });
});

/* -------------------------------------------------------------------------- */
/* TASK-129 — the island shows what the server renders, byte for byte (spec    */
/* 009 AC-13, T-13 unit half).                                                 */
/* -------------------------------------------------------------------------- */

/** One tag's attributes, entity-decoded, as a carrier the island can read. */
function attributesOf(
  tag: string,
): SayCarrier & { has(name: string): boolean } {
  const attrs = new Map(
    [...tag.matchAll(/\s([a-z][a-z0-9-]*)="([^"]*)"/gu)].map(
      (match) => [match[1] ?? "", decode(match[2] ?? "")] as const,
    ),
  );
  return {
    getAttribute: (name) => attrs.get(name) ?? null,
    has: (name) => attrs.has(name),
  };
}

/** The size carrier of `tierKey`: its radio, or the single size's text. */
function sizeCarrierOf(html: string, tierKey: string): SayCarrier {
  for (const match of html.matchAll(
    /<(?:input|p)\s[^>]*data-fo-say-price="[^"]*"[^>]*>/gu,
  )) {
    const carrier = attributesOf(match[0]);
    if (
      carrier.getAttribute("value") === tierKey ||
      carrier.getAttribute("data-fo-tier") === tierKey
    ) {
      return carrier;
    }
  }
  throw new Error(`no carrier for ${tierKey}`);
}

interface FakeSlot {
  readonly dataset: { foTierSlot: string };
  textContent: string;
}
interface FakeRow {
  readonly dataset: { foFeeDate: string };
  hidden: boolean;
}

/**
 * The default page as the island finds it after the buyer checks `tierKey` and `date`: its slots
 * and surcharge lines read off the server HTML, behind the four selectors the island queries.
 */
function pageAfterChoosing(
  html: string,
  tierKey: string,
  date: string,
): { root: ParentNode; slots: FakeSlot[]; rows: FakeRow[] } {
  const slots: FakeSlot[] = slotsOf(html).map(([slot, text]) => ({
    dataset: { foTierSlot: slot },
    textContent: text,
  }));
  const rows: FakeRow[] = [
    ...html.matchAll(/<div[^>]*data-fo-fee-date="([^"]+)"[^>]*>/gu),
  ].map((match) => ({
    dataset: { foFeeDate: match[1] ?? "" },
    hidden: match[0].includes('hidden=""'),
  }));
  const size = sizeCarrierOf(html, tierKey);
  const root = {
    querySelector: (selector: string) =>
      selector === CHOSEN_SIZE_SELECTOR
        ? size
        : selector === CHOSEN_DATE_SELECTOR
          ? { value: date }
          : null,
    querySelectorAll: (selector: string) =>
      selector === TIER_SLOT_SELECTOR
        ? slots
        : selector === FEE_ROW_SELECTOR
          ? rows
          : [],
  } as unknown as ParentNode;
  return { root, slots, rows };
}

/** The surcharge lines the page shows (not `hidden`), each without its `hidden` attribute. */
function shownFeeRows(html: string): readonly string[] {
  return [...html.matchAll(/data-fo-fee-date="([^"]+)"/gu)]
    .map((match) => block(html, `data-fo-fee-date="${match[1] ?? ""}"`))
    .filter((row) => !/^<div[^>]*hidden=""/u.test(row));
}

describe("TASK-129 (spec 009 AC-13, T-13 unit half): with JS on, the page shows what the server renders for the same selection", () => {
  it("every tier x every selectable date of a fixture product: each slot, the total included, equals the server's byte for byte", async () => {
    for (const locale of ["en", "pl"] as const) {
      const start = await liveViewOf(locale, AMBER, { now: WOMENS_DAY_WEEK });
      const page = render(start);
      const dates = start.delivery.dates
        .filter((day) => day.selectable)
        .map((day) => day.date);
      // A real grid: several dates, one of them with a fee, and three sizes.
      expect(dates.length, locale).toBeGreaterThan(3);
      expect(start.tiers.length, locale).toBe(3);
      expect(
        start.delivery.dates.some(
          (day) => day.selectable && day.surcharge !== undefined,
        ),
        locale,
      ).toBe(true);
      for (const tier of start.tiers) {
        for (const date of dates) {
          const at = `${locale} ${tier.tierKey} ${date}`;
          const server = render(
            await liveViewOf(locale, AMBER, {
              now: WOMENS_DAY_WEEK,
              selection: { tierKey: tier.tierKey, date },
            }),
          );
          const { root, slots, rows } = pageAfterChoosing(
            page,
            tier.tierKey,
            date,
          );
          showSelection(root);
          const served = slotsOf(server);
          expect(
            slots.map((slot) => [slot.dataset.foTierSlot, slot.textContent]),
            at,
          ).toEqual(served);
          // The one total, named: what the live region announces.
          expect(
            slots.find((slot) => slot.dataset.foTierSlot === "total")
              ?.textContent,
            at,
          ).toBe(
            decode(
              firstText(server, /data-fo-tier-slot="total"[^>]*>([^<]*)</u),
            ),
          );
          // The surcharge line the island shows is the one the server shows, byte for byte.
          const shownByIsland = rows
            .filter((row) => !row.hidden)
            .map((row) => row.dataset.foFeeDate);
          const servedRows = shownFeeRows(server);
          expect(shownByIsland, at).toEqual(
            servedRows.length === 0 ? [] : [date],
          );
          for (const row of servedRows) {
            expect(
              block(page, `data-fo-fee-date="${date}"`).replace(
                ' hidden=""',
                "",
              ),
              at,
            ).toBe(row);
          }
        }
      }
    }
  }, 60_000);

  it("a single-size product follows the date too: its text carries the size's total on every date", async () => {
    const start = await liveViewOf("en", ANTHURIUM, { now: WOMENS_DAY_WEEK });
    expect(start.tiers.length).toBe(1);
    const page = render(start);
    const [only] = start.tiers;
    const dates = Object.keys(start.totals[only?.tierKey ?? ""] ?? {});
    expect(dates.length).toBeGreaterThan(3);
    for (const date of dates) {
      const server = render(
        await liveViewOf("en", ANTHURIUM, {
          now: WOMENS_DAY_WEEK,
          selection: { date },
        }),
      );
      const { root, slots } = pageAfterChoosing(
        page,
        only?.tierKey ?? "",
        date,
      );
      showSelection(root);
      expect(
        slots.find((slot) => slot.dataset.foTierSlot === "total")?.textContent,
        date,
      ).toBe(
        decode(firstText(server, /data-fo-tier-slot="total"[^>]*>([^<]*)</u)),
      );
    }
  });

  it("writes a slot only when its text moves, so the live region speaks once per change", () => {
    const writes: string[] = [];
    const slot = {
      dataset: { foTierSlot: "total" },
      get textContent(): string {
        return "£40.00";
      },
      set textContent(text: string) {
        writes.push(text);
      },
    };
    const size = attributesOf(
      '<input data-fo-say-total-2027-03-02="£40.00" data-fo-say-total-2027-03-08="£45.00">',
    );
    const root = (date: string): ParentNode =>
      ({
        querySelector: (selector: string) =>
          selector === CHOSEN_SIZE_SELECTOR
            ? size
            : selector === CHOSEN_DATE_SELECTOR
              ? { value: date }
              : null,
        querySelectorAll: (selector: string) =>
          selector === TIER_SLOT_SELECTOR ? [slot] : [],
      }) as unknown as ParentNode;
    showSelection(root("2027-03-02"));
    expect(writes).toEqual([]);
    showSelection(root("2027-03-08"));
    expect(writes).toEqual(["£45.00"]);
  });
});
