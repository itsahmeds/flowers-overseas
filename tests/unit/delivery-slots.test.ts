/**
 * T-115's unit half (spec 004 §14 A-founder-2026-10-24a item 10, AC-109; TASK-393): the countdown's
 * facts. `nextDeliverySlots()` is the window's next two selectable dates, each with the instant
 * the calendar stops offering it (that day's authored cutoff on the destination's wall clock,
 * DST nights included), `null` unless the window is `live`; and with today's data no country card
 * carries a slot (AC-34 re-run).
 *
 * The browser halves (served HTML byte-identical across cookies and headers, the scan of every
 * page for `data-fo-slots` and order-by text) are T-115's e2e, owed to the later test pass.
 */
import { describe, expect, it } from "vitest";

import type { CountryIso2 } from "../../src/config/countries.ts";
import { productCardView } from "../../src/modules/catalog/listing.ts";
import { listProducts } from "../../src/modules/catalog/read.ts";
import {
  pricesDocuments,
  rememberedPricesView,
} from "../../src/modules/catalog/remembered-prices.ts";
import { shopCountries } from "../../src/modules/catalog/shop.ts";
import { deliveryGrid } from "../../src/modules/geo/delivery/calendar.ts";
import type { HolidayProvider } from "../../src/modules/geo/delivery/holidays.ts";
import { nextDeliverySlots } from "../../src/modules/geo/delivery/slots.ts";
import type { PickerState } from "../../src/modules/geo/delivery/types.ts";
import { DeliverySlotsViewSchema } from "../../src/modules/ui/shop/viewModel.ts";
import { REFERENCE_INSTANT, WARSAW_OPERATIONS } from "../fixtures/delivery.ts";

const NO_HOLIDAYS: HolidayProvider = { holidays: () => [] };

/** Warsaw's fortnight at `at` (a fixture block, so no registry state opens it). */
function warsaw(
  at: string,
  state: Exclude<PickerState, "unavailable"> = "live",
  holidayProvider: HolidayProvider = NO_HOLIDAYS,
) {
  return deliveryGrid({
    countryIso: "PL" as CountryIso2,
    operations: WARSAW_OPERATIONS,
    state,
    at: new Date(at),
    holidayProvider,
  });
}

describe("nextDeliverySlots (AC-109's facts)", () => {
  it("is the next two open dates and their cutoffs, on the autumn DST Sunday", () => {
    // 02:30 CEST on Sunday 25 October 2026: Sunday is closed, so Monday and Tuesday, each closing
    // at 14:00 CET (13:00Z), not at 14:00 CEST.
    expect(nextDeliverySlots(warsaw(REFERENCE_INSTANT))).toEqual({
      timeZone: "Europe/Warsaw",
      slots: [
        { date: "2026-10-26", cutoff: "2026-10-26T13:00:00.000Z" },
        { date: "2026-10-27", cutoff: "2026-10-27T13:00:00.000Z" },
      ],
    });
  });

  it("starts with today before the cutoff, and with tomorrow at the cutoff minute", () => {
    // Thursday 26 November 2026, 13:59 and 14:00 in Warsaw (CET, +01:00).
    expect(
      nextDeliverySlots(warsaw("2026-11-26T12:59:00Z"))?.slots.map(
        (s) => s.date,
      ),
    ).toEqual(["2026-11-26", "2026-11-27"]);
    expect(
      nextDeliverySlots(warsaw("2026-11-26T13:00:00Z"))?.slots.map(
        (s) => s.date,
      ),
    ).toEqual(["2026-11-27", "2026-11-28"]);
  });

  it("closes the spring DST Monday at the authored 14:00 CEST", () => {
    // Saturday 28 March 2026 after the cutoff: Sunday closed, Monday 30 March is after the change.
    expect(nextDeliverySlots(warsaw("2026-03-28T15:00:00Z"))?.slots[0]).toEqual(
      { date: "2026-03-30", cutoff: "2026-03-30T12:00:00.000Z" },
    );
  });

  it("skips a public holiday", () => {
    const monday: HolidayProvider = {
      holidays: () => [
        {
          iso2: "PL",
          date: "2026-10-26",
          nameKey: "delivery.holiday.pl.fixture",
          closed: true,
        },
      ],
    };
    expect(
      nextDeliverySlots(warsaw(REFERENCE_INSTANT, "live", monday))?.slots.map(
        (s) => s.date,
      ),
    ).toEqual(["2026-10-27", "2026-10-28"]);
  });

  it("is null in preview: no slot while the country takes no orders", () => {
    expect(nextDeliverySlots(warsaw(REFERENCE_INSTANT, "preview"))).toBeNull();
  });

  it("is what the view model accepts", () => {
    expect(() =>
      DeliverySlotsViewSchema.parse(
        nextDeliverySlots(warsaw(REFERENCE_INSTANT)),
      ),
    ).not.toThrow();
  });
});

describe("today's data (AC-34 re-run)", () => {
  it("gives no country card a slot", async () => {
    const products = await listProducts();
    const countries = await shopCountries("en");
    expect(countries.length).toBeGreaterThan(0);
    const now = new Date("2026-11-28T09:00:00Z");
    for (const iso2 of countries) {
      for (const product of products.slice(0, 3)) {
        const card = await productCardView(product, "en", iso2 as CountryIso2, {
          now,
        });
        expect(card.slots, `${iso2} ${product.sku}`).toBeNull();
      }
    }
  });

  it("gives no card of any prices document a slot", async () => {
    const now = new Date("2026-11-28T09:00:00Z");
    const documents = await pricesDocuments();
    expect(documents.length).toBeGreaterThan(0);
    for (const { locale, iso2 } of documents) {
      const view = await rememberedPricesView(locale, iso2.toLowerCase(), now);
      for (const card of view?.cards ?? []) {
        expect(card.slots, `${locale} ${iso2} ${card.productId}`).toBeNull();
      }
    }
  });
});
