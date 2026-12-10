/**
 * The card message typed on the product page reaches step 2 (spec 010 §14
 * A-orchestrator-2026-12-10e, **AC-109**, T-109's integration half; spec 009 §14
 * A-orchestrator-2026-12-10d; TASK-627), through the real start route and step runners on a
 * scratch database of a disposable local Postgres 16 (rolled back), in `en-gb` and `pl`.
 *
 *  - `then=checkout` with "Alles Gute, Oma ł 👨‍👩‍👧": the line holds it in NFC and step 2's screen
 *    for that line carries it as the card field's value, with no sign-off;
 *  - `then=basket` into that basket: the second line holds its own message, the first keeps its;
 *  - a 201-grapheme message writes no draft and no line;
 *  - a blank message leaves step 2's field empty (no card on the line);
 *  - no 303 `Location`, no line the capture logger was given, and no `order_event` or `outbox`
 *    payload holds the message.
 *
 * The browser half (typing on the product page, both buttons, step 2's field) is
 * `tests/e2e/pdp-card-carried.spec.ts`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { FX_SNAPSHOT_AS_OF } from "../../src/config/catalogue/fx.data.ts";
import { CHECKOUT_SAMPLES } from "../../src/config/checkout-samples.ts";
import { CARD_MESSAGE_MAX } from "../../src/config/card-message.ts";
import { listProducts, listTiers, priceProjection } from "@/modules/catalog";
import {
  type CheckoutFlagReader,
  type DraftConnection,
  checkoutScreen,
  draftTokenFromCookieHeader,
  loadDraft,
  nextDeliveryDate,
  runCardStep,
  runRecipientStep,
  startCheckout,
} from "@/modules/checkout";

import { loggedCalls, resetLoggedCalls } from "./support/logger-spy.ts";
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
const DAY_MS = 24 * 60 * 60_000;
const MESSAGE = "Alles Gute, Oma ł 👨‍👩‍👧";
/** The same words with the "ł" and an "ü" written decomposed: NFC must make them one. */
const DECOMPOSED = "Alles Gute, Oma ł 👨‍👩‍👧 Grüße";
const COMPOSED = DECOMPOSED.normalize("NFC");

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
const SAMPLE = CHECKOUT_SAMPLES.PL;
const DELIVERY_DATE =
  nextDeliveryDate("PL", new Date(T0.getTime() + 3 * DAY_MS)) ?? "";

let db: ScratchDatabase | undefined;

beforeAll(async () => {
  if (server.url !== undefined) {
    db = await scratchDatabase(server.url, "checkout_card_carried");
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

type Locale = "pl" | "en-gb";

/** The product page's buy form as posted: the selection, what it showed, `then`, the message. */
async function post(
  connection: DraftConnection,
  locale: Locale,
  options: {
    readonly sku: string;
    readonly tierKey: string;
    readonly then: "checkout" | "basket";
    readonly cardMessage?: string;
    readonly token?: string | null;
  },
): Promise<Response> {
  const shown = (
    await priceProjection(locale, {
      productId: options.sku,
      tierKey: options.tierKey,
      countryIso: "PL",
      now: T0,
    })
  ).displayPrice;
  return startCheckout(
    new Request("http://flowersoverseas.test/api/checkout/start", {
      method: "POST",
      headers: {
        host: "flowersoverseas.test",
        origin: "http://flowersoverseas.test",
        "content-type": "application/x-www-form-urlencoded",
        ...(options.token == null
          ? {}
          : { cookie: `fo_checkout=${options.token}` }),
      },
      body: new URLSearchParams({
        locale,
        countryIso: "PL",
        sku: options.sku,
        tier: options.tierKey,
        [`expect-${options.tierKey}`]: String(shown.amountMinor),
        expectedCurrency: shown.currency,
        then: options.then,
        ...(options.cardMessage === undefined
          ? {}
          : { cardMessage: options.cardMessage }),
      }).toString(),
    }),
    { now: () => T0, connection, flags: OPEN },
  );
}

function tokenOf(response: Response): string {
  const token = draftTokenFromCookieHeader(
    response.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith("fo_checkout=")),
  );
  if (token === null) throw new Error(`no basket: ${String(response.status)}`);
  return token;
}

function recipientForm(line: number): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    line: String(line),
    ...SAMPLE.recipient.fields,
    fullName: `Anna Przykładowa ${String(line)}`,
    placeKind: SAMPLE.recipient.placeKind,
    deliveryNote: "",
    deliveryDate: DELIVERY_DATE,
  })) {
    data.append(key, value);
  }
  return data;
}

/** Step 1 for every line, so each line's step 2 is reachable (steps 1 come first). */
async function recipients(
  connection: DraftConnection,
  locale: Locale,
  token: string,
  lines: number,
): Promise<void> {
  const context = { locale, token, connection, flags: OPEN, now: () => T0 };
  for (let line = 1; line <= lines; line += 1) {
    await runRecipientStep(context, recipientForm(line));
  }
}

/** Step 2's screen for `line`: the card field's value as the view reads it (`line.card`). */
async function stepTwoCard(
  connection: DraftConnection,
  locale: Locale,
  token: string,
  line: number,
): Promise<{ cardMessage: string; signAs: string } | null> {
  const screen = await checkoutScreen({
    locale,
    token,
    step: "card",
    line: String(line),
    now: () => T0,
    connection,
    flags: OPEN,
  });
  if (screen.kind !== "step") throw new Error(`not a step: ${screen.kind}`);
  expect(screen.step).toBe("card");
  expect(screen.line).toBe(line);
  return screen.lines.find((entry) => entry.position === line)?.card ?? null;
}

