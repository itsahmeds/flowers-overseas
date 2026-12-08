/**
 * Nothing personal in a log call or a Sentry event over the checkout (spec 010 **AC-34** scan half
 * as amended by §14 A-founder-2026-10-22, **T-34**; **AC-50** / **T-50**, its log and Sentry half;
 * TASK-208).
 *
 * A two-line basket walks the four steps and is placed, in `pl` and in `en-gb`, through the real
 * start route and step runners on a scratch database of a disposable local Postgres 16 (rolled
 * back), with marker values typed where a buyer types: two recipients, two cards, the buyer. Then:
 *
 *  - **the capture logger** (`./support/logger-spy.ts`, which records what the logger is *given*,
 *    before its own redaction) must hold none of the markers, the draft token, the date, an email,
 *    a phone or a token shape, beside the journey's own `checkout.step_saved` and
 *    `checkout.placed` calls (so the spy is proven connected);
 *  - **the Sentry fixture**: an error event in the shape the SDK records for a failed place, with
 *    the form body, the cookie, the referrer, the buyer's email, breadcrumbs, the exception's
 *    message and the order's snapshots carrying the same values, scrubbed by the real
 *    `beforeSend`, must hold none of them either.
 *
 * The browser half (every URL of the journey, and the server's printed log) is
 * `tests/e2e/checkout-journey.spec.ts`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { FX_SNAPSHOT_AS_OF } from "../../src/config/catalogue/fx.data.ts";
import { beforeSend } from "../../src/lib/sentry.ts";
import type { LocaleCode } from "@/config/locales";
import { listProducts, listTiers, priceProjection } from "@/modules/catalog";
import {
  type CheckoutFlagReader,
  type DraftConnection,
  type StepOutcome,
  draftTokenFromCookieHeader,
  nextDeliveryDate,
  runBuyerStep,
  runCardStep,
  runPlaceOrder,
  runRecipientStep,
  startCheckout,
  assessBasket,
  loadDraft,
} from "@/modules/checkout";

import {
  loggedCalls,
  piiFindings,
  resetLoggedCalls,
} from "./support/logger-spy.ts";
import { country, partner } from "./support/rows.ts";
import {
  asApp,
  probeLocalServer,
  rolledBack,
  scratchDatabase,
  type ScratchDatabase,
  type Tx,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

vi.mock("@/lib/logger", async (importOriginal) => {
  const { spiedLoggerModule } = await import("./support/logger-spy.ts");
  return spiedLoggerModule(await importOriginal());
});

const server = await probeLocalServer();

const T0 = new Date(`${FX_SNAPSHOT_AS_OF}T09:00:00.000Z`);
const at = (minutes: number): Date => new Date(T0.getTime() + minutes * 60_000);
const DAY_MS = 24 * 60 * 60_000;

const [PRODUCT, SECOND] = await listProducts({ countryIso: "PL" });
if (PRODUCT === undefined || SECOND === undefined) {
  throw new Error("the dataset needs two products priced for PL");
}
const [TIER] = await listTiers(PRODUCT.sku);
const [SECOND_TIER] = await listTiers(SECOND.sku);
if (TIER === undefined || SECOND_TIER === undefined) {
  throw new Error("each product needs a tier");
}

const OPEN: CheckoutFlagReader = () => Promise.resolve(true);
const DELIVERY_DATE =
  nextDeliveryDate("PL", new Date(T0.getTime() + 3 * DAY_MS)) ?? "";

/** What a buyer types, as markers no log call or Sentry event may carry. */
const RECIPIENTS = [
  {
    fullName: "Zofia Znacznikowa",
    street: "ul. Znacznikowa 77",
    postcode: "02-208",
    city: "Markerowo Wielkie",
    phone: "+48 22 208 20 81",
  },
  {
    fullName: "Jan Markerski",
    street: "al. Testowa 208/4",
    postcode: "31-208",
    city: "Markerowo Małe",
    phone: "+48 12 208 20 82",
  },
] as const;
const CARDS = [
  {
    cardMessage: "Marker card two hundred and eight",
    signAs: "Marker Sign One",
  },
  { cardMessage: "Drugi bilecik znacznik", signAs: "Marker Sign Two" },
] as const;
const BUYER = {
  email: "pii.marker.208@example.com",
  buyerName: "Buyer Markerson",
  buyerPhone: "+44 20 7946 0208",
  residenceCountry: "GB",
} as const;

