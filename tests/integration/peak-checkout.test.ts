/**
 * Spec 024 TASK-497 carry-forwards, integration layer: a peak date from the product page to the
 * placed order through the real checkout (`startCheckout`, the step runners, `placeBasket`).
 *
 *  - T-08 (AC-8): the chip's fee is the delta of two projections before selection; after
 *    selection the summary total, the selected tier option, `Offer.price`, the signed quote and the
 *    placed order's total are one integer.
 *  - T-09 (AC-9, placement half): a peak row superseded at a new amount after the quote stops the
 *    placement at either amount until the buyer confirms the new total.
 *  - T-15 (AC-15): a clock crossing the peak order-by between step 1 and placement refuses it at
 *    the order-by minute exactly, step 1 names the reason and the next date (the same day: Warsaw
 *    is still before its 14:00 same-day cutoff), and nothing is written.
 *  - T-24 (AC-24, placement half): a placement that fills the date purges `delivery:{iso2}` once
 *    after commit; one that leaves a slot purges nothing.
 *
 * The basket is a `test` basket (a registered test payment step that records nothing, the Stripe
 * flag on through `OPEN`, a test key), so capacity is counted at placement. The calendar is the
 * fixture `rows` behind `withCalendarDayProvider`; every case runs in a rolled-back transaction on
 * a scratch database of a disposable local Postgres 16.
 */
import { createTranslator } from "next-intl";
import { prerender } from "react-dom/static";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { FX_SNAPSHOT_AS_OF } from "../../src/config/catalogue/fx.data.ts";
import { pressureMatches, relayMatches } from "../../src/config/honesty.ts";
import { CHECKOUT_SAMPLES } from "../../src/config/checkout-samples.ts";
import { withCalendarDayProvider } from "../../src/modules/geo/calendar-days/provider.ts";
import { withActivePartnersProvider } from "../../src/modules/geo/partners.ts";
import {
  listProducts,
  listTiers,
  offerProjection,
  priceProjection,
  productView,
  verifyQuote,
} from "@/modules/catalog";
import {
  type CheckoutFlagReader,
  type DraftConnection,
  type StepOutcome,
  assessBasket,
  checkoutScreen,
  confirmationFor,
  draftTokenFromCookieHeader,
  loadDraft,
  placeBasket,
  registerPaymentStep,
  runBuyerStep,
  runCardStep,
  runRecipientStep,
  runUpdateSelection,
  startCheckout,
} from "@/modules/checkout";
import type { CountryCalendarDay } from "@/modules/geo";
import { MoneySchema, formatMoney, loadMessages } from "@/modules/i18n";
import { MESSAGE_NAMESPACES } from "@/modules/i18n/messages";

import { country, partner } from "./support/rows.ts";
import {
  asApp,
  probeLocalServer,
  rolledBack,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
  type Tx,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

// Step 1's refusal is rendered through the page's own view (AC-20): its translator, read from
// the message files, and its server-only imports, inert here.
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock("next-intl/server", () => ({
  getTranslations: ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace?: string;
  }) =>
    Promise.resolve(
      createTranslator({
        locale,
        messages: loadMessages(locale, MESSAGE_NAMESPACES),
        ...(namespace === undefined ? {} : { namespace }),
      } as Parameters<typeof createTranslator>[0]),
    ),
}));
vi.mock("../../src/app/[locale]/(account)/account/provider-actions", () => ({
  startProviderSignIn: vi.fn(),
}));
// Step 1's capacity read goes through the app's own pool, which cannot see a rolled-back
// transaction: the AC-20 case serves it the state its placement produced; every other case
// reads none, as before.
const capacityRead = vi.hoisted(() => ({
  days: null as readonly { date: string; state: "open" | "full" }[] | null,
}));
vi.mock("../../src/modules/geo/db/delivery-facts.ts", () => ({
  runningCapacity: () => Promise.resolve(capacityRead.days),
}));

