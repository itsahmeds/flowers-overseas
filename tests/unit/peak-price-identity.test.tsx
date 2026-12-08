/**
 * Spec 024 TASK-497 carry-forwards, unit layer: the country shop card's "from" figure with a
 * peak-only window (T-10 second half, AC-10) and `verifyQuote` against a superseded peak row
 * (T-09 quote half, AC-9). Both run on the committed catalogue with the calendar swapped for a
 * fixture through `withCalendarDayProvider` and Poland made `live` through
 * `withActivePartnersProvider`; each assertion names the one value it expects.
 */
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { productCardView } from "../../src/modules/catalog/listing.ts";
import { fromPriceProjection } from "../../src/modules/catalog/pricing/project.ts";
import { priceProjection } from "../../src/modules/catalog/pricing/project.ts";
import { quote, verifyQuote } from "../../src/modules/catalog/pricing/quote.ts";
import { listProducts, listTiers } from "../../src/modules/catalog/read.ts";
import type { CountryCalendarDay } from "../../src/modules/geo/index.ts";
import { withCalendarDayProvider } from "../../src/modules/geo/calendar-days/provider.ts";
import { addDays } from "../../src/modules/geo/delivery/zone.ts";
import { withActivePartnersProvider } from "../../src/modules/geo/partners.ts";
import { formatMoney, loadMessages } from "../../src/modules/i18n";
import { ProductCard } from "../../src/modules/ui/shop/ProductCard.tsx";

import { mediaFixture } from "./support/media-fixture.ts";

const [PRODUCT] = await listProducts({ countryIso: "PL" });
if (PRODUCT === undefined)
  throw new Error("the dataset prices a product for PL");
const [TIER] = await listTiers(PRODUCT.sku);
if (TIER === undefined) throw new Error("the product needs a tier");

const LIVE_PL = { hasActivePartners: (iso2: string) => iso2 === "PL" };

function day(
  date: string,
  kind: "peak" | "closed",
  surchargeMinor: number | null = null,
): CountryCalendarDay {
  return {
    id: `fixture:${date}`,
    countryIso2: "PL",
    date,
    kind,
    occasionKey: null,
    surchargeMinor,
    currency: surchargeMinor === null ? null : "PLN",
    orderBy: null,
    orderCap: null,
  };
}

/** Every date of the window `from` .. `from + days` closed, except the peak days given. */
function peakOnlyWindow(
  from: string,
  days: number,
  peaks: Readonly<Record<string, number>>,
): CountryCalendarDay[] {
  return Array.from({ length: days }, (_unused, offset) => {
    const date = addDays(from, offset);
    const fee = peaks[date];
    return fee === undefined ? day(date, "closed") : day(date, "peak", fee);
  });
}

function rendered(card: Awaited<ReturnType<typeof productCardView>>): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale="pl"
      messages={loadMessages("pl", ["shop", "catalog", "media", "a11y"])}
      timeZone="UTC"
    >
      <ProductCard card={card} locale="pl" manifest={mediaFixture()} />
    </NextIntlClientProvider>,
  );
}

/** The base "from" figure: the cheapest tier with no surcharge, in PLN. */
async function baseFrom(now: Date): Promise<number> {
  const projection = await fromPriceProjection("pl", {
    productId: PRODUCT?.sku ?? "",
    countryIso: "PL",
    now,
    unavoidableSurcharge: null,
  });
  return projection.displayPrice.amountMinor;
}

describe("T-10: the shop card's from figure never understates (AC-10)", () => {
  it("a window whose only selectable dates are peaks prints base plus the smallest fee", async () => {
    // Monday 1 March 2027, 08:00 Warsaw: the 14-day window is 1 to 14 March.
    const now = new Date("2027-03-01T07:00:00Z");
    const window = peakOnlyWindow("2027-03-01", 21, {
      "2027-03-08": 2500,
      "2027-03-09": 1800,
    });
    const card = await withActivePartnersProvider(LIVE_PL, () =>
      withCalendarDayProvider(
        { activeDays: () => Promise.resolve(window) },
        () => productCardView(PRODUCT, "pl", "PL", { now }),
      ),
    );
    const base = await baseFrom(now);
    expect(card.price).toStrictEqual({
      amountMinor: base + 1800,
      currency: "PLN",
    });
    const html = rendered(card);
    expect(html).toContain(
      formatMoney({ amountMinor: base + 1800, currency: "PLN" }, "pl"),
    );
    expect(html).not.toContain(
      formatMoney({ amountMinor: base, currency: "PLN" }, "pl"),
    );
  });

  it("one plain selectable date keeps the base figure", async () => {
    // A different instant: `unavoidableSurchargeAt` keeps one answer per destination and instant.
    const now = new Date("2027-03-01T07:01:00Z");
    const window = peakOnlyWindow("2027-03-01", 21, {
      "2027-03-08": 2500,
      "2027-03-09": 1800,
    }).filter((row) => row.date !== "2027-03-10");
    const card = await withActivePartnersProvider(LIVE_PL, () =>
      withCalendarDayProvider(
        { activeDays: () => Promise.resolve(window) },
        () => productCardView(PRODUCT, "pl", "PL", { now }),
      ),
    );
    expect(card.price).toStrictEqual({
      amountMinor: await baseFrom(now),
      currency: "PLN",
    });
  });

  it("a zero peak fee is no fee: the figure is the base", async () => {
    const now = new Date("2027-03-01T07:02:00Z");
    const window = peakOnlyWindow("2027-03-01", 21, {
      "2027-03-08": 2500,
      "2027-03-09": 0,
    });
    const card = await withActivePartnersProvider(LIVE_PL, () =>
      withCalendarDayProvider(
        { activeDays: () => Promise.resolve(window) },
        () => productCardView(PRODUCT, "pl", "PL", { now }),
      ),
    );
    expect(card.price.amountMinor).toBe(await baseFrom(now));
  });
});

describe("T-09: a superseded peak row fails verifyQuote (AC-9)", () => {
  const PEAK = "2027-03-08";
  const ISSUED = new Date("2027-03-01T07:00:00Z");
  const INSIDE = new Date("2027-03-01T07:05:00Z");

  async function peakQuote(fee: number) {
    return withCalendarDayProvider(
      { activeDays: () => Promise.resolve([day(PEAK, "peak", fee)]) },
      async () => {
        const projection = await priceProjection("pl", {
          productId: PRODUCT?.sku ?? "",
          tierKey: TIER?.tierKey ?? "",
          countryIso: "PL",
          deliveryDate: PEAK,
          now: ISSUED,
        });
        return quote(
          [
            {
              productId: PRODUCT?.sku ?? "",
              tierKey: TIER?.tierKey ?? "",
              projection,
            },
          ],
          ISSUED,
        );
      },
    );
  }

  const verifyWith = (fee: number, candidate: unknown) =>
    withCalendarDayProvider(
      { activeDays: () => Promise.resolve([day(PEAK, "peak", fee)]) },
      () => verifyQuote(candidate, INSIDE),
    );

  it("the same peak row: the quote is still the price", async () => {
    await expect(verifyWith(2500, await peakQuote(2500))).resolves.toBe("ok");
  });

  it("the row superseded at a new amount: expired", async () => {
    await expect(verifyWith(3000, await peakQuote(2500))).resolves.toBe(
      "expired",
    );
  });

  it("the row retired with no successor: expired", async () => {
    const signed = await peakQuote(2500);
    await expect(
      withCalendarDayProvider({ activeDays: () => Promise.resolve([]) }, () =>
        verifyQuote(signed, INSIDE),
      ),
    ).resolves.toBe("expired");
  });
});
