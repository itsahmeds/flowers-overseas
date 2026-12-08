/**
 * TASK-540, unit layer: the date's fee as its own line (spec 024 AC-8, spec 010 AC-16).
 *
 *  - `splitDateSurcharge` cuts the signed bouquet amount into the bouquet and its fee, and the
 *    line's reduction share over the two: a zero fee, a one-minor-unit fee, a share that splits
 *    unevenly, a tie, and a fee that would leave the bouquet without a price.
 *  - `lineTotals` carries the fee as the chip's delta in the basket's currency: converted (GBP),
 *    native (PLN, one grosz), and a peak row with no fee.
 *  - The checkout summary and the confirmation recap draw the fee as its own row, named by the
 *    calendar's key, the two rows summing to the signed amount.
 */
import { createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  IntegerMoneySchema,
  dateSurchargeLabelKey,
} from "../../src/modules/catalog";
import { pressureMatches, relayMatches } from "../../src/config/honesty.ts";
import { FX_SNAPSHOT_AS_OF } from "../../src/config/catalogue/fx.data.ts";
import { priceProjection } from "../../src/modules/catalog/pricing/project.ts";
import { listProducts, listTiers } from "../../src/modules/catalog/read.ts";
import {
  type BasketLine,
  bouquetRows,
  deriveLineQuote,
  lineTotals,
  splitDateSurcharge,
} from "../../src/modules/checkout";
import type { CountryCalendarDay } from "../../src/modules/geo/index.ts";
import { withCalendarDayProvider } from "../../src/modules/geo/calendar-days/provider.ts";
import { loadMessages } from "../../src/modules/i18n";
import {
  type BuyerOrderFacts,
  type PurchaseFacts,
  renderOrderReceived,
} from "../../src/modules/notifications/emails";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import { ConfirmationRecap } from "../../src/modules/ui/checkout/ConfirmationRecap.tsx";

const [PRODUCT] = await listProducts({ countryIso: "PL" });
if (PRODUCT === undefined)
  throw new Error("the dataset prices a product for PL");
const [TIER] = await listTiers(PRODUCT.sku);
if (TIER === undefined) throw new Error("the product needs a tier");

/** The FX snapshot's day, so GBP converts (not the stale fallback). */
const NOW = new Date(`${FX_SNAPSHOT_AS_OF}T09:00:00.000Z`);
const PEAK = "2026-09-10";

const all = (locale: string) =>
  createTranslator({
    locale,
    messages: loadMessages(locale, MESSAGE_NAMESPACES),
  } as Parameters<typeof createTranslator>[0]) as unknown as (
    key: string,
  ) => string;

function peakDay(surchargeMinor: number | null): CountryCalendarDay {
  return {
    id: `fixture:${PEAK}`,
    countryIso2: "PL",
    date: PEAK,
    kind: "peak",
    occasionKey: null,
    surchargeMinor,
    currency: surchargeMinor === null ? null : "PLN",
    orderBy: null,
    orderCap: null,
  };
}

const withPeak = <T,>(fee: number | null, body: () => Promise<T>) =>
  withCalendarDayProvider(
    { activeDays: () => Promise.resolve([peakDay(fee)]) },
    body,
  );

/** The bouquet's projected total through `locale`, with and without the peak date. */
async function projected(locale: "pl" | "en-gb", date?: string) {
  const projection = await priceProjection(locale, {
    productId: PRODUCT?.sku ?? "",
    tierKey: TIER?.tierKey ?? "",
    countryIso: "PL",
    ...(date === undefined ? {} : { deliveryDate: date }),
    now: NOW,
  });
  return projection.displayPrice;
}

/** A basket line on the peak date, signed in `currency` through `locale`, and its totals. */
async function totalsOn(locale: "pl" | "en-gb", currency: "PLN" | "GBP") {
  const selection = {
    countryIso: "PL" as const,
    sku: PRODUCT?.sku ?? "",
    tierKey: TIER?.tierKey ?? "",
    deliveryDate: PEAK,
    addonKeys: [],
  };
  const signed = await deriveLineQuote(selection, currency, locale, NOW);
  const line = { ...selection, quote: signed } as unknown as BasketLine;
  const totals = await lineTotals(line, locale, NOW);
  const product = totals?.lines[0];
  if (product?.kind !== "product") throw new Error("no bouquet line");
  return { product, total: totals?.total };
}