// The view's import chain reads the public env at load (as the plan checkout suite sets it).
process.env["NEXT_PUBLIC_SITE_URL"] ??= "https://flowersoverseas.test";
process.env["NEXT_PUBLIC_APP_ENV"] ??= "development";

const server = await probeLocalServer();

/** Tuesday 8 September 2026, 11:00 in Warsaw: the FX snapshot's day, so GBP is fresh. */
const T0 = new Date(`${FX_SNAPSHOT_AS_OF}T09:00:00.000Z`);
const at = (minutes: number): Date => new Date(T0.getTime() + minutes * 60_000);
/** Thursday: a regular delivery weekday two days out. */
const PEAK = "2026-09-10";
/** Its order-by, one day before at 12:00 Warsaw (CEST): 2026-09-09T10:00:00Z. */
const ORDER_BY = new Date("2026-09-09T10:00:00.000Z");
const FEE = 2500;

const [PRODUCT] = await listProducts({ countryIso: "PL" });
if (PRODUCT === undefined)
  throw new Error("the dataset prices a product for PL");
const [TIER] = await listTiers(PRODUCT.sku);
if (TIER === undefined) throw new Error("the product needs a tier");
const SKU = PRODUCT.sku;
const TIER_KEY = TIER.tierKey;

const OPEN: CheckoutFlagReader = () => Promise.resolve(true);
const ON = (): Promise<boolean> => Promise.resolve(true);
const SAMPLE = CHECKOUT_SAMPLES.PL;
const LIVE_PL = { hasActivePartners: (iso2: string) => iso2 === "PL" };

// The checkout's `test` mode (as `checkout-referrals.test.ts`): the step records nothing, so no
// provider is called and the orders stay `placed`.
registerPaymentStep({ mode: "test", authorise: async () => undefined });
process.env["STRIPE_SECRET_KEY"] = "sk_test_peak_checkout_fixture";

/** The country calendar the fixture serves; each case sets it. */
let calendar: CountryCalendarDay[] = [];

function peakRow(
  fee: number,
  orderBy: CountryCalendarDay["orderBy"] = null,
): CountryCalendarDay {
  return {
    id: `fixture:${PEAK}:${String(fee)}`,
    countryIso2: "PL",
    date: PEAK,
    kind: "peak",
    occasionKey: null,
    surchargeMinor: fee,
    currency: "PLN",
    orderBy,
    orderCap: null,
  };
}

const withCalendar = <T>(body: () => Promise<T>): Promise<T> =>
  withCalendarDayProvider(
    { activeDays: () => Promise.resolve(calendar) },
    body,
  );

let db: ScratchDatabase | undefined;

beforeAll(async () => {
  if (server.url !== undefined) {
    db = await scratchDatabase(server.url, "peak_checkout");
  }
}, 180_000);

afterAll(async () => {
  await db?.drop();
});

/** PL with one demo florist (the `test` mode's) making `capacity` a day, then the system role. */
async function seeded(tx: Tx, capacity = 15): Promise<DraftConnection> {
  const plId = await country(tx, "PL");
  await tx`UPDATE country SET delivery_days = '{1,2,3,4,5,6}' WHERE id = ${plId}`;
  await tx`INSERT INTO locale (code, bcp47, name) VALUES ('en-gb', 'en-GB', 'English (UK)')
           ON CONFLICT DO NOTHING`;
  await tx`
    INSERT INTO product (sku, product_type, primary_flower, colour_primary, style, price_tier,
                         substitution_class, freshness_days)
    VALUES (${SKU}, 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 5)
    ON CONFLICT DO NOTHING`;
  const [city] = await tx<{ id: string }[]>`
    INSERT INTO city (country_id) VALUES (${plId}) RETURNING id`;
  const florist = await partner(tx, plId, "demo");
  await tx`UPDATE fulfillment_partner SET capacity_per_day = ${capacity} WHERE id = ${florist}`;
  await tx`INSERT INTO partner_coverage (partner_id, city_id) VALUES (${florist}, ${city?.id ?? ""})`;
  await asApp(tx, { role: "system" });
  return { executor: runnerOf(tx) };
}

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.append(key, value);
  return data;
}