function markers(token: string): string[] {
  return [
    token,
    DELIVERY_DATE,
    ...RECIPIENTS.flatMap((recipient) => [
      ...Object.values(recipient),
      recipient.phone.replaceAll(" ", ""),
    ]),
    ...CARDS.flatMap((card) => Object.values(card)),
    ...Object.values(BUYER).filter((value) => value !== "GB"),
    BUYER.buyerPhone.replaceAll(" ", ""),
  ];
}

let db: ScratchDatabase | undefined;

beforeAll(async () => {
  if (server.url !== undefined) {
    db = await scratchDatabase(server.url, "checkout_pii");
  }
}, 180_000);

afterAll(async () => {
  await db?.drop();
});

async function seeded(tx: Tx): Promise<DraftConnection> {
  const plId = await country(tx, "PL");
  await tx`INSERT INTO locale (code, bcp47, name) VALUES ('en-gb', 'en-GB', 'English (UK)')
           ON CONFLICT DO NOTHING`;
  for (const sku of [PRODUCT?.sku ?? "", SECOND?.sku ?? ""]) {
    await tx`
      INSERT INTO product (sku, product_type, primary_flower, colour_primary, style, price_tier,
                           substitution_class, freshness_days)
      VALUES (${sku}, 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 5)
      ON CONFLICT DO NOTHING`;
  }
  await partner(tx, plId, "demo");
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

/** "Add to basket" for one product in `locale`; returns the basket's token. */
async function add(
  connection: DraftConnection,
  locale: LocaleCode,
  sku: string,
  tierKey: string,
  token: string | null,
): Promise<string> {
  const display = (
    await priceProjection(locale, {
      productId: sku,
      tierKey,
      countryIso: "PL",
      now: T0,
    })
  ).displayPrice;
  const response = await startCheckout(
    new Request("http://flowersoverseas.test/api/checkout/start", {
      method: "POST",
      headers: {
        host: "flowersoverseas.test",
        origin: "http://flowersoverseas.test",
        "content-type": "application/x-www-form-urlencoded",
        ...(token === null ? {} : { cookie: `fo_checkout=${token}` }),
      },
      body: new URLSearchParams({
        locale,
        countryIso: "PL",
        sku,
        tierKey,
        expectedTotalMinor: String(display.amountMinor),
        expectedCurrency: display.currency,
        then: "basket",
      }).toString(),
    }),
    { now: () => T0, connection, flags: OPEN },
  );
  if (token !== null) return token;
  const started = draftTokenFromCookieHeader(
    response.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith("fo_checkout=")),
  );
  if (started === null)
    throw new Error(`no basket: ${String(response.status)}`);
  return started;
}

/** The two-line journey in `locale`, placed; returns the draft token. */
async function journey(
  connection: DraftConnection,
  locale: LocaleCode,
): Promise<string> {
  const token = await add(
    connection,
    locale,
    PRODUCT?.sku ?? "",
    TIER?.tierKey ?? "",
    null,
  );
  await add(
    connection,
    locale,
    SECOND?.sku ?? "",
    SECOND_TIER?.tierKey ?? "",
    token,
  );
  const context = { locale, token, connection, flags: OPEN, now: () => at(1) };
  // A refused step 1 first: the postcode in the wrong form comes back as an error, not a log.
  const refused = await runRecipientStep(
    context,
    form({
      line: "1",
      ...RECIPIENTS[0],
      postcode: "2O8-X",
      placeKind: "home",
      deliveryNote: "",
      deliveryDate: DELIVERY_DATE,
    }),
  );
  expect(refused.kind).toBe("render");
  for (const [index, recipient] of RECIPIENTS.entries()) {
    location(
      await runRecipientStep(
        context,
        form({
          line: String(index + 1),
          ...recipient,
          placeKind: "home",
          deliveryNote: "",
          deliveryDate: DELIVERY_DATE,
        }),
      ),
    );
  }
  for (const [index, card] of CARDS.entries()) {
    location(
      await runCardStep(context, form({ line: String(index + 1), ...card })),
    );
  }
  location(await runBuyerStep(context, form(BUYER)));
  const lookup = await loadDraft(token, at(2), connection);
  if (lookup.status !== "active") throw new Error(lookup.status);
  const assessed = await assessBasket(lookup.draft, {
    locale,
    now: at(2),
    flags: OPEN,
  });
  if (assessed.total === null) throw new Error("no total");
  expect(
    location(
      await runPlaceOrder(
        { ...context, now: () => at(2) },
        form({
          seenTotalMinor: String(assessed.total.amountMinor),
          seenCurrency: assessed.total.currency,
        }),
      ),
    ),
  ).toBe(`/${locale}/checkout/done`);
  return token;
}