describe("splitDateSurcharge: two order lines from one signed amount", () => {
  it("a zero fee: the bouquet line keeps the whole amount and its share; no surcharge line", () => {
    expect(
      splitDateSurcharge({
        grossMinor: 4590,
        surchargeMinor: 0,
        shareMinor: 459,
        currency: "GBP",
      }),
    ).toStrictEqual({
      product: { retailMinor: 4590, shareMinor: 459 },
      surcharge: null,
    });
  });

  it("a one-minor-unit fee is its own line of 1", () => {
    expect(
      splitDateSurcharge({
        grossMinor: 4591,
        surchargeMinor: 1,
        shareMinor: 0,
        currency: "PLN",
      }),
    ).toStrictEqual({
      product: { retailMinor: 4590, shareMinor: 0 },
      surcharge: { retailMinor: 1, shareMinor: 0 },
    });
  });

  it("a share that splits unevenly: largest remainder, the two shares sum to it", () => {
    // 333 over 750 + 250: 249.75 and 83.25, the leftover unit to the larger remainder.
    expect(
      splitDateSurcharge({
        grossMinor: 1000,
        surchargeMinor: 250,
        shareMinor: 333,
        currency: "EUR",
      }),
    ).toStrictEqual({
      product: { retailMinor: 750, shareMinor: 250 },
      surcharge: { retailMinor: 250, shareMinor: 83 },
    });
  });

  it("a tie goes to the bouquet", () => {
    expect(
      splitDateSurcharge({
        grossMinor: 2,
        surchargeMinor: 1,
        shareMinor: 1,
        currency: "EUR",
      }),
    ).toStrictEqual({
      product: { retailMinor: 1, shareMinor: 1 },
      surcharge: { retailMinor: 1, shareMinor: 0 },
    });
  });

  it("a fee that leaves the bouquet no price is refused", () => {
    expect(() =>
      splitDateSurcharge({
        grossMinor: 500,
        surchargeMinor: 500,
        shareMinor: 0,
        currency: "EUR",
      }),
    ).toThrow(RangeError);
  });
});

describe("lineTotals: the fee is the chip's delta in the basket's currency", () => {
  it("converted (en-gb, GBP): the delta of the two GBP projections, inside the signed amount", async () => {
    await withPeak(2500, async () => {
      const dated = await projected("en-gb", PEAK);
      const undated = await projected("en-gb");
      expect(dated.currency).toBe("GBP");
      const { product, total } = await totalsOn("en-gb", "GBP");
      expect(product.amount).toStrictEqual(dated);
      expect(total).toStrictEqual(dated);
      expect(product.dateSurcharge).toStrictEqual({
        amount: {
          amountMinor: dated.amountMinor - undated.amountMinor,
          currency: "GBP",
        },
        labelKey: "catalog.surcharge.peakDay",
      });
    });
  });

  it("native (pl, PLN) with a one-grosz fee: a line of 1", async () => {
    await withPeak(1, async () => {
      const { product } = await totalsOn("pl", "PLN");
      expect(product.dateSurcharge?.amount).toStrictEqual({
        amountMinor: 1,
        currency: "PLN",
      });
    });
  });

  it("a peak row with no fee: no fee line", async () => {
    await withPeak(null, async () => {
      const { product } = await totalsOn("pl", "PLN");
      expect(product.dateSurcharge).toBeNull();
    });
  });
});

const gbp = (amountMinor: number) =>
  IntegerMoneySchema.parse({ amountMinor, currency: "GBP" });

describe("dateSurchargeLabelKey: the key the date chip showed", () => {
  it("a peak row: Peak day delivery", async () => {
    await expect(
      withPeak(2500, () => dateSurchargeLabelKey("PL", PEAK)),
    ).resolves.toBe("catalog.surcharge.peakDay");
  });

  it("the row retired since: a weekday's fee was a peak day's, a Sunday's a Sunday's", async () => {
    const none = { activeDays: () => Promise.resolve([]) };
    await expect(
      withCalendarDayProvider(none, () => dateSurchargeLabelKey("PL", PEAK)),
    ).resolves.toBe("catalog.surcharge.peakDay");
    await expect(
      withCalendarDayProvider(none, () =>
        dateSurchargeLabelKey("PL", "2026-09-13"),
      ),
    ).resolves.toBe("catalog.surcharge.sunday");
  });
});