function location(outcome: StepOutcome): string {
  if (outcome.kind !== "redirect") {
    throw new Error(`expected a redirect, got ${JSON.stringify(outcome)}`);
  }
  return outcome.location;
}

const projected = async (
  locale: "pl" | "en-gb",
  deliveryDate?: string,
): Promise<{ amountMinor: number; currency: string }> =>
  (
    await priceProjection(locale, {
      productId: SKU,
      tierKey: TIER_KEY,
      countryIso: "PL",
      ...(deliveryDate === undefined ? {} : { deliveryDate }),
      now: T0,
    })
  ).displayPrice;

const ctx = (
  connection: DraftConnection,
  token: string,
  locale: string,
  now: Date,
) => ({ locale, token, connection, flags: OPEN, now: () => now });

/** "Add to basket" with no date, at T0; returns the token. */
async function started(
  connection: DraftConnection,
  locale: "pl" | "en-gb",
): Promise<string> {
  const shown = await projected(locale);
  const response = await startCheckout(
    new Request("http://flowersoverseas.test/api/checkout/start", {
      method: "POST",
      headers: {
        host: "flowersoverseas.test",
        origin: "http://flowersoverseas.test",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        locale,
        countryIso: "PL",
        sku: SKU,
        tierKey: TIER_KEY,
        expectedTotalMinor: String(shown.amountMinor),
        expectedCurrency: shown.currency,
        then: "checkout",
      }).toString(),
    }),
    { now: () => T0, connection, flags: OPEN },
  );
  const token = draftTokenFromCookieHeader(
    response.headers.getSetCookie().find((c) => c.startsWith("fo_checkout=")),
  );
  if (token === null) throw new Error(`no basket: ${String(response.status)}`);
  return token;
}

/** Step 1 saved with `deliveryDate` at `now`. */
async function savedStepOne(
  connection: DraftConnection,
  token: string,
  locale: "pl" | "en-gb",
  deliveryDate: string,
  now: Date = T0,
): Promise<void> {
  location(
    await runRecipientStep(
      ctx(connection, token, locale, now),
      form({
        line: "1",
        ...SAMPLE.recipient.fields,
        fullName: "Anna Przykładowa",
        placeKind: SAMPLE.recipient.placeKind,
        deliveryNote: "",
        deliveryDate,
      }),
    ),
  );
}

/** "Add to basket", then steps 1 to 3 with the peak date, all at T0; returns the token. */
async function basketOnPeak(
  connection: DraftConnection,
  locale: "pl" | "en-gb",
): Promise<string> {
  const token = await started(connection, locale);
  const step = ctx(connection, token, locale, T0);
  await savedStepOne(connection, token, locale, PEAK);
  location(
    await runCardStep(
      step,
      form({ line: "1", cardMessage: "Sto lat", signAs: "Sam" }),
    ),
  );
  location(
    await runBuyerStep(
      step,
      form({
        email: SAMPLE.buyer.email,
        buyerName: SAMPLE.buyer.buyerName,
        buyerPhone: "",
        residenceCountry: SAMPLE.buyer.residenceCountry,
      }),
    ),
  );
  return token;
}

/** The total step 4 displays at `now`. */
async function reviewTotal(
  connection: DraftConnection,
  token: string,
  locale: "pl" | "en-gb",
  now: Date,
): Promise<{ amountMinor: number; currency: string }> {
  const lookup = await loadDraft(token, now, connection);
  if (lookup.status !== "active") throw new Error(`draft ${lookup.status}`);
  const assessed = await assessBasket(lookup.draft, {
    locale,
    now,
    flags: OPEN,
  });
  if (assessed.total === null) throw new Error("no total");
  return assessed.total;
}