/** An error event as the SDK records it for a failed place, carrying everything typed. */
function sentryEvent(locale: string, token: string): Record<string, unknown> {
  const [first] = RECIPIENTS;
  const [card] = CARDS;
  const body = new URLSearchParams({ ...first, ...card, ...BUYER }).toString();
  return {
    event_id: "e208",
    transaction: `POST /${locale}/checkout`,
    request: {
      url: `https://flowersoverseas.com/${locale}/checkout?step=review`,
      method: "POST",
      data: body,
      query_string: "step=review",
      cookies: { fo_checkout: token },
      headers: {
        cookie: `fo_checkout=${token}`,
        referer: `https://flowersoverseas.com/${locale}/checkout?step=details`,
        "user-agent": "vitest",
      },
    },
    user: { email: BUYER.email, ip_address: "203.0.113.208" },
    tags: { mode: "demo", step: "review", locale, order_id: "ord_208" },
    extra: {
      recipient_snapshot: first,
      buyer_snapshot: BUYER,
      cardMessage: card.cardMessage,
      signAs: card.signAs,
    },
    breadcrumbs: [
      {
        category: "navigation",
        data: {
          from: `/${locale}/checkout?step=details`,
          to: `/${locale}/checkout?step=review`,
        },
      },
      {
        category: "console",
        message: `placing for ${first.fullName}, ${first.street}`,
      },
    ],
    exception: {
      values: [
        {
          type: "Error",
          value: `place failed for ${first.postcode} ${first.city} on ${DELIVERY_DATE}`,
        },
      ],
    },
  };
}

describe.skipIf(server.url === undefined)(
  `nothing personal in a log call or a Sentry event over the checkout (T-34, T-50)${
    server.url === undefined ? ` (skipped: ${server.reason})` : ""
  }`,
  () => {
    const run = <T>(fn: (tx: Tx) => Promise<T>): Promise<T> => {
      if (db === undefined) throw new Error("no scratch database");
      return rolledBack(db.sql, fn);
    };

    for (const locale of ["pl", "en-gb"] as const) {
      it(`${locale}: a two-line basket to placed gives the logger nothing personal`, async () => {
        await run(async (tx) => {
          const connection = await seeded(tx);
          resetLoggedCalls();
          const token = await journey(connection, locale);
          const messages = loggedCalls().map((call) => call.msg);
          expect(messages).toContain("checkout.step_saved");
          expect(messages).toContain("checkout.placed");
          expect(
            piiFindings(loggedCalls(), { values: markers(token) }),
          ).toEqual([]);
        });
      });

      it(`${locale}: the scrubbed Sentry event of a failed place holds nothing personal`, async () => {
        await run(async (tx) => {
          const connection = await seeded(tx);
          const token = await journey(connection, locale);
          const raw = sentryEvent(locale, token);
          const scrubbed = JSON.stringify(beforeSend(raw));
          // The fixture carries every marker before the scrub, so the scan below has a subject.
          for (const value of [token, BUYER.email, RECIPIENTS[0].postcode]) {
            expect(JSON.stringify(raw)).toContain(value);
          }
          expect(
            markers(token).filter((value) => scrubbed.includes(value)),
          ).toEqual([]);
          // What the event is for survives: the tags that say where it failed.
          expect(scrubbed).toContain('"step":"review"');
        });
      });
    }
  },
);
