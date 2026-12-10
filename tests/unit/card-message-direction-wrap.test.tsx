/**
 * The buyer's card message keeps its own direction and wraps inside its box (TASK-586, sweep
 * findings SITE-4 and SITE-5; spec 003 RTL and long-text handling, spec 004 §14 A21 clause 5,
 * spec 010 review step, spec 018 order detail).
 *
 *  - SITE-4: the product page's card `<textarea>` carries `dir="auto"`, as checkout's does, so
 *    Arabic or Hebrew typed on an LTR page is laid out right to left; the account order page's
 *    card value carries `dir="auto"` too.
 *  - SITE-5: the element that holds the message on the review step (one bouquet and a plan), and
 *    the account order page's card value, carry `[overflow-wrap:anywhere]`, so 200 graphemes with
 *    no break opportunity wrap inside the `minmax(0,1fr)` cell instead of running past it. The
 *    review step's recipient value (name and address) shares the row and carries it as well.
 *
 * TASK-610 (sweep finding SITE-4b; specs 010, 011, 012) carries the same two guards to the
 * remaining surfaces that show the buyer's words:
 *  - the checkout summary panel's card line wraps anywhere on its own, as the panel's product
 *    name already does (AC-37), instead of relying on the checkout `<main>` around it;
 *  - the florist printout's card block is `dir="auto"` and wraps anywhere (the florist copies it
 *    onto the card), and the recipient's name and address cells wrap anywhere;
 *  - the admin order page's card value is `dir="auto"` (its value cell already wraps);
 *  - the account order page's recipient value (name and address) wraps anywhere.
 *
 * Each case renders the surface's own view as server HTML and reads the one element that holds
 * the message, found by the message's text.
 */
import { NextIntlClientProvider, createTranslator } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

import { IntegerMoneySchema } from "../../src/modules/catalog";
import type { ScreenLine, StepScreen } from "../../src/modules/checkout";
import { MoneySchema, loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import type { AdminOrderDetail } from "../../src/modules/orders/queries.ts";
import {
  CardMessage,
  RecipientBlock,
} from "../../src/modules/partners/ui/inbox/parts.tsx";
import { OrderSummaryPanel } from "../../src/modules/ui/checkout/OrderSummaryPanel.tsx";
import { CardMessageField } from "../../src/modules/ui/product/CardMessageField.tsx";
import { renderServerMarkup } from "./support/render-server.ts";

vi.mock("server-only", () => ({}));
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
vi.mock("next/headers", () => ({
  cookies: vi.fn(() => Promise.resolve({ get: () => undefined })),
  headers: () => Promise.resolve(new Headers()),
}));
vi.mock("../../src/app/[locale]/(account)/account/provider-actions", () => ({
  startProviderSignIn: vi.fn(),
}));
// A plain renderer given a function action adds a client replay script; the stand-in is a URL.
vi.mock(
  "../../src/app/[locale]/(account)/account/orders/[reference]/actions",
  () => ({
    cancelFromAccountAction: "/server-action-stand-in",
    saveRecipientFromAccountAction: "/server-action-stand-in",
  }),
);

// The admin order page (TASK-610): a signed-in admin, and every database read it makes replaced,
// as `admin-orders.test.tsx` does (no database in the unit project).
const admin = vi.hoisted(() => ({ detail: null as AdminOrderDetail | null }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: () => undefined, replace: () => undefined }),
}));
vi.mock("@/modules/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/admin")>();
  const session = () =>
    Promise.resolve({
      userId: "11111111-1111-4111-8111-111111111111",
      displayName: "Admin Test",
      roles: ["admin" as const],
      timeZone: "Europe/Warsaw",
    });
  return {
    ...actual,
    requireAdminPage: (
      permission?: Parameters<typeof actual.requireAdminPage>[0],
    ) => actual.requireAdminPage(permission, { session }),
    requirePermission: (
      permission: Parameters<typeof actual.requirePermission>[0],
    ) => actual.requirePermission(permission, { session }),
    adminRequestId: () => Promise.resolve("request-1"),
    orderRefunds: () => Promise.resolve(null),
    orderActionHistory: () => Promise.resolve(null),
    logAdminRead: () => Promise.resolve(),
  };
});
vi.mock("@/modules/admin/order-actions/resend", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/modules/admin/order-actions/resend")
  >()),
  orderEmails: () => Promise.resolve(null),
}));
vi.mock("@/modules/admin/finance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/admin/finance")>()),
  readFinance: () => Promise.resolve(null),
}));
vi.mock("@/modules/risk", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/risk")>()),
  adminRiskTransaction: () => () =>
    Promise.resolve({ assessment: null, review: null }),
}));
vi.mock("@/modules/orders/routing/jobs", () => ({
  rerouteCandidates: () => Promise.resolve([]),
  noPartnerGrace: () => Promise.resolve(null),
  manualReroute: () => Promise.reject(new Error("not in this suite")),
}));
vi.mock("@/modules/orders", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/orders")>()),
  orderDetail: (id: string) =>
    Promise.resolve(admin.detail?.orderId === id ? admin.detail : null),
  // The Actions card's refund base (no payment in this fixture).
  linePaidAmounts: () => Promise.resolve([]),
}));
// The checkout's views read the public env at import time.
vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.flowersoverseas.com");

