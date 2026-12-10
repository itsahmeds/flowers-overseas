/**
 * T-120, T-121 and T-122's render halves (spec 004 §14 A-founder-2026-10-24a item 11, option 2;
 * AC-111, AC-114, AC-115, AC-116 (a) and (b); TASK-394): the product page's points directly after
 * the primary action (or the state line), the home's names-only row inside the hero card under the
 * remember line, the guarantee link only where the page exists, a false predicate leaving no gap,
 * and the voice scan over the trust keys. Server HTML, JavaScript off by construction.
 */
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TRANSITIONS, type TransitionRow } from "@/config/order-machine";
import { type TrustClaim, trueTrustClaims } from "@/config/trust";

import {
  ListingBreadcrumb,
  type ProductView,
  productView,
} from "../../src/modules/catalog";
import { loadMessages } from "../../src/modules/i18n";
import { HomeHero } from "../../src/modules/ui";
import { ProductPage } from "../../src/modules/ui/product/ProductPage.tsx";
import {
  TrustPoints,
  TrustRow,
} from "../../src/modules/ui/trust/TrustPoints.tsx";

const TODAY = trueTrustClaims({
  transitions: TRANSITIONS,
  livePayments: false,
});
const ALL = trueTrustClaims({ transitions: TRANSITIONS, livePayments: true });
const PHOTO_LESS: readonly TransitionRow[] = [
  ...TRANSITIONS,
  {
    from: "delivered",
    event: "order.closed",
    to: "closed",
    allowedActors: ["system"],
  },
];
const GUARANTEE = "/en/guarantee";

function inIntl(locale: string, node: ReactElement): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale as never, [
        "product",
        "delivery",
        "catalog",
        "corridor",
        "breadcrumb",
        "shop",
        "media",
        "a11y",
        "destinations",
        "occasions",
        "common",
        "nav",
        "home",
        "trust",
        "footer",
      ])}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

const text = (html: string): string =>
  html
    .replaceAll(/<svg[\s\S]*?<\/svg>/gu, "")
    .replaceAll(/<[^>]*>/gu, "|")
    .replaceAll("&#x27;", "'")
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .join(" / ");

/** The markup of the one element carrying `marker`, to its matching close (no nesting of `tag`). */
function element(html: string, tag: string, marker: string): string {
  const start = html.search(new RegExp(`<${tag}\\b[^>]*${marker}`, "u"));
  if (start < 0) return "";
  const end = html.indexOf(`</${tag}>`, start);
  return html.slice(start, end + tag.length + 3);
}

async function pdp(
  locale: string,
  claims: readonly TrustClaim[],
  guaranteeHref?: string,
): Promise<string> {
  const view = (await productView(
    { locale, countryIso: "PL", sku: "FO-BQ-001" },
    { parameterised: false, productLinks: true },
  )) as ProductView;
  return inIntl(
    locale,
    <ProductPage
      breadcrumb={<ListingBreadcrumb crumbs={view.breadcrumb} />}
      guaranteeHref={guaranteeHref}
      trustClaims={claims}
      view={view}
    />,
  );
}

describe("the product page's points (AC-114)", () => {
  it.each(["en", "en-gb"])(
    "%s: one list right after the state line, in order, names and sentences from the keys",
    async (locale) => {
      const html = await pdp(locale, TODAY, GUARANTEE);
      expect(html.match(/data-fo-trust-points/gu)).toHaveLength(1);
      // The not-open state: the state line, then the list as its next sibling.
      expect(html).toMatch(
        /data-fo-pdp-demo[^>]*>[^<]*<\/p><ul[^>]*data-fo-trust-points/u,
      );
      const list = element(html, "ul", "data-fo-trust-points");
      expect(text(list)).toBe(
        [
          "Fresh-flower promise",
          "Not fresh on arrival? Send us a photo within 72 hours and we'll replace them or refund you in full.",
          "We photograph it at the door",
          "We email you the picture of what was handed over",
        ].join(" / "),
      );
      expect(list).not.toMatch(/<h[1-6]/u);
      expect(list.match(/<svg[^>]*aria-hidden="true"/gu)).toHaveLength(2);
      expect(list).not.toMatch(/<img|<script/u);
    },
  );

  it("follows the live action as its next sibling", async () => {
    const view = (await productView(
      { locale: "en", countryIso: "PL", sku: "FO-BQ-001" },
      { parameterised: false, productLinks: true },
    )) as ProductView;
    const html = inIntl(
      "en",
      <ProductPage
        breadcrumb={<ListingBreadcrumb crumbs={view.breadcrumb} />}
        checkout={{ entry: "continue", action: "/api/checkout/start" }}
        trustClaims={ALL}
        view={
          {
            ...view,
            // A date the buyer can pick, or the page offers no purchase control (spec 009
            // §14 A-orchestrator-2026-12-10k, AC-41).
            delivery: {
              ...view.delivery,
              state: "live",
              dates: view.delivery.dates.map((date, index) =>
                index === 0
                  ? { date: date.date, selectable: true, occasionKeys: [] }
                  : date,
              ),
            },
          } as ProductView
        }
      />,
    );
    expect(html).toMatch(
      /data-fo-pdp-entry="continue"[^>]*>[\s\S]*?<\/button><\/div><ul[^>]*data-fo-trust-points/u,
    );
    expect(text(element(html, "ul", "data-fo-trust-points"))).toContain(
      "Secure payment / Card payments are processed by Stripe. We never store card numbers.",
    );
  });

  it("puts nothing of it in JSON-LD or meta: the list is in the body only", async () => {
    const html = await pdp("en", ALL, GUARANTEE);
    expect(html).not.toMatch(/<script[^>]*ld\+json[\s\S]*Secure payment/u);
    expect(html).not.toMatch(/<meta[^>]*Secure payment/u);
  });
});

