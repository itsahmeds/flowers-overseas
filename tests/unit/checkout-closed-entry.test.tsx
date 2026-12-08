/**
 * A closed checkout says so (spec 010 AC-3, T-03 unit half; TASK-531, QA-05). With a country's
 * `checkout.open` off and no open basket, "Add to basket" and "Try a demo order" used to answer
 * 303 straight back to the product page, so the press did nothing a buyer could see. The start
 * route now answers 303 to the checkout's closed state, which names the country, says ordering
 * opens soon and links back to the product; it stores nothing and sets no cookie. The page reads
 * the mode again, so the same URL for an open destination draws nothing of it.
 */
import { createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";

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

// The checkout's views read the public env at import time.
vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.flowersoverseas.com");

const { logger } = await import("../../src/lib/logger.ts");
const { closedEntryScreen, startCheckout } =
  await import("../../src/modules/checkout/index.ts");
const { CheckoutStatePage } =
  await import("../../src/app/[locale]/(checkout)/_views/CheckoutView.tsx");
type CheckoutFlagReader = NonNullable<
  Parameters<typeof closedEntryScreen>[0]["flags"]
>;

const HOST = "www.flowersoverseas.com";
const PRODUCT_PAGE = "/en/poland/product/amber-hour";
const CLOSED_STATE = "/en/checkout?closed=PL&product=FO-BQ-001";

/** Poland's seeded state: `checkout.open` off, the demo guard on. */
const CLOSED: CheckoutFlagReader = (key) =>
  Promise.resolve(key !== "checkout.open");
/** `checkout.open` on with the demo guard: the demo checkout. */
const OPEN: CheckoutFlagReader = () => Promise.resolve(true);

/** The product page's form post, "Add to basket" or "Try a demo order". */
function startRequest(then: "basket" | "checkout"): Request {
  return new Request(`https://${HOST}/api/checkout/start`, {
    method: "POST",
    headers: {
      Origin: `https://${HOST}`,
      Host: HOST,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      countryIso: "PL",
      sku: "FO-BQ-001",
      tier: "stems_15",
      "expect-stems_15": "4500",
      expectedCurrency: "EUR",
      locale: "en",
      then,
    }),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the start route for a closed destination with no basket (QA-05)", () => {
  it.each(["basket", "checkout"] as const)(
    "then=%s answers 303 to the closed state, sets no cookie, logs checkout.closed",
    async (then) => {
      const info = vi.spyOn(logger, "info").mockImplementation(() => undefined);

      const response = await startCheckout(startRequest(then), {
        flags: CLOSED,
      });

      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(CLOSED_STATE);
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(info).toHaveBeenCalledWith(
        { reason: "mode_closed", country_iso: "PL" },
        "checkout.closed",
      );
    },
  );
});

describe("the closed state the start route leads to (QA-05)", () => {
  it("names the country and links back to the product while the mode is closed", async () => {
    expect(
      await closedEntryScreen({
        locale: "en",
        closed: "PL",
        product: "FO-BQ-001",
        flags: CLOSED,
      }),
    ).toEqual({ kind: "closed", countryIso: "PL", productPath: PRODUCT_PAGE });
  });

  it("draws nothing for a destination that is open now, or a country it does not know", async () => {
    expect(
      await closedEntryScreen({
        locale: "en",
        closed: "PL",
        product: "FO-BQ-001",
        flags: OPEN,
      }),
    ).toBeNull();
    for (const closed of [undefined, "XX", "pl"]) {
      expect(
        await closedEntryScreen({
          locale: "en",
          closed,
          product: "FO-BQ-001",
          flags: CLOSED,
        }),
        String(closed),
      ).toBeNull();
    }
  });

  it("an unknown product loses only the link back to it", async () => {
    expect(
      await closedEntryScreen({
        locale: "en",
        closed: "PL",
        product: "<script>",
        flags: CLOSED,
      }),
    ).toEqual({ kind: "closed", countryIso: "PL", productPath: null });
  });

  it("renders the message and the way back, with no form", async () => {
    const screen = await closedEntryScreen({
      locale: "en",
      closed: "PL",
      product: "FO-BQ-001",
      flags: CLOSED,
    });
    if (screen === null) throw new Error("expected the closed state");
    const html = renderToStaticMarkup(
      await CheckoutStatePage({ locale: "en", screen }),
    );

    expect(html).toContain("We are not taking orders for Poland yet.");
    expect(html).toContain("Ordering opens soon.");
    expect(html).toContain(`href="${PRODUCT_PAGE}"`);
    expect(html).toContain("Back to the flowers");
    expect(html).not.toContain("<form");
  });
});
