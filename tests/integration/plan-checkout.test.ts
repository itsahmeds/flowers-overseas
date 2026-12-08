/**
 * Spec 049's plan checkout against a disposable PG16 and spec 013's fake provider (AC-6, AC-7's
 * server half; T-06, the money and payment halves of T-07; TASK-482). No network and no key: the
 * provider is `FakePaymentProvider` and the Stripe key is a stubbed `sk_test_` placeholder that
 * only the mode decision reads. `subscriptions.open` is mocked on (off in one case).
 *
 * Every plan starts at the plan page's Continue (`startCheckout` with `kind: 'subscription'`),
 * runs spec 010's four steps, and is paid through `runPay`: `subscriptionService.create` then
 * the Stripe step's `confirmPlan`, whose intent is for `subscription.total_minor`.
 *
 *  - **Money:** step 4's total, `planPriceProjection()`'s total, `subscription.total_minor`, the
 *    sum of the deliveries and the intent's amount are one number; step 4's dates are the plan's.
 *  - **No add-on row (AC-7):** step 2 offers none and refuses a posted add-on.
 *  - **A replayed webhook:** the same signed `payment_intent.succeeded` twice, then the return
 *    route: one `subscription.paid`, and the buyer lands on the plan's page.
 *  - **A declined card:** our message key, the plan still `pending_payment`, and "Pay" again
 *    resumes the same intent.
 *  - **Two tabs:** "Pay" from two tabs of one draft makes one plan and one payment.
 *  - **AC-6:** a first date that lapses before "Pay" reopens step 1 with the reason; no plan.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { FX_SNAPSHOT_AS_OF } from "../../src/config/catalogue/fx.data.ts";
import { CHECKOUT_SAMPLES } from "../../src/config/checkout-samples.ts";
import { PAYMENT_METHODS } from "../../src/config/payment-methods.ts";
import { PLAN_PRODUCT_SKU, type PlanLength } from "@/config/plans";
import { planOpen } from "@/lib/plan-open";
import { listTiers, planPriceProjection } from "@/modules/catalog";
import {
  type CheckoutFlagReader,
  type DraftConnection,
  type StepOutcome,
  checkoutScreen,
  draftTokenFromCookieHeader,
  loadDraft,
  paymentReturnLocation,
  planCalendar,
  runBuyerStep,
  runCardStep,
  runPay,
  runPaymentDeclined,
  runRecipientStep,
  startCheckout,
  stepPath,
} from "@/modules/checkout";
import { type OrderExecutor } from "@/modules/orders";
import { FakePaymentProvider } from "@/modules/payments/fake";
import type { PaymentTransaction } from "@/modules/payments/lifecycle";
import type { MethodSources } from "@/modules/payments/methods";
import { registerStripePaymentSteps } from "@/modules/payments/pay-step";
import type { CreateIntentInput } from "@/modules/payments/provider";
import {
  ingestWebhook,
  processWebhook,
  type ProcessDeps,
} from "@/modules/payments/webhooks";
import { ensurePlanCheckout } from "@/modules/subscriptions";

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

vi.mock("@/lib/plan-open", () => ({
  planOpen: vi.fn(() => Promise.resolve(true)),
}));

const server = await probeLocalServer();

const T0 = new Date(`${FX_SNAPSHOT_AS_OF}T09:00:00.000Z`);
const at = (minutes: number): Date => new Date(T0.getTime() + minutes * 60_000);
const DAY = 24 * 60;
const LOCALE = "pl";
const DELIVERIES: PlanLength = 3;
const OPEN: CheckoutFlagReader = () => Promise.resolve(true);
const SAMPLE = CHECKOUT_SAMPLES.PL;

const [TIER] = await listTiers(PLAN_PRODUCT_SKU);
if (TIER === undefined) throw new Error("the plan product needs a tier");
const PRICE = await planPriceProjection(
  PLAN_PRODUCT_SKU,
  "PL",
  TIER.tierKey,
  LOCALE,
  DELIVERIES,
);
/** The first date a 3-delivery plan may start on at T0. */
const FIRST_DATE =
  (await planCalendar("PL", DELIVERIES, T0)).find((day) => day.selectable)
    ?.date ?? "";