/** Rows placement writes, as the superuser sees them. */
async function written(tx: Tx): Promise<Record<string, number>> {
  await tx.unsafe("RESET ROLE");
  const [row] = await tx<Record<string, number>[]>`
    SELECT (SELECT count(*)::int FROM purchase) AS purchase,
           (SELECT count(*)::int FROM "order") AS orders,
           (SELECT count(*)::int FROM order_line) AS order_lines,
           (SELECT count(*)::int FROM order_event) AS events,
           (SELECT count(*)::int FROM outbox) AS outbox,
           (SELECT count(*)::int FROM payment) AS payments`;
  await asApp(tx, { role: "system" });
  return row ?? {};
}

const NOTHING = {
  purchase: 0,
  orders: 0,
  order_lines: 0,
  events: 0,
  outbox: 0,
  payments: 0,
};

/** Step `step` of the basket `token`, rendered through the page's own view. */
async function renderedStep(
  connection: DraftConnection,
  token: string,
  step: "recipient" | "review",
  now: Date,
): Promise<string> {
  const { CheckoutStepPage } =
    await import("../../src/app/[locale]/(checkout)/_views/CheckoutView.tsx");
  const screen = await checkoutScreen({
    locale: "en-gb",
    token,
    step,
    connection,
    flags: OPEN,
    now: () => now,
  });
  if (screen.kind !== "step") throw new Error(screen.kind);
  // Async children (step 3's express area, the account row) need Fizz's async render.
  const { prelude } = await prerender(
    await CheckoutStepPage({ screen, action: () => Promise.resolve() }),
  );
  return new Response(prelude).text();
}

