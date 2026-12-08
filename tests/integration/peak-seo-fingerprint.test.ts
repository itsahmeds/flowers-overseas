/**
 * Spec 024 T-34 (AC-34; TASK-497 carry-forward): a `delivery:{iso2}` purge and a date state change
 * leave every PL product page's robots directive, canonical, hreflang set, sitemap membership and
 * `<lastmod>` unchanged.
 *
 * A purge re-renders a page from the same generators, so the fingerprint is taken from them: the
 * product route's own `generateMetadata` (robots, canonical, `alternates.languages`) for every PL
 * product in en, en-gb, de and pl, and each locale's `products` sitemap child (membership and
 * `<lastmod>`).
 * It is taken twice, with Poland live, once with an open calendar and once with every date of the
 * window closed (the page's all-booked state, `Offer` `OutOfStock`: what a full horizon renders),
 * and the two must be equal. No database is read: the catalogue and calendar are the static
 * providers, the calendar swapped through `withCalendarDayProvider`.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", async () => {
  const { MESSAGE_NAMESPACES, loadMessages } =
    await import("../../src/modules/i18n/messages.ts");
  return {
    setRequestLocale: (): void => undefined,
    getLocale: (): Promise<string> => Promise.resolve("en"),
    getTranslations: ({
      locale,
    }: {
      locale: string;
    }): Promise<(key: string, values?: Record<string, unknown>) => string> => {
      const messages: unknown = loadMessages(locale, MESSAGE_NAMESPACES);
      return Promise.resolve((key, values = {}) => {
        let value: unknown = messages;
        for (const part of key.split(".")) {
          value = (value as Record<string, unknown> | undefined)?.[part];
        }
        if (typeof value !== "string") throw new Error(`missing ${key}`);
        return value.replace(/\{(\w+)\}/gu, (_match, name: string) =>
          String(values[name] ?? ""),
        );
      });
    },
  };
});

// Every PDP is `noindex` in Phase 0 (no reviewed copy, no live corridor content), which would make
// the fingerprint an empty comparison. As `tests/contract/pdp-schema.test.ts` does, the two data
// terms are switched on, so robots is `index,follow`, hreflang is a cluster and the products
// sitemap lists the pages: the surface a purge could disturb.
vi.mock("../../src/modules/catalog/read.ts", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/modules/catalog/read.ts")
  >()),
  isProductIndexable: () => Promise.resolve(true),
}));
vi.mock("../../src/modules/geo/corridor.ts", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/modules/geo/corridor.ts")
  >()),
  corridorState: () => "live",
}));

import { generateMetadata as productRouteMetadata } from "../../src/app/[locale]/-product/[segment]/[child]/[grandchild]/page.tsx";
import { listProducts, productView } from "../../src/modules/catalog";
import type { CountryCalendarDay } from "../../src/modules/geo/index.ts";
import { withCalendarDayProvider } from "../../src/modules/geo/calendar-days/provider.ts";
import { addDays } from "../../src/modules/geo/delivery/zone.ts";
import { withActivePartnersProvider } from "../../src/modules/geo/partners.ts";
import { CANONICAL_HOST, sitemapDocumentFor } from "../../src/modules/seo";

const ORIGIN = `https://${CANONICAL_HOST}`;
const INDEXING = { environment: "production", siteUrl: ORIGIN } as const;
const LIVE_PL = { hasActivePartners: (iso2: string) => iso2 === "PL" };
/** Spec 024 AC-27's four buyer locales, and the first three PL products (the generators are per page). */
const LOCALES = ["en", "en-gb", "de", "pl"] as const;
const PRODUCTS = (await listProducts({ countryIso: "PL" })).slice(0, 3);

/** Every date from yesterday to 40 days out, closed: no date of the window can be chosen. */
function everyDateClosed(): CountryCalendarDay[] {
  const today = new Date().toISOString().slice(0, 10);
  return Array.from({ length: 42 }, (_unused, offset) => {
    const date = addDays(today, offset - 1);
    return {
      id: `fixture:${date}`,
      countryIso2: "PL",
      date,
      kind: "closed",
      occasionKey: null,
      surchargeMinor: null,
      currency: null,
      orderBy: null,
      orderCap: null,
    };
  });
}

interface Fingerprint {
  readonly pages: Record<string, unknown>;
  readonly sitemaps: Record<string, string | undefined>;
  /** The control: the state change is real (selectable dates before, none after). */
  readonly selectable: number;
}

async function fingerprint(
  calendar: readonly CountryCalendarDay[],
): Promise<Fingerprint> {
  return withActivePartnersProvider(LIVE_PL, () =>
    withCalendarDayProvider(
      { activeDays: () => Promise.resolve(calendar) },
      async () => {
        const pages: Record<string, unknown> = {};
        const sitemaps: Record<string, string | undefined> = {};
        let selectable = 0;
        for (const locale of LOCALES) {
          sitemaps[locale] = await sitemapDocumentFor(
            locale,
            "products",
            INDEXING,
          );
          for (const product of PRODUCTS) {
            const view = await productView(
              { locale, countryIso: "PL", sku: product.sku },
              { parameterised: false },
            );
            if (view === undefined) continue;
            selectable += view.delivery.dates.filter(
              (d) => d.selectable,
            ).length;
            const [segment, child, grandchild] = view.path
              .split("/")
              .filter((part) => part !== "")
              .slice(1);
            const metadata = await productRouteMetadata({
              params: Promise.resolve({
                locale,
                segment: segment ?? "",
                child: child ?? "",
                grandchild: grandchild ?? "",
              }),
            });
            pages[`${locale} ${product.sku}`] = {
              robots: metadata.robots,
              canonical: metadata.alternates?.canonical,
              hreflang: metadata.alternates?.languages,
            };
          }
        }
        return { pages, sitemaps, selectable };
      },
    ),
  );
}

describe("T-34: a date state change leaves every PL product page's SEO surface unchanged (AC-34)", () => {
  it("robots, canonical, hreflang, sitemap membership and <lastmod> are equal across the change", async () => {
    process.env["APP_ENV"] = INDEXING.environment;
    process.env["NEXT_PUBLIC_SITE_URL"] = INDEXING.siteUrl;
    const open = await fingerprint([]);
    const full = await fingerprint(everyDateClosed());

    expect(open.selectable).toBeGreaterThan(0);
    expect(full.selectable).toBe(0);
    expect(Object.keys(open.pages).length).toBeGreaterThan(0);
    // The surface is a real one: each English page is indexable and listed in its sitemap.
    for (const locale of ["en", "en-gb"] as const) {
      const page = open.pages[`${locale} ${PRODUCTS[0]?.sku ?? ""}`] as {
        robots: string;
        canonical: string;
      };
      expect(page.robots).toBe("index,follow");
      expect(open.sitemaps[locale]).toContain(`<loc>${page.canonical}</loc>`);
    }
    expect(full.pages).toStrictEqual(open.pages);
    expect(full.sitemaps).toStrictEqual(open.sitemaps);
  }, 120_000);
});