const { CheckoutStepPage } =
  await import("../../src/app/[locale]/(checkout)/_views/CheckoutView.tsx");
const { OrderDetailView } =
  await import("../../src/app/[locale]/(account)/account/orders/[reference]/OrderDetailView.tsx");
const { accountOrderDetailFixture } =
  await import("../../src/app/(dev)/dev/components/spec-018/fixtures.ts");
const { default: AdminOrderPage } =
  await import("../../src/app/admin/(signed-in)/orders/[id]/page.tsx");

/** 200 graphemes with no break opportunity: a long URL-like run. */
const UNBROKEN = "a".repeat(200);
/** 200 graphemes, each a ZWJ family emoji (7 code points), with no break opportunity between. */
const ZWJ = "\u{1F468}‍\u{1F469}‍\u{1F467}‍\u{1F466}".repeat(200);
/** Arabic, "happy birthday, mother!" */
const ARABIC = "عيد ميلاد سعيد يا أمي!";
/** Hebrew, "happy birthday!" */
const HEBREW = "יום הולדת שמח!";
const MESSAGES = [UNBROKEN, ZWJ, ARABIC, HEBREW] as const;

/** The opening tag of the innermost element whose text starts with `text`. */
function holder(html: string, text: string): string {
  const at = html.indexOf(`>${text}`);
  expect(at, "the message is rendered").toBeGreaterThan(0);
  const open = html.lastIndexOf("<", at);
  return html.slice(open, at + 1);
}

/** The opening tag of the nearest `<tag>` that opens before `text`. */
function enclosing(html: string, text: string, tag: string): string {
  const at = html.indexOf(text);
  expect(at, "the text is rendered").toBeGreaterThan(0);
  const open = html.lastIndexOf(`<${tag}`, at);
  expect(open, `a <${tag}> holds the text`).toBeGreaterThanOrEqual(0);
  return html.slice(open, html.indexOf(">", open) + 1);
}

