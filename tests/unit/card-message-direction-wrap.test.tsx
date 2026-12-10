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
 * Each case renders the surface's own view as server HTML and reads the one element that holds
 * the message, found by the message's text.
 */
import { createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

import { IntegerMoneySchema } from "../../src/modules/catalog";
import type { ScreenLine, StepScreen } from "../../src/modules/checkout";
import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import { CardMessageField } from "../../src/modules/ui/product/CardMessageField.tsx";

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
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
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
// The checkout's views read the public env at import time.
vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.flowersoverseas.com");

const { CheckoutStepPage } =
  await import("../../src/app/[locale]/(checkout)/_views/CheckoutView.tsx");
const { OrderDetailView } =
  await import("../../src/app/[locale]/(account)/account/orders/[reference]/OrderDetailView.tsx");
const { accountOrderDetailFixture } =
  await import("../../src/app/(dev)/dev/components/spec-018/fixtures.ts");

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