/** Visible text of rendered HTML, for the honesty scans (AC-27). */
const visible = (html: string): string =>
  html
    .replace(/<(script|style|template)\b[\s\S]*?<\/\1>/gu, " ")
    .replace(/<[^>]+>/gu, " ")
    .replace(/&#x27;/gu, "'")
    .replace(/&amp;/gu, "&")
    .replace(/\s+/gu, " ");

/** The `Offer.price` text of an integer amount in a two-decimal currency. */
const decimal = (minor: number): string =>
  `${String(Math.trunc(minor / 100))}.${String(minor % 100).padStart(2, "0")}`;

const describeDb = server.url === undefined ? describe.skip : describe;

describeDb(`a peak date through checkout (${server.reason})`, () => {
  const sql = (): Sql => {
    if (db === undefined) throw new Error("no scratch database");
    return db.sql;
  };

  it("T-08: the chip's delta, then one integer through view, Offer, quote and order (en-gb)", async () => {
    calendar = [peakRow(FEE)];
    await withCalendar(async () => {
      const undated = await projected("en-gb");
      const dated = await projected("en-gb", PEAK);
      expect(dated.currency).toBe("GBP");

      const [before, after] = await withActivePartnersProvider(LIVE_PL, () =>
        Promise.all([
          productView(
            { locale: "en-gb", countryIso: "PL", sku: SKU },
            { parameterised: false, now: T0, selection: { tierKey: TIER_KEY } },
          ),
          productView(
            { locale: "en-gb", countryIso: "PL", sku: SKU },
            {
              parameterised: true,
              now: T0,
              selection: { tierKey: TIER_KEY, date: PEAK },
            },
          ),
        ]),
      );
      // Before selection: the chip prints the delta of the two projected totals.
      const chip = before?.delivery.dates.find((day) => day.date === PEAK);
      expect(chip?.surcharge).toStrictEqual({
        amountMinor: dated.amountMinor - undated.amountMinor,
        currency: "GBP",
      });
      // After selection: summary total, the selected tier option and the Offer.
      expect(after?.selectedDate).toBe(PEAK);
      expect(after?.price.displayPrice).toStrictEqual(dated);
      // The selected size's total on the date (its `total-<date>` carrier); the option's own
      // label stays the undated size price (spec 009 §2).
      expect(after?.totals[after.selectedTierKey]?.[PEAK]).toBe(
        dated.amountMinor,
      );
      expect(
        after === undefined
          ? undefined
          : offerProjection(after.price, { inStock: true })?.price,
      ).toBe(decimal(dated.amountMinor));

      await rolledBack(sql(), async (tx) => {
        const connection = await seeded(tx);
        const token = await basketOnPeak(connection, "en-gb");
        const seen = await reviewTotal(connection, token, "en-gb", at(2));
        expect(seen).toStrictEqual(dated);
        // TASK-540: the summary draws the bouquet at its undated price and the fee as its own
        // row, named by the calendar's key; AC-27: a peak date on the checkout page says no count
        // and no pressure word.
        const review = await renderedStep(connection, token, "review", at(2));
        const fee = dated.amountMinor - undated.amountMinor;
        expect(
          /data-fo-line="l0-surcharge"[^>]*>([\s\S]*?)<\/div>/u
            .exec(review)?.[1]
            ?.replace(/<[^>]+>/gu, " ")
            .replace(/\s+/gu, " ")
            .trim(),
        ).toBe(`Peak day delivery £${decimal(fee)}`);
        expect(pressureMatches(visible(review), "en-gb")).toStrictEqual([]);
        expect(relayMatches(visible(review), "en-gb")).toStrictEqual([]);
        const lookup = await loadDraft(token, at(2), connection);
        const signed =
          lookup.status === "active" ? lookup.draft.lines[0]?.quote : null;
        expect(signed?.totalMinor).toBe(dated.amountMinor);
        await expect(verifyQuote(signed, at(2))).resolves.toBe("ok");

        const outcome = await placeBasket(
          { ...ctx(connection, token, "en-gb", at(3)), capacityGate: ON },
          seen,
        );
        if (outcome.kind !== "placed") throw new Error(outcome.kind);
        await tx.unsafe("RESET ROLE");
        const [order] = await tx<
          { total: string; currency: string; lines: string }[]
        >`SELECT o.buyer_total_minor::text AS total, o.buyer_currency_code AS currency,
                 (SELECT sum(unit_retail_minor * qty) FROM order_line l
                   WHERE l.order_id = o.id)::text AS lines
            FROM "order" o WHERE o.id = ${outcome.orderIds[0] ?? ""}`;
        expect(order).toStrictEqual({
          total: String(dated.amountMinor),
          currency: "GBP",
          lines: String(dated.amountMinor),
        });
        // TASK-540: exactly one `surcharge` line, at the chip's delta, beside the bouquet at its
        // undated price, both at the bouquet's VAT rate.
        const lines = await tx<
          { kind: string; retail: string; vat: number; discount: string }[]
        >`SELECT kind, unit_retail_minor::text AS retail, vat_rate_bp AS vat,
                 discount_minor::text AS discount
            FROM order_line WHERE order_id = ${outcome.orderIds[0] ?? ""}
           ORDER BY kind`;
        const rate = lines[0]?.vat ?? -1;
        expect(lines.map((row) => ({ ...row }))).toStrictEqual([
          {
            kind: "product",
            retail: String(undated.amountMinor),
            vat: rate,
            discount: "0",
          },
          {
            kind: "surcharge",
            retail: String(dated.amountMinor - undated.amountMinor),
            vat: rate,
            discount: "0",
          },
        ]);
        // The confirmation recaps the same line, named by the calendar's key.
        const confirmed = await confirmationFor(token, at(3), connection);
        expect(
          confirmed.kind === "placed"
            ? confirmed.deliveries[0]?.dateSurcharge
            : confirmed.kind,
        ).toStrictEqual({
          amount: {
            amountMinor: dated.amountMinor - undated.amountMinor,
            currency: "GBP",
          },
          labelKey: "catalog.surcharge.peakDay",
        });
      });
    });
  });

  it("T-09: the peak row superseded after the quote: no order at either amount until confirmed", async () => {
    calendar = [peakRow(FEE)];
    await withCalendar(() =>
      rolledBack(sql(), async (tx) => {
        const connection = await seeded(tx);
        const token = await basketOnPeak(connection, "pl");
        const old = await reviewTotal(connection, token, "pl", at(2));
        expect(old).toStrictEqual(await projected("pl", PEAK));
        const lookup = await loadDraft(token, at(2), connection);
        const signed =
          lookup.status === "active" ? lookup.draft.lines[0]?.quote : null;

        // Admin supersedes the row at a new amount.
        calendar = [peakRow(FEE + 500)];
        await expect(verifyQuote(signed, at(3))).resolves.toBe("expired");
        const renewed = {
          amountMinor: old.amountMinor + 500,
          currency: "PLN",
        };
        for (const seen of [old, renewed]) {
          const refused = await placeBasket(
            { ...ctx(connection, token, "pl", at(3)), capacityGate: ON },
            seen,
          );
          expect(refused).toStrictEqual({
            kind: "redirect",
            location: "/pl/checkout",
          });
        }
        expect(await written(tx)).toStrictEqual(NOTHING);

        // The buyer confirms the new total; then, and only at it, the order is placed.
        location(
          await runUpdateSelection(
            ctx(connection, token, "pl", at(4)),
            form({
              intent: "confirmPrice",
              seenTotalMinor: String(renewed.amountMinor),
              seenCurrency: "PLN",
              returnStep: "review",
            }),
          ),
        );
        const placed = await placeBasket(
          { ...ctx(connection, token, "pl", at(5)), capacityGate: ON },
          renewed,
        );
        if (placed.kind !== "placed") throw new Error(placed.kind);
        await tx.unsafe("RESET ROLE");
        const [order] = await tx<{ total: string }[]>`
          SELECT buyer_total_minor::text AS total FROM "order"
           WHERE id = ${placed.orderIds[0] ?? ""}`;
        expect(order?.total).toBe(String(renewed.amountMinor));
      }),
    );
  });

  describe("T-15: the clock crosses the peak order-by between step 1 and placement", () => {
    const orderBy = { daysBefore: 1, localTime: "12:00" };

    it("one minute before the order-by the order is placed", async () => {
      calendar = [peakRow(FEE, orderBy)];
      await withCalendar(() =>
        rolledBack(sql(), async (tx) => {
          const connection = await seeded(tx);
          const token = await basketOnPeak(connection, "pl");
          const now = new Date(ORDER_BY.getTime() - 60_000);
          const seen = await reviewTotal(connection, token, "pl", now);
          const outcome = await placeBasket(
            { ...ctx(connection, token, "pl", now), capacityGate: ON },
            seen,
          );
          expect(outcome.kind).toBe("placed");
        }),
      );
    });

    it("at the order-by minute: refused, step 1 names the reason and the next date, nothing written", async () => {
      calendar = [peakRow(FEE, orderBy)];
      await withCalendar(() =>
        rolledBack(sql(), async (tx) => {
          const connection = await seeded(tx);
          const token = await basketOnPeak(connection, "pl");
          const seen = await reviewTotal(connection, token, "pl", at(2));
          const outcome = await placeBasket(
            { ...ctx(connection, token, "pl", ORDER_BY), capacityGate: ON },
            seen,
          );
          expect(outcome).toStrictEqual({
            kind: "redirect",
            location: "/pl/checkout",
          });
          expect(await written(tx)).toStrictEqual(NOTHING);

          const screen = await checkoutScreen({
            locale: "pl",
            token,
            step: "recipient",
            connection,
            flags: OPEN,
            now: () => ORDER_BY,
          });
          if (screen.kind !== "step") throw new Error(screen.kind);
          expect(screen.lines[0]?.availability).toStrictEqual({
            status: "date_gone",
            next: "2026-09-09",
          });
          const chip = screen.calendar.find((day) => day.date === PEAK);
          expect([chip?.selectable, chip?.reasonKey]).toStrictEqual([
            false,
            "delivery.reason.pastCutoff",
          ]);
        }),
      );
    });
  });

  it("AC-20: a date filled before placement: step 1 renders the refusal and the next date, none selected", async () => {
    calendar = [peakRow(FEE)];
    await withCalendar(() =>
      rolledBack(sql(), async (tx) => {
        // One florist making one a day: the first basket takes the last slot.
        const connection = await seeded(tx, 1);
        const first = await basketOnPeak(connection, "en-gb");
        const second = await basketOnPeak(connection, "en-gb");
        const taken = await placeBasket(
          { ...ctx(connection, first, "en-gb", at(3)), capacityGate: ON },
          await reviewTotal(connection, first, "en-gb", at(3)),
        );
        expect(taken.kind).toBe("placed");
        const refused = await placeBasket(
          { ...ctx(connection, second, "en-gb", at(4)), capacityGate: ON },
          await reviewTotal(connection, second, "en-gb", at(3)),
        );
        expect(refused).toStrictEqual({
          kind: "redirect",
          location: "/en-gb/checkout",
        });

        capacityRead.days = [{ date: PEAK, state: "full" }];
        const html = await renderedStep(connection, second, "recipient", at(4));
        capacityRead.days = null;
        const alert =
          /<div[^>]*data-fo-date-full=""[^>]*>([\s\S]*?)<\/div>/u.exec(
            html,
          )?.[1];
        expect(alert?.replace(/<[^>]+>/gu, "")).toBe(
          "We cannot deliver on Thu 10 Sept. Please choose another date. The next date we can deliver is Tue 8 Sept.",
        );
        // The refused date reads "Fully booked"; no date is selected for the buyer.
        const dateInputs =
          html.match(/<input[^>]*name="deliveryDate"[^>]*>/gu) ?? [];
        expect(
          dateInputs.filter((input) => input.includes('checked=""')),
        ).toStrictEqual([]);
        expect(
          dateInputs.find((input) => input.includes(`value="${PEAK}"`)),
        ).toMatch(/disabled=""/u);
        // AC-27: a full peak date on the checkout page says no count and no pressure word.
        expect(pressureMatches(visible(html), "en-gb")).toStrictEqual([]);
        expect(relayMatches(visible(html), "en-gb")).toStrictEqual([]);
      }),
    );
  });

  describe("TASK-553: step 1's total carries the checked date's fee before step 1 is saved", () => {
    /** T0's own day, before Warsaw's 14:00 cutoff: the date step 1 preselects. */
    const TODAY = "2026-09-08";
    /** Wednesday, a normal delivery day. */
    const NEXT = "2026-09-09";
    const todayPeak = (fee: number): CountryCalendarDay => ({
      ...peakRow(fee),
      id: `fixture:${TODAY}:${String(fee)}`,
      date: TODAY,
    });

    const stepOne = async (
      connection: DraftConnection,
      token: string,
      locale: "pl" | "en-gb",
    ) => {
      const screen = await checkoutScreen({
        locale,
        token,
        step: "recipient",
        connection,
        flags: OPEN,
        now: () => T0,
      });
      if (screen.kind !== "step") throw new Error(screen.kind);
      return screen;
    };

    /** What the basket charges once step 1 is saved with `date`. */
    const savedTotal = async (
      connection: DraftConnection,
      token: string,
      locale: "pl" | "en-gb",
      date: string,
    ) => {
      await savedStepOne(connection, token, locale, date);
      return reviewTotal(connection, token, locale, T0);
    };

    /** The summary panel's total in rendered HTML. */
    const panelTotal = (html: string): string | undefined =>
      /data-fo-total=""[^>]*>[\s\S]*?<strong[^>]*>([^<]*)<\/strong>/u.exec(
        html,
      )?.[1];

    it("a peak date preselected, converted to GBP: the total is the one saving it charges, in the server HTML too", async () => {
      calendar = [todayPeak(FEE)];
      await withCalendar(() =>
        rolledBack(sql(), async (tx) => {
          const connection = await seeded(tx);
          const token = await started(connection, "en-gb");
          const screen = await stepOne(connection, token, "en-gb");
          const html = await renderedStep(connection, token, "recipient", T0);
          const undated = await projected("en-gb");
          const fee = screen.calendar.find((day) => day.date === TODAY);
          const saved = await savedTotal(connection, token, "en-gb", TODAY);
          expect(saved.currency).toBe("GBP");
          expect(screen.total).toStrictEqual(saved);
          // One conversion of the dated price, rounded once: the chip's fee on the undated total.
          expect(saved.amountMinor).toBe(
            undated.amountMinor + (fee?.surcharge?.amountMinor ?? Number.NaN),
          );
          expect(panelTotal(html)).toBe(
            formatMoney(MoneySchema.parse(saved), "en-gb"),
          );
        }),
      );
    });

    it("peak, then normal, then peak again: each date's total is the one saving it charges", async () => {
      calendar = [todayPeak(FEE)];
      await withCalendar(() =>
        rolledBack(sql(), async (tx) => {
          const connection = await seeded(tx);
          const token = await started(connection, "pl");
          const unsaved = await stepOne(connection, token, "pl");
          const totalOn = (
            screen: Awaited<ReturnType<typeof stepOne>>,
            date: string,
          ) =>
            screen.dateTotals?.variants.find(
              (variant) => variant.key === screen.dateTotals?.byDate[date],
            )?.total;
          const peak = totalOn(unsaved, TODAY);
          const normal = totalOn(unsaved, NEXT);
          expect(peak).toStrictEqual(
            await savedTotal(connection, token, "pl", TODAY),
          );
          // Saved on the peak date, step 1 again: the normal date's total drops the fee.
          const onPeak = await stepOne(connection, token, "pl");
          expect(onPeak.total).toStrictEqual(peak);
          expect(totalOn(onPeak, NEXT)).toStrictEqual(normal);
          expect(normal).toStrictEqual(
            await savedTotal(connection, token, "pl", NEXT),
          );
          const onNormal = await stepOne(connection, token, "pl");
          expect(totalOn(onNormal, TODAY)).toStrictEqual(peak);
          expect(peak).toStrictEqual(
            await savedTotal(connection, token, "pl", TODAY),
          );
          expect((peak?.amountMinor ?? 0) - (normal?.amountMinor ?? 0)).toBe(
            FEE,
          );
        }),
      );
    });

    it("a peak row with a zero fee: one total, the undated one, and no fee row", async () => {
      calendar = [todayPeak(0)];
      await withCalendar(() =>
        rolledBack(sql(), async (tx) => {
          const connection = await seeded(tx);
          const token = await started(connection, "pl");
          const screen = await stepOne(connection, token, "pl");
          const html = await renderedStep(connection, token, "recipient", T0);
          expect(screen.dateTotals?.variants.map((v) => v.key)).toStrictEqual([
            "0",
          ]);
          expect(screen.total).toStrictEqual(await projected("pl"));
          expect(html).not.toContain('data-fo-line="l0-surcharge"');
          expect(screen.total).toStrictEqual(
            await savedTotal(connection, token, "pl", TODAY),
          );
        }),
      );
    });
  });

  describe("T-24: a placement purges delivery:{iso2} only when it fills the date", () => {
    for (const [capacity, purges] of [
      [1, [["delivery:PL"]]],
      [2, []],
    ] as const) {
      it(`a florist making ${String(capacity)} a day: ${String(purges.length)} purge(s)`, async () => {
        calendar = [];
        await withCalendar(() =>
          rolledBack(sql(), async (tx) => {
            const connection = await seeded(tx, capacity);
            const token = await basketOnPeak(connection, "pl");
            const seen = await reviewTotal(connection, token, "pl", at(2));
            const calls: (readonly string[])[] = [];
            const outcome = await placeBasket(
              {
                ...ctx(connection, token, "pl", at(3)),
                capacityGate: ON,
                invalidate: (tags) => {
                  calls.push(tags);
                  return Promise.resolve();
                },
              },
              seen,
            );
            expect(outcome.kind).toBe("placed");
            expect(calls).toStrictEqual(purges);
          }),
        );
      });
    }
  });
});
