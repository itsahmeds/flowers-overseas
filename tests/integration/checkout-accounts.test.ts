/**
 * Accounts at checkout against a disposable PG16 (spec 010 §14 A-founder-2026-10-22b, AC-80 to
 * AC-85; §14 A-founder-2026-10-25a item 3, AC-106 and AC-107 server halves; T-80 to T-85, T-107
 * integration halves; TASK-419, TASK-420).
 *
 * The buyer session is what the route group registers: a `CheckoutAccess` value, injected here
 * with fakes for spec 018's two writes (`takeSavedRecipient`, `saveRecipient`), so the checkout
 * module is exercised exactly as production calls it and never reads a cookie. Baskets start
 * through the real start route; steps, screen and placement are the real runners, in a rolled
 * back transaction. With the Stripe steps registered and `payments.stripe` on, the mode is `test`;
 * with that flag off it is `demo`.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { FX_SNAPSHOT_AS_OF } from "../../src/config/catalogue/fx.data.ts";
import { CHECKOUT_SAMPLES } from "../../src/config/checkout-samples.ts";
import { PAYMENT_METHODS } from "../../src/config/payment-methods.ts";
import { logger } from "@/lib/logger";
import { listProducts, listTiers, priceProjection } from "@/modules/catalog";
import {
  type CheckoutAccess,
  type CheckoutFlagReader,
  type Draft,
  type DraftConnection,
  type StepOutcome,
  assessBasket,
  checkoutScreen,
  draftTokenFromCookieHeader,
  loadDraft,
  nextDeliveryDate,
  placeBasket,
  runBuyerStep,
  runCardStep,
  runRecipientStep,
  runSignOutFromCheckout,
  runUseSavedRecipient,
  startCheckout,
} from "@/modules/checkout";
import type { SavedRecipient } from "@/modules/customers";
import * as customers from "@/modules/customers";

// AC-81: a spy over the real writer, so "not called" is observable while every call still runs.
vi.mock("@/modules/customers", async (original) => {
  const real = await original<typeof import("@/modules/customers")>();
  return { ...real, upsertGuestCustomer: vi.fn(real.upsertGuestCustomer) };
});
import type { OrderExecutor } from "@/modules/orders";
import { FakePaymentProvider } from "@/modules/payments/fake";
import type { PaymentTransaction } from "@/modules/payments/lifecycle";
import type { MethodSources } from "@/modules/payments/methods";
import { registerStripePaymentSteps } from "@/modules/payments/pay-step";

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

const server = await probeLocalServer();

const T0 = new Date(`${FX_SNAPSHOT_AS_OF}T09:00:00.000Z`);
const at = (minutes: number): Date => new Date(T0.getTime() + minutes * 60_000);
const DAY = 24 * 60;

const PRODUCTS = await listProducts({ countryIso: "PL" });
const [PRODUCT] = PRODUCTS;
if (PRODUCT === undefined) throw new Error("the dataset needs a PL product");
const [TIER] = await listTiers(PRODUCT.sku);
if (TIER === undefined) throw new Error("the product needs a tier");

/** Every flag on: `test` once the Stripe steps are registered. */
const OPEN: CheckoutFlagReader = () => Promise.resolve(true);
/** `payments.stripe` off: the same basket is a `demo` one. */
const DEMO: CheckoutFlagReader = (key) =>
  Promise.resolve(key !== "payments.stripe");
const SAMPLE = CHECKOUT_SAMPLES.PL;
const DELIVERY_DATE =
  nextDeliveryDate("PL", new Date(T0.getTime() + 3 * DAY * 60_000)) ?? "";

const ACCOUNT_EMAIL = "anna.account@example.com";
const CRAFTED_EMAIL = "someone.else@example.com";

const SAVED_PL: SavedRecipient = {
  id: "00000000-0000-4000-8000-0000000000a1",
  fullName: "Maria Przykładowa",
  phoneE164: "+48512345678",
  lines: ["ul. Marszałkowska 10/5"],
  postalCode: "00-001",
  city: "Warszawa",
  countryIso2: "PL",
  lastUsedAt: T0,
};
const SAVED_DE: SavedRecipient = {
  id: "00000000-0000-4000-8000-0000000000d1",
  fullName: "Erika Mustermann",
  phoneE164: "+4930123456",
  lines: ["Kastanienallee 12"],
  postalCode: "10115",
  city: "Berlin",
  countryIso2: "DE",
  lastUsedAt: T0,
};