/**
 * Step 2 of `line` sent as the buyer leaves it (the carried message, a sign-off), so the next
 * line's step 2 opens: steps 2 come in line order (`firstIncompleteScreen`).
 */
async function keepCard(
  connection: DraftConnection,
  locale: Locale,
  token: string,
  line: number,
  cardMessage: string,
): Promise<void> {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    line: String(line),
    cardMessage,
    signAs: "Kasia",
  })) {
    data.append(key, value);
  }
  const outcome = await runCardStep(
    { locale, token, connection, flags: OPEN, now: () => T0 },
    data,
  );
  expect(outcome.kind).toBe("redirect");
}

/** Every payload the order and outbox tables hold, as text. */
async function eventPayloads(tx: Tx): Promise<string> {
  const events = await tx<
    { text: string }[]
  >`SELECT row_to_json(e)::text AS text FROM order_event e`;
  const outbox = await tx<
    { text: string }[]
  >`SELECT row_to_json(o)::text AS text FROM outbox o`;
  return [...events, ...outbox].map((row) => row.text).join("\n");
}

describe.skipIf(server.url === undefined)(
  `the card message carried to step 2 on PG16${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    const run = <T>(fn: (tx: Tx) => Promise<T>): Promise<T> => {
      if (db === undefined) throw new Error("no scratch database");
      return rolledBack(db.sql, fn);
    };

    for (const locale of ["en-gb", "pl"] as const) {
      it(`${locale}: then=checkout keeps it in NFC for step 2; then=basket keeps the next line's own; nothing outward carries it`, async () => {
        await run(async (tx) => {
          const connection = await seeded(tx);
          resetLoggedCalls();
          const first = await post(connection, locale, {
            sku: PRODUCT?.sku ?? "",
            tierKey: TIER?.tierKey ?? "",
            then: "checkout",
            cardMessage: DECOMPOSED,
          });
          expect(first.status).toBe(303);
          expect(first.headers.get("location")).toBe(`/${locale}/checkout`);
          const token = tokenOf(first);
          const second = await post(connection, locale, {
            sku: SECOND?.sku ?? "",
            tierKey: SECOND_TIER?.tierKey ?? "",
            then: "basket",
            cardMessage: MESSAGE,
            token,
          });
          expect(second.headers.get("location")).toBe(`/${locale}/basket`);
          const third = await post(connection, locale, {
            sku: PRODUCT?.sku ?? "",
            tierKey: TIER?.tierKey ?? "",
            then: "basket",
            token,
          });
          expect(third.status).toBe(303);

          const lookup = await loadDraft(token, T0, connection);
          if (lookup.status !== "active") throw new Error(lookup.status);
          expect(lookup.draft.lines.map((line) => line.card)).toEqual([
            { cardMessage: COMPOSED, signAs: "" },
            { cardMessage: MESSAGE, signAs: "" },
            null,
          ]);
          await recipients(connection, locale, token, 3);
          expect(await stepTwoCard(connection, locale, token, 1)).toEqual({
            cardMessage: COMPOSED,
            signAs: "",
          });
          await keepCard(connection, locale, token, 1, COMPOSED);
          expect(await stepTwoCard(connection, locale, token, 2)).toEqual({
            cardMessage: MESSAGE,
            signAs: "",
          });
          await keepCard(connection, locale, token, 2, MESSAGE);
          // A line added without one opens with an empty field, as before.
          expect(await stepTwoCard(connection, locale, token, 3)).toBeNull();

          const outward = [
            first.headers.get("location"),
            second.headers.get("location"),
            third.headers.get("location"),
            ...first.headers.getSetCookie(),
            ...second.headers.getSetCookie(),
            JSON.stringify(loggedCalls()),
            await eventPayloads(tx),
          ].join("\n");
          // The spy is connected: the start route's own line was recorded.
          expect(JSON.stringify(loggedCalls())).toContain(
            "checkout.basket_line_added",
          );
          for (const marker of [
            "Oma",
            "Gute",
            "👨‍👩‍👧",
            encodeURIComponent("Oma"),
          ]) {
            expect(outward, marker).not.toContain(marker);
          }
        });
      });
    }

    it("a 201-grapheme message writes no draft and no line; a blank one leaves step 2 empty", async () => {
      await run(async (tx) => {
        const connection = await seeded(tx);
        const refused = await post(connection, "pl", {
          sku: PRODUCT?.sku ?? "",
          tierKey: TIER?.tierKey ?? "",
          then: "checkout",
          cardMessage: "ł".repeat(CARD_MESSAGE_MAX + 1),
        });
        expect(refused.status).toBe(303);
        expect(refused.headers.get("location")).not.toMatch(/checkout|basket/u);
        expect(refused.headers.getSetCookie()).toEqual([]);
        const [counted] = await tx<{ drafts: number; lines: number }[]>`
          SELECT (SELECT count(*)::int FROM checkout_draft) AS drafts,
                 (SELECT count(*)::int FROM checkout_draft_line) AS lines`;
        expect(counted).toEqual({ drafts: 0, lines: 0 });

        const blank = await post(connection, "pl", {
          sku: PRODUCT?.sku ?? "",
          tierKey: TIER?.tierKey ?? "",
          then: "checkout",
          cardMessage: "   ",
        });
        const blankToken = tokenOf(blank);
        await recipients(connection, "pl", blankToken, 1);
        expect(await stepTwoCard(connection, "pl", blankToken, 1)).toBeNull();
      });
    });
  },
);