describe("the guarantee link (AC-116 (a))", () => {
  it("links the promise's name where the guarantee page exists", () => {
    const html = inIntl(
      "en",
      <TrustPoints claims={TODAY} guaranteeHref={GUARANTEE} />,
    );
    expect(html).toContain(`href="${GUARANTEE}"`);
    expect(html).toMatch(
      /<a[^>]*href="\/en\/guarantee"[^>]*>Fresh-flower promise<\/a>/u,
    );
  });

  it("is plain text with no link, role or link styling where it does not", () => {
    for (const html of [
      inIntl("en", <TrustPoints claims={TODAY} />),
      inIntl("en", <TrustRow claims={TODAY} />),
    ]) {
      expect(html).toContain("Fresh-flower promise");
      expect(html).not.toMatch(/<a\b|role="link"|underline/u);
    }
  });
});

describe("a false predicate leaves no gap (AC-116 (b), (c))", () => {
  it("drops the photo item with a photo-less closing arrow: two items", () => {
    const html = inIntl(
      "en",
      <TrustPoints
        claims={trueTrustClaims({
          transitions: PHOTO_LESS,
          livePayments: true,
        })}
      />,
    );
    expect(html.match(/<li/gu)).toHaveLength(2);
    expect(html).not.toContain("photograph");
    expect(html).toContain("Secure payment");
  });

  it("renders no payment point without live payments, and nothing at all with no claim", () => {
    expect(inIntl("en", <TrustPoints claims={TODAY} />)).not.toContain(
      "Secure payment",
    );
    expect(inIntl("en", <TrustPoints claims={[]} />)).toBe("");
    expect(inIntl("en", <TrustRow claims={[]} />)).toBe("");
  });
});

describe("the home's row (AC-115)", () => {
  const hero = (claims: readonly TrustClaim[]): string =>
    inIntl(
      "en",
      <HomeHero
        locale="en"
        notOpen
        picker={{ action: "/api/choose/en", chips: [], datalist: [] }}
        priority={false}
        trust={{ claims, guaranteeHref: GUARANTEE }}
      />,
    );

  it("sits in the hero card's form right after the remember line, names only, in order", () => {
    const html = hero(ALL);
    expect(html).toMatch(
      /We will remember this country on this device\.[^<]*<\/p><ul[^>]*data-fo-trust-row/u,
    );
    const row = element(html, "ul", "data-fo-trust-row");
    expect(text(row)).toBe(
      ["Fresh-flower promise", "Photo at the door", "Secure payment"].join(
        " / ",
      ),
    );
    expect(row).not.toContain("We email you");
    expect(html.match(/data-fo-trust-row/gu)).toHaveLength(1);
    expect(html.indexOf("data-fo-trust-row")).toBeLessThan(
      html.indexOf("</form>"),
    );
  });
});

describe("the voice scan (AC-111)", () => {
  it("no trust key in any locale names a florist, partner, relay, network or acceptance", () => {
    for (const locale of ["en", "en-gb", "de", "pl"]) {
      const messages = loadMessages(locale as never, [
        "trust",
        "home",
        "nav",
        "footer",
      ]) as Record<string, Record<string, unknown>>;
      const keys = ALL.flatMap((claim) => [
        claim.nameKey,
        claim.sentenceKey,
        claim.shortKey,
      ]);
      for (const key of keys) {
        const value = key
          .split(".")
          .reduce<unknown>(
            (node, part) => (node as Record<string, unknown>)[part],
            messages,
          );
        expect(typeof value, `${locale} ${key}`).toBe("string");
        expect(value as string, `${locale} ${key}`).not.toMatch(
          /florist|partner|relay|network|accept/iu,
        );
      }
    }
  });
});