let db: ScratchDatabase | undefined;

beforeAll(async () => {
  if (server.url !== undefined) {
    db = await scratchDatabase(server.url, "checkout_accounts");
  }
}, 180_000);

afterAll(async () => {
  await db?.drop();
});

let current: { executor: OrderExecutor } | null = null;
const METHODS_ON: MethodSources = {
  enabledFlags: new Set(["payments.method.card"]),
  registry: PAYMENT_METHODS.map((method) => ({
    ...method,
    available: method.id !== "blik",
    ...(method.id === "blik" ? {} : { processor: "stripe" as const }),
  })),
};
registerStripePaymentSteps({
  routingReady: () => true,
  deps: {
    provider: () => new FakePaymentProvider({ now: () => at(2) }),
    publishableKey: "pk_test_fixture",
    methodSources: () => Promise.resolve(METHODS_ON),
    lifecycle: {
      transaction: (<T>(fn: (executor: OrderExecutor) => Promise<T>) => {
        if (current === null) throw new Error("no transaction");
        return fn(current.executor);
      }) as PaymentTransaction,
      now: () => at(2),
      alert: () => undefined,
    },
  },
});

interface Seeded {
  readonly connection: DraftConnection;
  readonly customerId: string;
}

async function seeded(tx: Tx): Promise<Seeded> {
  const plId = await country(tx, "PL");
  await tx`
    INSERT INTO product (sku, product_type, primary_flower, colour_primary, style, price_tier,
                         substitution_class, freshness_days)
    VALUES (${PRODUCT?.sku ?? ""}, 'bouquet', 'roses', 'red', 'classic', 'classic',
            'main_flower', 5)
    ON CONFLICT DO NOTHING`;
  const [florists] = await tx<{ n: number }[]>`
    SELECT count(*)::int AS n FROM fulfillment_partner WHERE status = 'demo'`;
  if ((florists?.n ?? 0) === 0) await partner(tx, plId, "demo");
  const [customer] = await tx<{ id: string }[]>`
    INSERT INTO customer (email_normalised, name, phone_e164, country_iso2)
    VALUES (${ACCOUNT_EMAIL}, 'Anna Konto', '+447700900123', 'GB') RETURNING id`;
  await asApp(tx, { role: "system" });
  current = { executor: runnerOf(tx) };
  return {
    connection: { executor: runnerOf(tx) },
    customerId: customer?.id ?? "",
  };
}

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.append(key, value);
  return data;
}

async function add(
  connection: DraftConnection,
  flags: CheckoutFlagReader,
  token: string | null = null,
): Promise<string> {
  const projection = await priceProjection("pl", {
    productId: PRODUCT?.sku ?? "",
    tierKey: TIER?.tierKey ?? "",
    countryIso: "PL",
    now: T0,
  });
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
        locale: "pl",
        countryIso: "PL",
        sku: PRODUCT?.sku ?? "",
        tierKey: TIER?.tierKey ?? "",
        expectedTotalMinor: String(projection.displayPrice.amountMinor),
        expectedCurrency: projection.displayPrice.currency,
        then: "checkout",
      }).toString(),
    }),
    { now: () => T0, connection, flags },
  );
  if (token !== null) return token;
  const started = draftTokenFromCookieHeader(
    response.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith("fo_checkout=")),
  );
  if (started === null) throw new Error("no basket");
  return started;
}

/** A signed-in buyer as the route group reads one, with spies for spec 018's two writes. */
function signedIn(
  customerId: string,
  overrides: Partial<CheckoutAccess> = {},
): CheckoutAccess & {
  readonly taken: string[];
  readonly saved: string[];
} {
  const taken: string[] = [];
  const saved: string[] = [];
  const profile = {
    email: ACCOUNT_EMAIL,
    name: "Anna Konto",
    phoneE164: "+447700900123",
    countryIso2: "GB",
    savedRecipients: [SAVED_PL, SAVED_DE],
  };
  return {
    open: true,
    recipients: true,
    providers: [],
    customerId,
    profile,
    takeSavedRecipient: (id) => {
      taken.push(id);
      return Promise.resolve(
        profile.savedRecipients.find((entry) => entry.id === id) ?? null,
      );
    },
    saveRecipient: (orderId) => {
      saved.push(orderId);
      return Promise.resolve("saved");
    },
    taken,
    saved,
    ...overrides,
  };
}