const METHODS_ON: MethodSources = {
  enabledFlags: new Set(["payments.method.card"]),
  registry: PAYMENT_METHODS.map((method) => ({
    ...method,
    available: method.id !== "blik",
    ...(method.id === "blik" ? {} : { processor: "stripe" as const }),
  })),
};

/** The fake, recording every `createIntent` input. */
class RecordingFake extends FakePaymentProvider {
  readonly inputs: CreateIntentInput[] = [];
  override createIntent(input: CreateIntentInput) {
    this.inputs.push(input);
    return super.createIntent(input);
  }
}

/** The step's lifecycle on the test's own transaction (one connection, rolled back after). */
let current: { provider: RecordingFake; executor: OrderExecutor } | null = null;
const transaction = (<T>(fn: (executor: OrderExecutor) => Promise<T>) => {
  if (current === null) throw new Error("no transaction");
  return fn(current.executor);
}) as PaymentTransaction;
registerStripePaymentSteps({
  routingReady: () => true,
  deps: {
    provider: () => {
      if (current === null) throw new Error("no provider");
      return current.provider;
    },
    publishableKey: "pk_test_fixture",
    methodSources: () => Promise.resolve(METHODS_ON),
    lifecycle: { transaction, now: () => at(2), alert: () => undefined },
  },
});
ensurePlanCheckout();

let db: ScratchDatabase | undefined;

beforeAll(async () => {
  if (server.url !== undefined) {
    db = await scratchDatabase(server.url, "plan_checkout");
  }
}, 180_000);

afterAll(async () => {
  await db?.drop();
});

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.append(key, value);
  return data;
}

function ctx(connection: DraftConnection, token: string, now: Date = at(2)) {
  return { locale: LOCALE, token, connection, flags: OPEN, now: () => now };
}

function location(outcome: StepOutcome): string {
  if (outcome.kind !== "redirect") {
    throw new Error(`expected a redirect, got ${JSON.stringify(outcome)}`);
  }
  return outcome.location;
}

/** The plan page's Continue. */
async function continueFromPlanPage(
  connection: DraftConnection,
): Promise<Response> {
  return startCheckout(
    new Request("http://flowersoverseas.test/api/checkout/start", {
      method: "POST",
      headers: {
        host: "flowersoverseas.test",
        origin: "http://flowersoverseas.test",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        locale: LOCALE,
        countryIso: "PL",
        sku: PLAN_PRODUCT_SKU,
        kind: "subscription",
        expectedCurrency: PRICE.currency,
        expectedTotalMinor: String(PRICE.totalMinor),
        tierKey: TIER?.tierKey ?? "",
        deliveries: String(DELIVERIES),
        date: FIRST_DATE,
      }).toString(),
    }),
    { now: () => at(1), connection, flags: OPEN },
  );
}