const WRAP = /\sclass="[^"]*\[overflow-wrap:anywhere\][^"]*"/u;
const AUTO = /\sdir="auto"/u;

describe("SITE-4: the product page card field", () => {
  it('is a <textarea> with dir="auto", as checkout\'s card field is', () => {
    const html = renderToStaticMarkup(
      <CardMessageField
        id="pdp-card-message"
        labelledBy="pdp-card-legend"
        limit="200"
        max={200}
      />,
    );
    const textarea = /<textarea\b[^>]*>/u.exec(html)?.[0] ?? "";
    expect(textarea).toMatch(/^<textarea\b/u);
    expect(textarea).toMatch(AUTO);
  });
});

/* -------------------------------------------------------------------------- */
/* The review step                                                              */
/* -------------------------------------------------------------------------- */

const eur = (amountMinor: number) =>
  IntegerMoneySchema.parse({ amountMinor, currency: "EUR" });

const RECIPIENT_NAME = "Maria".repeat(40);
const STREET = `ul.${"Przykladowa".repeat(18)}`;

function line(cardMessage: string): ScreenLine {
  const amount = eur(15000);
  return {
    position: 1,
    sku: "FO-BQ-001",
    productName: "Amber Hour",
    tier: null,
    countryIso: "PL",
    deliveryDate: "2026-11-10",
    addonKeys: [],
    amount,
    availability: { status: "ok" },
    totals: {
      lines: [
        {
          kind: "product",
          sku: "FO-BQ-001",
          tierKey: "classic",
          amount,
          vatRateBp: 800,
          dateSurcharge: null,
        },
      ],
      total: amount,
      vat: [{ rateBp: 800, vatMinor: 1111, currency: "EUR" }],
      base: amount,
      ratePpm: null,
    },
    recipient: {
      fullName: RECIPIENT_NAME,
      phone: { e164: "+48555019283", national: "555 019 283", nonLocal: false },
      address: { street: STREET, postcode: "30-001", city: "Kraków" },
      placeKind: "home",
      deliveryNote: "",
    },
    card: { cardMessage, signAs: "Anna" },
    stepsCompleted: 3,
  } as unknown as ScreenLine;
}

/** Step 4 in `demo` (no payment area), one bouquet or a four-delivery plan. */
function review(cardMessage: string, plan: boolean): StepScreen {
  const own = line(cardMessage);
  return {
    kind: "step",
    step: "review",
    line: 1,
    mode: "demo",
    locale: "en",
    lines: [own],
    total: own.amount,
    notice: null,
    buyer: null,
    reachable: { step: "review", line: 1 },
    reviewReachable: true,
    address: null,
    calendar: [],
    addons: [],
    productPath: null,
    discount: null,
    discountLost: null,
    discountControl: null,
    reductions: null,
    account: null,
    dateTotals: null,
    ...(plan
      ? {
          plan: {
            deliveries: 4,
            dates: ["2026-11-10", "2026-12-10", "2027-01-10", "2027-02-10"],
            price: {
              perDeliveryMinor: 15000,
              totalMinor: 60000,
              currency: "EUR",
              vatPerDelivery: [{ rateBp: 800, vatMinor: 1111 }],
            },
          },
        }
      : {}),
  } as unknown as StepScreen;
}

async function reviewHtml(cardMessage: string, plan: boolean): Promise<string> {
  const { prelude } = await prerender(
    await CheckoutStepPage({
      screen: review(cardMessage, plan),
      action: () => Promise.resolve(),
    }),
  );
  const html = await new Response(prelude).text();
  // From the review list on: the summary panel beside it draws the card again, out of scope here.
  const at = html.indexOf(plan ? "data-fo-plan-review" : 'data-fo-review=""');
  expect(at, "the review list is rendered").toBeGreaterThan(0);
  return html.slice(at);
}

describe("SITE-5: the review step", () => {
  for (const plan of [false, true]) {
    const kind = plan ? "a plan" : "one bouquet";

    it(`wraps the card message anywhere and isolates its direction (${kind})`, async () => {
      for (const message of MESSAGES) {
        const tag = holder(await reviewHtml(message, plan), message);
        expect(tag, message.slice(0, 12)).toMatch(/^<bdi\b/u);
        expect(tag, message.slice(0, 12)).toMatch(WRAP);
        expect(tag, message.slice(0, 12)).toMatch(AUTO);
      }
    });

    it(`wraps the recipient's name and address anywhere (${kind})`, async () => {
      const html = await reviewHtml(UNBROKEN, plan);
      const at = html.indexOf(`<bdi>${RECIPIENT_NAME}`);
      expect(at, "the name is rendered").toBeGreaterThan(0);
      const dd = html.slice(html.lastIndexOf("<dd", at), at);
      expect(dd).toMatch(/^<dd\b[^>]*>$/u);
      expect(dd).toMatch(WRAP);
      // The address sits in the same value cell.
      expect(html.slice(at, html.indexOf("</dd>", at))).toContain(STREET);
    });
  }
});

/* -------------------------------------------------------------------------- */
/* The account order page                                                       */
/* -------------------------------------------------------------------------- */

async function detailHtml(cardMessage: string): Promise<string> {
  const detail = accountOrderDetailFixture("en");
  if (detail.recipient.kind !== "shown") throw new Error("fixture: shown");
  const { prelude } = await prerender(
    await OrderDetailView({
      locale: "en",
      detail: { ...detail, recipient: { ...detail.recipient, cardMessage } },
      cancelState: null,
    }),
  );
  return new Response(prelude).text();
}

describe("SITE-4 and SITE-5: the account order page's card value", () => {
  it('is dir="auto" and wraps anywhere, for each message', async () => {
    for (const message of MESSAGES) {
      const tag = holder(await detailHtml(message), message);
      expect(tag, message.slice(0, 12)).toMatch(/^<dd\b/u);
      expect(tag, message.slice(0, 12)).toMatch(WRAP);
      expect(tag, message.slice(0, 12)).toMatch(AUTO);
    }
  });
});

/* -------------------------------------------------------------------------- */
/* TASK-610, SITE-4b: the remaining surfaces                                    */
/* -------------------------------------------------------------------------- */

describe("SITE-4b: the checkout summary panel's card line", () => {
  it("wraps anywhere on its own, for each message", () => {
    for (const message of MESSAGES) {
      const html = renderToStaticMarkup(
        <OrderSummaryPanel
          card={{ message, signature: "Anna" }}
          includedLabel="included"
          item={{ name: "Amber Hour", details: [] }}
          lines={[]}
          locale="en"
          title="Your order"
          total={MoneySchema.parse({ amountMinor: 15000, currency: "EUR" })}
          totalLabel="You pay"
        />,
      );
      expect(holder(html, message), message.slice(0, 12)).toMatch(/^<bdi\b/u);
      expect(
        enclosing(html, `<bdi>${message}`, "p"),
        message.slice(0, 12),
      ).toMatch(WRAP);
    }
  });
});

function florist(node: ReactElement): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale="en"
      messages={loadMessages("en", [...MESSAGE_NAMESPACES])}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

describe("SITE-4b: the florist printout", () => {
  it('prints the card in a block that is dir="auto" and wraps anywhere, for each message', () => {
    for (const message of MESSAGES) {
      const html = florist(<CardMessage message={message} />);
      expect(holder(html, message), message.slice(0, 12)).toMatch(/^<bdi\b/u);
      const block = enclosing(html, `<bdi>${message}`, "blockquote");
      expect(block, message.slice(0, 12)).toMatch(WRAP);
      expect(block, message.slice(0, 12)).toMatch(AUTO);
    }
  });

  it("wraps the recipient's name and address anywhere", () => {
    const html = florist(
      <RecipientBlock
        recipient={{
          fullName: RECIPIENT_NAME,
          phoneE164: "+48555019283",
          addressLines: [STREET, "30-001 Kraków"],
        }}
      />,
    );
    expect(enclosing(html, `<bdi>${RECIPIENT_NAME}`, "dd")).toMatch(WRAP);
    expect(enclosing(html, `<bdi class="block">${STREET}`, "dd")).toMatch(WRAP);
  });
});

const ADMIN_ORDER_ID = "0b7e1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d";

function adminDetail(cardMessage: string): AdminOrderDetail {
  return {
    orderId: ADMIN_ORDER_ID,
    reference: "FO-3HNP-A4TV",
    mode: "demo",
    status: "in_production",
    buyerStatus: "being_made",
    placedAt: "2026-10-05T08:05:02.000Z",
    deliveryDate: "2026-10-07",
    deliveryWindow: null,
    destination: { iso2: "PL", name: "Poland", timeZone: "Europe/Warsaw" },
    cityName: "Kraków",
    totalMinor: 22_900,
    currency: "PLN",
    vatBreakdown: [
      { rateBp: 800, netMinor: 21_204, vatMinor: 1_696, grossMinor: 22_900 },
    ],
    lines: [
      {
        lineId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        kind: "product",
        name: "Amber Hour",
        tierKey: "stems_18",
        qty: 1,
        unitRetailMinor: 22_900,
        amountMinor: 22_900,
        vatRateBp: 800,
      },
    ],
    recipient: {
      fullName: RECIPIENT_NAME,
      phoneE164: "+48555019283",
      addressLines: [STREET],
      postcode: "30-001",
      city: "Kraków",
      placeKind: "home",
      cardMessage,
    },
    events: [],
    assignments: [],
    payments: [],
  };
}

describe("SITE-4b: the admin order page's card value", () => {
  it('is dir="auto" inside a value cell that wraps anywhere, for each message', async () => {
    for (const message of MESSAGES) {
      admin.detail = adminDetail(message);
      const html = await renderServerMarkup(
        await AdminOrderPage({
          params: Promise.resolve({ id: ADMIN_ORDER_ID }),
          searchParams: Promise.resolve({}),
        }),
      );
      const tag = holder(html, message);
      expect(tag, message.slice(0, 12)).toMatch(/^<span\b/u);
      expect(tag, message.slice(0, 12)).toMatch(AUTO);
      expect(
        enclosing(html, tag + message, "dd"),
        message.slice(0, 12),
      ).toMatch(WRAP);
    }
  });
});

describe("SITE-4b: the account order page's recipient value", () => {
  it("wraps the name and address anywhere", async () => {
    const detail = accountOrderDetailFixture("en");
    if (detail.recipient.kind !== "shown") throw new Error("fixture: shown");
    const { prelude } = await prerender(
      await OrderDetailView({
        locale: "en",
        detail: {
          ...detail,
          recipient: {
            ...detail.recipient,
            fullName: RECIPIENT_NAME,
            addressLines: [STREET],
          },
        },
        cancelState: null,
      }),
    );
    const html = await new Response(prelude).text();
    const at = html.indexOf(`<b>${RECIPIENT_NAME}</b>`);
    expect(at, "the name is rendered").toBeGreaterThan(0);
    const dd = html.slice(html.lastIndexOf("<dd", at), at);
    expect(dd).toMatch(/^<dd\b[^>]*>$/u);
    expect(dd).toMatch(WRAP);
    // The address sits in the same value cell.
    expect(html.slice(at, html.indexOf("</dd>", at))).toContain(STREET);
  });
});