const GUEST: CheckoutAccess = {
  open: true,
  recipients: true,
  providers: ["google", "apple"],
  customerId: null,
  profile: null,
};

function ctx(
  connection: DraftConnection,
  token: string,
  access: CheckoutAccess,
  flags: CheckoutFlagReader = OPEN,
  minutes = 1,
) {
  return {
    locale: "pl",
    token,
    connection,
    flags,
    access,
    now: () => at(minutes),
  };
}

function location(outcome: StepOutcome): string {
  if (outcome.kind !== "redirect") throw new Error(JSON.stringify(outcome));
  return outcome.location;
}

async function draftOf(
  connection: DraftConnection,
  token: string,
): Promise<Draft> {
  const lookup = await loadDraft(token, at(2), connection);
  if (lookup.status !== "active") throw new Error(`draft ${lookup.status}`);
  return lookup.draft;
}

/** Step 1 and step 2 of every line, with the access given and optional extra step 1 fields. */
async function fill(
  connection: DraftConnection,
  token: string,
  lines: number,
  access: CheckoutAccess,
  flags: CheckoutFlagReader = OPEN,
  extra: (line: number) => Record<string, string> = () => ({}),
): Promise<void> {
  for (let line = 1; line <= lines; line += 1) {
    location(
      await runRecipientStep(
        ctx(connection, token, access, flags),
        form({
          line: String(line),
          ...SAMPLE.recipient.fields,
          fullName: `Anna Przykładowa ${String(line)}`,
          placeKind: SAMPLE.recipient.placeKind,
          deliveryNote: "",
          deliveryDate: DELIVERY_DATE,
          ...extra(line),
        }),
      ),
    );
  }
  for (let line = 1; line <= lines; line += 1) {
    location(
      await runCardStep(
        ctx(connection, token, access, flags),
        form({ line: String(line), cardMessage: "Sto lat", signAs: "Sam" }),
      ),
    );
  }
}

async function buyer(
  connection: DraftConnection,
  token: string,
  access: CheckoutAccess,
  email: string,
  flags: CheckoutFlagReader = OPEN,
): Promise<void> {
  location(
    await runBuyerStep(
      ctx(connection, token, access, flags),
      form({
        email,
        buyerName: "Anna Edited",
        buyerPhone: "",
        residenceCountry: "GB",
      }),
    ),
  );
}

async function total(
  connection: DraftConnection,
  token: string,
  flags: CheckoutFlagReader = OPEN,
): Promise<{ amountMinor: number; currency: string }> {
  const draft = await draftOf(connection, token);
  const assessed = await assessBasket(draft, {
    locale: "pl",
    now: at(2),
    flags,
  });
  if (assessed.total === null) throw new Error("no total");
  return assessed.total;
}

/** Every column of the draft and its lines, for the byte-equal comparisons. */
async function snapshot(tx: Tx, token: string): Promise<unknown> {
  const draft = await draftOf({ executor: runnerOf(tx) }, token);
  const rows = await tx.unsafe(
    `SELECT to_jsonb(d) - 'last_activity_at' - 'updated_at' AS d
       FROM checkout_draft d WHERE d.id = $1`,
    [draft.id],
  );
  const lines = await tx.unsafe(
    `SELECT to_jsonb(l) - 'last_activity_at' - 'updated_at' AS l
       FROM checkout_draft_line l WHERE l.draft_id = $1 ORDER BY l.position`,
    [draft.id],
  );
  return { rows, lines };
}

const describeDb = server.url === undefined ? describe.skip : describe;

