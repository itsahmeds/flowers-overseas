/**
 * A closed checkout says so (spec 010 AC-3, T-03 unit half; TASK-531, QA-05). With a country's
 * `checkout.open` off and no open basket, "Add to basket" and "Try a demo order" used to answer
 * 303 straight back to the product page, so the press did nothing a buyer could see. The start
 * route now answers 303 to the checkout's closed state, which names the country, says ordering
 * opens soon and links back to the product; it stores no line. The country and the product ride
 * the `fo_checkout_echo` cookie for that one hop, never the URL, whose only query keys are `step`
 * and `line` (AC-34; TASK-556). The page reads the mode again, so the same echo for an open
 * destination draws nothing of it.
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
const {
  closedEntryScreen,
  decodeClosedEcho,
  decodeCheckoutEcho,
  startCheckout,
} = await import("../../src/modules/checkout/index.ts");
const { CheckoutStatePage } =
  await import("../../src/app/[locale]/(checkout)/_views/CheckoutView.tsx");
type CheckoutFlagReader = NonNullable<
  Parameters<typeof closedEntryScreen>[0]["flags"]
>;

const HOST = "www.flowersoverseas.com";
const PRODUCT_PAGE = "/en/poland/product/amber-hour";
const CLOSED_STATE = "/en/checkout";
const PL_ECHO = { countryIso: "PL", sku: "FO-BQ-001" } as const;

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
    "then=%s answers 303 to the checkout with no query, the state in the echo cookie, logs checkout.closed",
    async (then) => {
      const info = vi.spyOn(logger, "info").mockImplementation(() => undefined);

      const response = await startCheckout(startRequest(then), {
        flags: CLOSED,
      });

      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(CLOSED_STATE);
      // One cookie: the closed echo, for the locale's checkout only, five minutes, HttpOnly.
      const cookies = response.headers.getSetCookie();
      expect(cookies).toHaveLength(1);
      const [pair = "", ...attributes] = (cookies[0] ?? "").split("; ");
      const [name, value] = pair.split("=");
      expect(name).toBe("fo_checkout_echo");
      expect(decodeClosedEcho(value)).toEqual(PL_ECHO);
      expect(attributes).toEqual([
        "Path=/en/checkout",
        "Max-Age=300",
        "HttpOnly",
        "Secure",
        "SameSite=Lax",
      ]);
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
      await closedEntryScreen({ locale: "en", echo: PL_ECHO, flags: CLOSED }),
    ).toEqual({ kind: "closed", countryIso: "PL", productPath: PRODUCT_PAGE });
  });

  it("draws nothing for a destination that is open now, or a country it does not know", async () => {
    expect(
      await closedEntryScreen({ locale: "en", echo: PL_ECHO, flags: OPEN }),
    ).toBeNull();
    for (const countryIso of ["XX", "pl"]) {
      expect(
        await closedEntryScreen({
          locale: "en",
          echo: { countryIso, sku: "FO-BQ-001" },
          flags: CLOSED,
        }),
        countryIso,
      ).toBeNull();
    }
    expect(
      await closedEntryScreen({ locale: "en", echo: null, flags: CLOSED }),
    ).toBeNull();
  });

  it("an unknown product loses only the link back to it", async () => {
    expect(
      await closedEntryScreen({
        locale: "en",
        echo: { countryIso: "PL", sku: "NO-SUCH-SKU" },
        flags: CLOSED,
      }),
    ).toEqual({ kind: "closed", countryIso: "PL", productPath: null });
  });

  it("renders the message and the way back, with no form", async () => {
    const screen = await closedEntryScreen({
      locale: "en",
      echo: PL_ECHO,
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

describe("the closed echo is not a step echo, and refuses what is not a code (AC-34)", () => {
  const encode = (json: unknown): string =>
    Buffer.from(JSON.stringify(json), "utf8").toString("base64url");

  it("a closed echo never draws a refused step, and a step echo never draws the closed state", () => {
    const closed = encode({ closed: PL_ECHO });
    expect(decodeClosedEcho(closed)).toEqual(PL_ECHO);
    expect(decodeCheckoutEcho(closed)).toBeNull();
    const step = encode({
      step: "recipient",
      line: 1,
      values: {},
      errors: {},
      attempt: 1,
    });
    expect(decodeCheckoutEcho(step)).not.toBeNull();
    expect(decodeClosedEcho(step)).toBeNull();
  });

  it("refuses a lower-case country, markup in the SKU, an extra field and a malformed value", () => {
    for (const json of [
      { closed: { countryIso: "pl", sku: "FO-BQ-001" } },
      { closed: { countryIso: "PL", sku: "<script>" } },
      { closed: { ...PL_ECHO, email: "a@b.c" } },
    ]) {
      expect(decodeClosedEcho(encode(json)), JSON.stringify(json)).toBeNull();
    }
    expect(decodeClosedEcho("not base64url!")).toBeNull();
    expect(decodeClosedEcho(undefined)).toBeNull();
  });
});