describe.skipIf(server.url === undefined)(
  `the plan checkout (${server.reason})`,
  () => {
    const sql = (): Sql => {
      if (db === undefined) throw new Error("no scratch database");
      return db.sql;
    };

    beforeAll(() => {
      vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_placeholder");
      vi.stubEnv(
        "SIGNED_LINK_SECRET",
        "plan-checkout-fixture-secret-0123456789abcdef",
      );
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://flowersoverseas.test");
    });
    afterAll(() => {
      vi.unstubAllEnvs();
    });

    /** PL with one demo florist and the plan product, as the `system` context. */
    async function seeded(tx: Tx): Promise<DraftConnection> {
      const plId = await country(tx, "PL");
      await tx`UPDATE country SET supply_model = 'principal' WHERE iso2 = 'PL'`;
      await tx`
        INSERT INTO product (sku, product_type, primary_flower, colour_primary, style, price_tier,
                             substitution_class, freshness_days)
        VALUES (${PLAN_PRODUCT_SKU}, 'bouquet', 'mixed', 'mixed', 'seasonal', 'classic',
                'main_flower', 5)
        ON CONFLICT DO NOTHING`;
      await partner(tx, plId, "demo");
      await asApp(tx, { role: "system" });
      return { executor: runnerOf(tx) };
    }

    /** A subscription draft with its four steps saved; its token and the fake. */
    async function planDraft(tx: Tx): Promise<{
      connection: DraftConnection;
      token: string;
      fake: RecordingFake;
    }> {
      const connection = await seeded(tx);
      const fake = new RecordingFake({ now: () => at(2) });
      current = { provider: fake, executor: runnerOf(tx) };
      const started = await continueFromPlanPage(connection);
      expect(started.headers.get("location")).toBe(`/${LOCALE}/checkout`);
      const token = draftTokenFromCookieHeader(
        started.headers
          .getSetCookie()
          .find((cookie) => cookie.startsWith("fo_checkout=")),
      );
      if (token === null) throw new Error("no plan draft");
      location(
        await runRecipientStep(
          ctx(connection, token),
          form({
            line: "1",
            ...SAMPLE.recipient.fields,
            placeKind: SAMPLE.recipient.placeKind,
            deliveryNote: "",
            deliveryDate: FIRST_DATE,
          }),
        ),
      );
      location(
        await runCardStep(
          ctx(connection, token),
          form({ line: "1", cardMessage: "Sto lat, Mamo", signAs: "Ania" }),
        ),
      );
      location(
        await runBuyerStep(
          ctx(connection, token),
          form({
            email: SAMPLE.buyer.email,
            buyerName: SAMPLE.buyer.buyerName,
            buyerPhone: "",
            residenceCountry: SAMPLE.buyer.residenceCountry,
          }),
        ),
      );
      return { connection, token, fake };
    }

    async function review(
      connection: DraftConnection,
      token: string,
      now: Date = at(2),
    ) {
      const screen = await checkoutScreen({
        locale: LOCALE,
        token,
        step: "review",
        connection,
        flags: OPEN,
        now: () => now,
      });
      if (screen.kind !== "step") throw new Error(`screen ${screen.kind}`);
      return screen;
    }

    function payForm(total: { amountMinor: number; currency: string }) {
      return form({
        seenTotalMinor: String(total.amountMinor),
        seenCurrency: total.currency,
      });
    }

    async function planRows(tx: Tx) {
      return tx<
        {
          id: string;
          status: string;
          total_minor: string;
          currency_code: string;
          delivered: string;
          dates: string[];
          payments: number;
        }[]
      >`
        SELECT s.id, s.status, s.total_minor::text, s.currency_code,
               (SELECT sum(amount_minor) FROM subscription_delivery
                 WHERE subscription_id = s.id)::text AS delivered,
               (SELECT array_agg(scheduled_date::text ORDER BY seq) FROM subscription_delivery
                 WHERE subscription_id = s.id) AS dates,
               (SELECT count(*)::int FROM payment WHERE subscription_id = s.id) AS payments
          FROM subscription s`;
    }

    it("charges exactly the plan price shown: step 4, planPriceProjection, the plan, its deliveries and the intent", async () => {
      await rolledBack(sql(), async (tx) => {
        const { connection, token, fake } = await planDraft(tx);
        const screen = await review(connection, token);
        expect(screen.step).toBe("review");
        expect(screen.total).toEqual({
          amountMinor: PRICE.totalMinor,
          currency: PRICE.currency,
        });
        expect(screen.plan?.price.totalMinor).toBe(
          PRICE.perDeliveryMinor * DELIVERIES,
        );
        expect(screen.plan?.dates).toHaveLength(DELIVERIES);
        expect(screen.plan?.dates[0]).toBe(FIRST_DATE);

        const outcome = await runPay(
          ctx(connection, token),
          payForm(screen.total ?? { amountMinor: 0, currency: "" }),
        );
        expect(outcome.kind).toBe("confirm");
        const [plan] = await planRows(tx);
        expect(plan?.status).toBe("pending_payment");
        expect(Number(plan?.total_minor)).toBe(PRICE.totalMinor);
        expect(Number(plan?.delivered)).toBe(PRICE.totalMinor);
        expect(plan?.dates).toEqual(screen.plan?.dates);
        const [input] = fake.inputs;
        expect(input?.amount).toEqual({
          amountMinor: PRICE.totalMinor,
          currency: PRICE.currency,
        });
        expect(input?.captureMethod).toBe("automatic");
        expect(input?.metadata.subject).toBe("subscription");
        expect(input?.metadata.subscriptionId).toBe(plan?.id);
      });
    });

    it("AC-7: step 2 of a plan offers no add-on and refuses one posted", async () => {
      await rolledBack(sql(), async (tx) => {
        const { connection, token } = await planDraft(tx);
        const screen = await checkoutScreen({
          locale: LOCALE,
          token,
          step: "card",
          connection,
          flags: OPEN,
          now: () => at(2),
        });
        expect(screen.kind === "step" && screen.addons).toEqual([]);
        const posted = await runCardStep(
          ctx(connection, token),
          form({
            line: "1",
            cardMessage: "Sto lat",
            signAs: "Ania",
            addonKeys: "chocolates",
          }),
        );
        expect(posted.kind).toBe("render");
        const lookup = await loadDraft(token, at(2), connection);
        expect(
          lookup.status === "active" && lookup.draft.lines[0]?.addonKeys,
        ).toEqual([]);
      });
    });

    it("a replayed captured webhook pays the plan once, and the return route opens the plan's page", async () => {
      await rolledBack(sql(), async (tx) => {
        const { connection, token, fake } = await planDraft(tx);
        const total = (await review(connection, token)).total;
        const paid = await runPay(
          ctx(connection, token),
          payForm(total ?? { amountMinor: 0, currency: "" }),
        );
        expect(paid.kind).toBe("confirm");
        const [payment] = await tx<{ id: string; provider_ref: string }[]>`
          SELECT id, provider_ref FROM payment WHERE subscription_id IS NOT NULL`;
        const ref = payment?.provider_ref ?? "";
        await fake.simulateSuccess(ref);
        // One signed event, delivered twice: Stripe's retry of the same webhook.
        const rawBody = fake.eventBodyOf(
          await fake.simulateEvent("payment_intent.succeeded", ref, at(3)),
        );
        const deliver = async (): Promise<void> => {
          const enqueued: string[] = [];
          const ingested = await ingestWebhook(
            rawBody,
            fake.sign(rawBody, at(3)).headers,
            {
              provider: fake,
              livemode: false,
              transaction,
              now: () => at(3),
              enqueue: (inboxId) => {
                enqueued.push(inboxId);
                return Promise.resolve();
              },
            },
          );
          expect(ingested.status).toBe(200);
          const process: ProcessDeps = {
            provider: fake,
            transaction,
            now: () => at(3),
            alert: () => undefined,
            lifecycle: {
              transaction,
              now: () => at(3),
              methodSources: () => Promise.resolve(METHODS_ON),
            },
          };
          for (const inboxId of enqueued) {
            await processWebhook(inboxId, process);
          }
        };
        await deliver();
        await deliver();

        const returned = await paymentReturnLocation(ctx(connection, token));
        expect(returned).toMatch(
          new RegExp(
            `^https://flowersoverseas\\.test/${LOCALE}/plan/[^/]+$`,
            "u",
          ),
        );
        const [plan] = await planRows(tx);
        expect(plan?.status).toBe("active");
        expect(plan?.payments).toBe(1);
        const events = await tx<{ type: string }[]>`
          SELECT type FROM subscription_event WHERE type = 'subscription.paid'`;
        expect(events).toHaveLength(1);
        const [captured] = await tx<{ amount_captured_minor: string }[]>`
          SELECT amount_captured_minor::text FROM payment WHERE id = ${payment?.id ?? ""}`;
        expect(Number(captured?.amount_captured_minor)).toBe(PRICE.totalMinor);
        const after = await checkoutScreen({
          locale: LOCALE,
          token,
          connection,
          flags: OPEN,
          now: () => at(4),
        });
        expect(after).toEqual({ kind: "plan_paid", location: returned });
      });
    });

    it("a declined card: our message, the plan still unpaid, and Pay again resumes the same intent", async () => {
      await rolledBack(sql(), async (tx) => {
        const { connection, token, fake } = await planDraft(tx);
        const total = (await review(connection, token)).total;
        const first = await runPay(
          ctx(connection, token),
          payForm(total ?? { amountMinor: 0, currency: "" }),
        );
        if (first.kind !== "confirm") throw new Error(first.kind);
        const [payment] = await tx<{ provider_ref: string }[]>`
          SELECT provider_ref FROM payment WHERE subscription_id IS NOT NULL`;
        await fake.simulateDecline(
          payment?.provider_ref ?? "",
          "card_declined",
        );

        expect(await runPaymentDeclined(ctx(connection, token))).toEqual({
          kind: "error",
          messageKey: "payments.error.cardDeclined",
        });
        const [plan] = await planRows(tx);
        expect(plan?.status).toBe("pending_payment");
        const [attempts] = await tx<{ attempts: number }[]>`
          SELECT attempts FROM payment WHERE subscription_id IS NOT NULL`;
        expect(attempts?.attempts).toBe(1);
        expect((await review(connection, token)).step).toBe("review");

        const again = await runPay(
          ctx(connection, token),
          payForm(total ?? { amountMinor: 0, currency: "" }),
        );
        expect(again).toEqual(first);
        expect((await planRows(tx))[0]?.payments).toBe(1);
      });
    });

    it("two tabs paying the same plan draft make one plan and one payment", async () => {
      await rolledBack(sql(), async (tx) => {
        const { connection, token } = await planDraft(tx);
        const total = (await review(connection, token)).total;
        const pay = () =>
          runPay(
            ctx(connection, token),
            payForm(total ?? { amountMinor: 0, currency: "" }),
          );
        const tabA = await pay();
        const tabB = await pay();
        expect(tabA.kind).toBe("confirm");
        expect(tabB).toEqual(tabA);
        const plans = await planRows(tx);
        expect(plans).toHaveLength(1);
        expect(plans[0]?.payments).toBe(1);
      });
    });

    it("AC-6: a first date that lapses before Pay reopens step 1 with the reason and places nothing", async () => {
      await rolledBack(sql(), async (tx) => {
        const { connection, token, fake } = await planDraft(tx);
        const total = (await review(connection, token)).total;
        // The day before the first date: it is now less than 2 days ahead.
        const later = new Date(
          new Date(`${FIRST_DATE}T09:00:00.000Z`).getTime() - DAY * 60_000,
        );
        const screen = await review(connection, token, later);
        expect(screen.lines[0]?.availability).toEqual({
          status: "date_gone",
          next: expect.any(String) as unknown,
          reasonKey: "plan.firstDate.tooSoon",
        });
        const outcome = await runPay(
          ctx(connection, token, later),
          payForm(total ?? { amountMinor: 0, currency: "" }),
        );
        expect(outcome).toEqual({
          kind: "redirect",
          location: stepPath(LOCALE, "recipient"),
        });
        expect(await planRows(tx)).toHaveLength(0);
        expect(fake.inputs).toHaveLength(0);
      });
    });

    it("with subscriptions.open off, Continue goes back to the plan page and writes nothing", async () => {
      await rolledBack(sql(), async (tx) => {
        const connection = await seeded(tx);
        vi.mocked(planOpen).mockResolvedValueOnce(false);
        const response = await continueFromPlanPage(connection);
        expect(response.status).toBe(303);
        expect(response.headers.get("location")).toMatch(
          new RegExp(`^/${LOCALE}/`, "u"),
        );
        expect(response.headers.get("location")).not.toBe(
          `/${LOCALE}/checkout`,
        );
        expect(response.headers.getSetCookie()).toEqual([]);
        const [drafts] = await tx<{ n: number }[]>`
          SELECT count(*)::int AS n FROM checkout_draft`;
        expect(drafts?.n).toBe(0);
      });
    });
  },
);