describe("the fee drawn as its own row", () => {
  it("the checkout summary: the bouquet at its undated price, then the fee, named", () => {
    const rows = bouquetRows({
      kind: "product",
      sku: "amber-hour",
      tierKey: "classic",
      amount: gbp(5090),
      vatRateBp: 800,
      dateSurcharge: {
        amount: gbp(500),
        labelKey: "catalog.surcharge.peakDay",
      },
    });
    expect(rows.bouquet).toStrictEqual({ amountMinor: 4590, currency: "GBP" });
    expect(rows.fee?.amount).toStrictEqual({
      amountMinor: 500,
      currency: "GBP",
    });
    expect(all("en-gb")(rows.fee?.labelKey ?? "")).toBe("Peak day delivery");
  });

  it("no fee: one row at the signed amount", () => {
    const amount = gbp(4590);
    expect(
      bouquetRows({
        kind: "product",
        sku: "amber-hour",
        tierKey: "classic",
        amount,
        vatRateBp: 800,
        dateSurcharge: null,
      }),
    ).toStrictEqual({ bouquet: amount, fee: null });
  });

  it("the confirmation recap prints the fee line by the calendar's key", () => {
    const delivery = {
      amount: { amountMinor: 500, currency: "GBP" as const },
      labelKey: "catalog.surcharge.peakDay",
    } as const;
    const html = renderToStaticMarkup(
      <ConfirmationRecap
        date="Thursday 10 September"
        item={{ name: "Amber Hour", details: [] }}
        labels={{ recipient: "To", date: "Date", card: "Card" }}
        locale="en-gb"
        recipient={{ name: "Anna", address: "Warszawa" }}
        title="Your order"
        total={{ amountMinor: 5090, currency: "GBP" }}
        totalLabel="You pay"
        surchargeLine={{
          label: all("en-gb")(delivery.labelKey),
          amount: delivery.amount,
        }}
      />,
    );
    expect(html).toContain(
      '<p class="text-ui mt-[12px] mb-0 flex justify-between gap-[16px]" data-fo-surcharge-line=""><span class="text-ink-2">Peak day delivery</span><span class="font-bold [font-variant-numeric:tabular-nums]"><bdi>£5.00</bdi></span></p>',
    );
  });
});

describe("B1, the order email: the fee as its own fact row", () => {
  const order: BuyerOrderFacts = {
    orderId: "0b9d6c3e-1f2a-4b5c-8d7e-9f0a1b2c3d4e",
    reference: "FO-7K2M-9QXA",
    deliveryDate: "2026-09-10",
    timeZone: "Europe/Warsaw",
    city: "Kraków",
    recipientName: "Anna Kowalska",
    products: [
      { name: "Amber Hour", tierLabelKey: "catalog.tier.stems", tierStems: 18 },
    ],
    amount: { amountMinor: 5090, currency: "GBP" },
    trackingUrl:
      "https://flowersoverseas.com/en-gb/track/Tok3nOne_aaaaaaaaaaaaaa",
  };
  const purchase = (facts: BuyerOrderFacts): PurchaseFacts => ({
    buyerName: "Sam Taylor",
    total: facts.amount,
    orders: [facts],
    accountUrl: "https://flowersoverseas.com/en-gb/account",
    terms: [
      {
        filename: "flowers-overseas-terms-2026-10.pdf",
        path: "https://media.flowersoverseas.com/legal/terms-2026-10.pdf",
        contentType: "application/pdf",
      },
    ],
    invoices: [],
    complaintKey: null,
  });
  const fee = (labelKey: string) => ({
    amount: { amountMinor: 500, currency: "GBP" as const },
    labelKey,
  });

  it("prints the row under 'Your order', by the calendar's key, in the text part", () => {
    const b1 = renderOrderReceived(
      purchase({ ...order, dateSurcharge: fee("catalog.surcharge.peakDay") }),
      "en-gb",
    );
    expect(b1.text).toContain(
      "Your order: Amber Hour · 18 stems\nPeak day delivery: £5.00\n",
    );
    expect(b1.html).toContain("Peak day delivery");
    // AC-27: a peak order's email says no count and no pressure word.
    expect(pressureMatches(b1.text, "en-gb")).toStrictEqual([]);
    expect(relayMatches(b1.text, "en-gb")).toStrictEqual([]);
  });

  it("en (TASK-542): the fee row and the total print the sign first, to the minor unit", () => {
    const b1 = renderOrderReceived(
      purchase({ ...order, dateSurcharge: fee("catalog.surcharge.peakDay") }),
      "en",
    );
    expect(b1.text).toContain("Peak day delivery: £5.00\n");
    expect(b1.text).toContain("£50.90");
    expect(b1.text).not.toMatch(/5\.00 £|50\.90 £/u);
  });

  it("a one-penny fee prints £0.01 in en", () => {
    const b1 = renderOrderReceived(
      purchase({
        ...order,
        dateSurcharge: {
          amount: { amountMinor: 1, currency: "GBP" },
          labelKey: "catalog.surcharge.peakDay",
        },
      }),
      "en",
    );
    expect(b1.text).toContain("Peak day delivery: £0.01\n");
  });

  it("no fee: no row", () => {
    const b1 = renderOrderReceived(purchase(order), "en-gb");
    expect(b1.text).not.toMatch(/delivery: £|surcharge/u);
  });
});