describeDb(`accounts at checkout (${server.reason})`, () => {
  const sql = () => {
    if (db === undefined) throw new Error("no scratch database");
    return db.sql;
  };

  beforeAll(() => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_placeholder");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("AC-80, AC-107: a guest's step 3 carries the row; demo, account off and a session carry none; reading the screen with a session leaves every draft column byte-equal", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, customerId } = await seeded(tx);
      const token = await add(connection, OPEN);
      await fill(connection, token, 1, GUEST);
      expect((await draftOf(connection, token)).mode).toBe("test");
      const read = (access: CheckoutAccess, step = "details") =>
        checkoutScreen({
          locale: "pl",
          token,
          step,
          connection,
          flags: OPEN,
          now: () => at(2),
          access,
        });
      const guest = await read(GUEST);
      expect(guest.kind === "step" && guest.account?.details).toEqual({
        kind: "guest",
        providers: ["google", "apple"],
      });
      const one = await read({ ...GUEST, providers: ["apple"] });
      expect(one.kind === "step" && one.account?.details).toEqual({
        kind: "guest",
        providers: ["apple"],
      });
      const off = await read({ ...GUEST, open: false });
      expect(off.kind === "step" && off.account).toBeNull();
      const recipientStep = await read(GUEST, "recipient");
      expect(recipientStep.kind === "step" && recipientStep.account).toBeNull();

      const before = await snapshot(tx, token);
      const session = signedIn(customerId);
      const after = await read(session);
      expect(after.kind === "step" && after.step).toBe("details");
      expect(after.kind === "step" && after.account?.details).toEqual({
        kind: "signedIn",
        email: ACCOUNT_EMAIL,
      });
      expect(after.kind === "step" && after.account?.prefill).toEqual({
        buyerName: "Anna Konto",
        buyerPhone: "+447700900123",
        residenceCountry: "GB",
      });
      expect(await snapshot(tx, token)).toEqual(before);
    });
  });

  it("AC-80, AC-85: in demo, a valid session renders no account element and places as a guest", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, customerId } = await seeded(tx);
      const token = await add(connection, DEMO);
      const session = signedIn(customerId);
      await fill(connection, token, 1, session, DEMO, () => ({
        saveForNextTime: "on",
      }));
      const draft = await draftOf(connection, token);
      expect(draft.mode).toBe("demo");
      expect(draft.lines[0]?.recipient?.saveForNextTime).toBeUndefined();
      const screen = await checkoutScreen({
        locale: "pl",
        token,
        step: "details",
        connection,
        flags: DEMO,
        now: () => at(2),
        access: session,
      });
      expect(screen.kind === "step" && screen.account).toBeNull();
      await buyer(connection, token, session, CRAFTED_EMAIL, DEMO);
      expect((await draftOf(connection, token)).buyer?.email).toBe(
        CRAFTED_EMAIL,
      );
      const placed = await placeBasket(
        { ...ctx(connection, token, session, DEMO, 3) },
        await total(connection, token, DEMO),
      );
      expect(placed.kind).toBe("placed");
      const [order] = await tx<{ customer_id: string }[]>`
        SELECT customer_id FROM "order" ORDER BY created_at DESC LIMIT 1`;
      expect(order?.customer_id).not.toBe(customerId);
      expect(session.saved).toEqual([]);
    });
  });

  it("AC-81: a crafted email is replaced by the account's; the customer row is untouched; placement is the session's customer", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, customerId } = await seeded(tx);
      const token = await add(connection, OPEN);
      const session = signedIn(customerId);
      await fill(connection, token, 1, session);
      const [before] =
        await tx`SELECT to_jsonb(c) AS c FROM customer c WHERE id = ${customerId}`;
      await buyer(connection, token, session, CRAFTED_EMAIL);
      const draft = await draftOf(connection, token);
      expect(draft.buyer?.email).toBe(ACCOUNT_EMAIL);
      expect(draft.buyer?.buyerName).toBe("Anna Edited");
      const [after] =
        await tx`SELECT to_jsonb(c) AS c FROM customer c WHERE id = ${customerId}`;
      expect(after).toEqual(before);

      vi.mocked(customers.upsertGuestCustomer).mockClear();
      const placed = await placeBasket(
        ctx(connection, token, session, OPEN, 3),
        await total(connection, token),
      );
      if (placed.kind !== "placed") throw new Error(placed.kind);
      expect(customers.upsertGuestCustomer).not.toHaveBeenCalled();
      const orders = await tx<{ customer_id: string; email: string }[]>`
        SELECT customer_id, buyer_snapshot ->> 'email' AS email FROM "order"
         WHERE purchase_id = ${placed.purchaseId}`;
      expect(orders.map((order) => order.customer_id)).toEqual([customerId]);
      expect(orders.map((order) => order.email)).toEqual([ACCOUNT_EMAIL]);
      const [purchase] = await tx<{ customer_id: string }[]>`
        SELECT customer_id FROM purchase WHERE id = ${placed.purchaseId}`;
      expect(purchase?.customer_id).toBe(customerId);
      const [crafted] = await tx<{ n: number }[]>`
        SELECT count(*)::int AS n FROM customer WHERE email_normalised = ${CRAFTED_EMAIL}`;
      expect(crafted?.n).toBe(0);
    });
  });

  it("AC-81: with the session gone between the last save and placement, placement takes the guest path and succeeds", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, customerId } = await seeded(tx);
      const token = await add(connection, OPEN);
      const session = signedIn(customerId);
      await fill(connection, token, 1, session);
      await buyer(connection, token, session, CRAFTED_EMAIL);
      const gone: CheckoutAccess = { ...GUEST, providers: [] };
      vi.mocked(customers.upsertGuestCustomer).mockClear();
      const placed = await placeBasket(
        ctx(connection, token, gone, OPEN, 3),
        await total(connection, token),
      );
      if (placed.kind !== "placed") throw new Error(placed.kind);
      const [order] = await tx<{ customer_id: string; email: string }[]>`
        SELECT o.customer_id, c.email_normalised AS email
          FROM "order" o JOIN customer c ON c.id = o.customer_id
         WHERE o.purchase_id = ${placed.purchaseId}`;
      // The draft holds the account's email (saved while signed in); the guest path upserts it,
      // which finds the same customer by address: never another person's.
      expect(customers.upsertGuestCustomer).toHaveBeenCalledTimes(1);
      expect(order?.email).toBe(ACCOUNT_EMAIL);
    });
  });

  it("AC-82: sign-out clears the buyer, every recipient and card, keeps the bouquets, and answers the checkout", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, customerId } = await seeded(tx);
      let token = await add(connection, OPEN);
      token = await add(connection, OPEN, token);
      const session = signedIn(customerId);
      await fill(connection, token, 2, session);
      await buyer(connection, token, session, ACCOUNT_EMAIL);
      const before = await draftOf(connection, token);
      const outcome = await runSignOutFromCheckout(
        ctx(connection, token, GUEST, OPEN, 2),
      );
      expect(outcome).toEqual({
        kind: "redirect",
        location: "/pl/checkout",
        basketCount: 2,
      });
      const after = await draftOf(connection, token);
      expect(after.buyer).toBeNull();
      expect(after.buyerSaved).toBe(false);
      expect(after.lines.map((line) => [line.recipient, line.card])).toEqual([
        [null, null],
        [null, null],
      ]);
      expect(
        after.lines.map((line) => [
          line.sku,
          line.tierKey,
          line.countryIso,
          line.deliveryDate,
          line.addonKeys,
        ]),
      ).toEqual(
        before.lines.map((line) => [
          line.sku,
          line.tierKey,
          line.countryIso,
          line.deliveryDate,
          line.addonKeys,
        ]),
      );
      const screen = await checkoutScreen({
        locale: "pl",
        token,
        connection,
        flags: OPEN,
        now: () => at(3),
        access: GUEST,
      });
      expect(screen.kind === "step" && [screen.step, screen.line]).toEqual([
        "recipient",
        1,
      ]);
    });
  });

  it("AC-83: step 1 lists only the line country's saved recipients; Use fills the five fields; another country's or another customer's id writes nothing", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, customerId } = await seeded(tx);
      const token = await add(connection, OPEN);
      const session = signedIn(customerId);
      const screen = await checkoutScreen({
        locale: "pl",
        token,
        connection,
        flags: OPEN,
        now: () => at(1),
        access: session,
      });
      expect(
        screen.kind === "step" &&
          screen.account?.savedRecipients.map((entry) => entry.id),
      ).toEqual([SAVED_PL.id]);
      const use = (id: string) =>
        runUseSavedRecipient(
          ctx(connection, token, session),
          form({ line: "1", savedRecipientId: id }),
        );
      const before = await snapshot(tx, token);
      expect(location(await use(SAVED_DE.id))).toBe("/pl/checkout");
      expect(location(await use("00000000-0000-4000-8000-0000000000ff"))).toBe(
        "/pl/checkout",
      );
      expect(session.taken).toEqual([]);
      expect(await snapshot(tx, token)).toEqual(before);

      const used = await use(SAVED_PL.id);
      expect(session.taken).toEqual([SAVED_PL.id]);
      if (used.kind !== "render" || used.state.status !== "invalid") {
        throw new Error(JSON.stringify(used));
      }
      expect(used.state.values).toEqual({
        fullName: SAVED_PL.fullName,
        phone: SAVED_PL.phoneE164,
        street: "ul. Marszałkowska 10/5",
        postcode: "00-001",
        city: "Warszawa",
        placeKind: "",
        deliveryNote: "",
        fromSaved: "on",
      });
      expect(await snapshot(tx, token)).toEqual(before);

      // The buyer chooses the place kind and saves: the recipient is stored as from a saved one.
      location(
        await runRecipientStep(
          ctx(connection, token, session),
          form({
            line: "1",
            fullName: SAVED_PL.fullName,
            phone: SAVED_PL.phoneE164,
            street: "ul. Marszałkowska 10/5",
            postcode: "00-001",
            city: "Warszawa",
            placeKind: "home",
            deliveryNote: "",
            deliveryDate: DELIVERY_DATE,
            fromSaved: "on",
            saveForNextTime: "on",
          }),
        ),
      );
      const recipient = (await draftOf(connection, token)).lines[0]?.recipient;
      expect(recipient?.fromSaved).toBe(true);
      expect(recipient?.saveForNextTime).toBeUndefined();

      const signedOut = await checkoutScreen({
        locale: "pl",
        token,
        connection,
        flags: OPEN,
        now: () => at(2),
        access: { ...session, recipients: false },
      });
      expect(signedOut.kind === "step" && signedOut.account).toBeNull();
    });
  });

  it("AC-84: the box is stored only for a signed-in buyer and an allowed place kind; placement saves exactly the ticked lines after commit; a refusal or a fault changes nothing placed", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, customerId } = await seeded(tx);
      let token = await add(connection, OPEN);
      token = await add(connection, OPEN, token);
      token = await add(connection, OPEN, token);
      const results: ("saved" | "limit")[] = ["saved", "limit"];
      const saved: string[] = [];
      const session = signedIn(customerId, {
        saveRecipient: (orderId) => {
          saved.push(orderId);
          const next = results.shift();
          if (next === undefined) throw new Error("injected fault");
          return Promise.resolve(next);
        },
      });
      // Guest ticks are ignored; a hospital is never saved.
      await fill(connection, token, 3, GUEST, OPEN, () => ({
        saveForNextTime: "on",
      }));
      expect(
        (await draftOf(connection, token)).lines.map(
          (line) => line.recipient?.saveForNextTime,
        ),
      ).toEqual([undefined, undefined, undefined]);
      await fill(connection, token, 3, session, OPEN, (line) =>
        line === 2
          ? { saveForNextTime: "on", placeKind: "hospital" }
          : { saveForNextTime: "on" },
      );
      expect(
        (await draftOf(connection, token)).lines.map(
          (line) => line.recipient?.saveForNextTime,
        ),
      ).toEqual([true, undefined, true]);
      await buyer(connection, token, session, ACCOUNT_EMAIL);
      const info = vi.spyOn(logger, "info");
      const placed = await placeBasket(
        ctx(connection, token, session, OPEN, 3),
        await total(connection, token),
      );
      if (placed.kind !== "placed") throw new Error(placed.kind);
      expect(saved).toEqual([placed.orderIds[0], placed.orderIds[2]]);
      const skipped = info.mock.calls.filter(
        (call) => call[1] === "checkout.recipient_save_skipped",
      );
      expect(skipped.map((call) => call[0])).toEqual([
        { purchase_id: placed.purchaseId, position: 3, reason: "limit" },
      ]);
      info.mockRestore();
    });
  });

  it("AC-84: a fault in saveRecipient leaves the purchase placed", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, customerId } = await seeded(tx);
      const token = await add(connection, OPEN);
      const session = signedIn(customerId, {
        saveRecipient: () => Promise.reject(new Error("injected fault")),
      });
      await fill(connection, token, 1, session, OPEN, () => ({
        saveForNextTime: "on",
      }));
      await buyer(connection, token, session, ACCOUNT_EMAIL);
      const placed = await placeBasket(
        ctx(connection, token, session, OPEN, 3),
        await total(connection, token),
      );
      expect(placed.kind).toBe("placed");
    });
  });
});
