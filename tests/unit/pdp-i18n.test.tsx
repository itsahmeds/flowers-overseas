/**
 * **T-31 / AC-10, AC-21** (spec 009 §10 L335, §7 "Dates and times are the acid test", "Plurals",
 * "RTL"; TASK-133): the product page's dates, plurals and bidirectional pairs in four locales.
 *
 *  - every date chip prints the weekday and the month **name**, never a numeric date, through
 *    `formatDate` (one value per locale for one fixture date);
 *  - Polish stem counts take the one / few / many / other forms of `catalog.tier.stems`, and the
 *    page's sizes print them;
 *  - each chip's fee and each size's price sit in a `<bdi>`, so a right-to-left page cannot reorder
 *    the amount into the date or the name beside it;
 *  - no file of spec 009 constructs an `Intl` formatter: `src/modules/i18n` does (`format.ts` and
 *    the files it delegates to).
 *
 * "The week starts on Monday" (§7) no longer has a subject: since TASK-197 the dates are a
 * scroller that starts at the window's first date at every width, with no weekday columns
 * (`docs/runbooks/delivery-calendar.md` §8).
 *
 * Every view is `productView()` over the committed dataset, Poland made `live` through spec 007's
 * provider seam, at 09:00 Warsaw on Monday 1 March 2027, so Women's Day (Monday 8 March) is a
 * selectable date with its peak fee.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { NextIntlClientProvider, createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  ListingBreadcrumb,
  type ProductView,
  productView,
} from "../../src/modules/catalog";
import { withActivePartnersProvider } from "../../src/modules/geo/partners.ts";
import { loadMessages } from "../../src/modules/i18n";
import { ProductPage } from "../../src/modules/ui/product/ProductPage.tsx";

const ROOT = resolve(import.meta.dirname, "../..");

const NAMESPACES = [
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
] as const;

/** 09:00 Europe/Warsaw, Monday 1 March 2027: Women's Day (8 March) is in the window. */
const WOMENS_DAY_WEEK = new Date("2027-03-01T08:00:00Z");
const WOMENS_DAY = "2027-03-08";

/** Monday 8 March, as each locale's chip prints it: weekday and month name, no numeric month. */
const CHIP_DATE = {
  en: "Mon, 8 Mar",
  "en-gb": "Mon 8 Mar",
  de: "Mo., 8. März",
  pl: "pon., 8 mar",
} as const;

/** The same date as the chip draws it (TASK-654): the weekday over the day and month. */
const CHIP_LINES = {
  en: ["Mon", "8 Mar"],
  "en-gb": ["Mon", "8 Mar"],
  de: ["Mo.", "8. März"],
  pl: ["pon.", "8 mar"],
} as const;

type Locale = keyof typeof CHIP_DATE;
const LOCALES = Object.keys(CHIP_DATE) as Locale[];

async function liveView(locale: Locale): Promise<ProductView> {
  const view = await withActivePartnersProvider(
    { hasActivePartners: (iso2: string) => iso2 === "PL" },
    () =>
      productView(
        { locale, countryIso: "PL", sku: "FO-BQ-001" },
        { parameterised: false, productLinks: true, now: WOMENS_DAY_WEEK },
      ),
  );
  if (view === undefined) throw new Error(`${locale}/PL/FO-BQ-001`);
  return view;
}

function render(view: ProductView, locale: Locale): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, [...NAMESPACES])}
      timeZone="UTC"
    >
      <ProductPage
        breadcrumb={<ListingBreadcrumb crumbs={view.breadcrumb} />}
        view={view}
      />
    </NextIntlClientProvider>,
  );
}

const PAGES = new Map<Locale, { view: ProductView; html: string }>();
for (const locale of LOCALES) {
  const view = await liveView(locale);
  PAGES.set(locale, { view, html: render(view, locale) });
}

function page(locale: Locale): { view: ProductView; html: string } {
  const found = PAGES.get(locale);
  if (found === undefined) throw new Error(locale);
  return found;
}

/** One chip's markup: from its `<label data-fo-date=…>` to its closing `</label>`. */
function chip(html: string, date: string): string {
  const match = new RegExp(
    `<label[^>]*data-fo-date="${date}"[\\s\\S]*?</label>`,
    "u",
  ).exec(html);
  if (match === null) throw new Error(`no chip for ${date}`);
  return match[0];
}

describe("T-31: a date chip prints the weekday and the month name in every locale", () => {
  for (const locale of LOCALES) {
    it(`${locale}: Monday 8 March reads "${CHIP_DATE[locale]}"`, () => {
      const markup = chip(page(locale).html, WOMENS_DAY);
      const printed = /<span[^>]*data-fo-date-name[^>]*>([^<]+)<\/span>/u.exec(
        markup,
      )?.[1];
      expect(printed).toBe(CHIP_DATE[locale]);
      expect(printed).not.toMatch(/\d{1,2}[./-]\d{1,2}/u);
      // Drawn as two fixed lines, the weekday over the day and month (TASK-654).
      const drawn = [
        /<span[^>]*data-fo-date-weekday[^>]*>([^<]+)<\/span>/u.exec(
          markup,
        )?.[1],
        /<b[^>]*data-fo-date-day[^>]*>([^<]+)<\/b>/u.exec(markup)?.[1],
      ];
      expect(drawn).toEqual(CHIP_LINES[locale]);
    });
  }
});

describe("T-31: amounts beside a date or a name sit in a <bdi>", () => {
  for (const locale of LOCALES) {
    it(`${locale}: the surcharged chip's fee is a <bdi>`, () => {
      const markup = chip(page(locale).html, WOMENS_DAY);
      expect(markup).toMatch(
        /<bdi[^>]*data-fo-date-fee="surcharge"[^>]*>[^<]+<\/bdi>/u,
      );
    });

    it(`${locale}: the selected size's price is a <bdi>`, () => {
      expect(page(locale).html).toMatch(
        /<bdi[^>]*data-fo-tier-slot="price"[^>]*>[^<]+<\/bdi>/u,
      );
    });
  }
});

describe("T-31: Polish stem counts take their plural forms", () => {
  const t = createTranslator({
    locale: "pl",
    messages: loadMessages("pl", ["catalog"]),
  } as Parameters<typeof createTranslator>[0]) as unknown as (
    key: string,
    values: Record<string, number>,
  ) => string;

  it.each([
    [1, "1 łodyga"],
    [2, "2 łodygi"],
    [4, "4 łodygi"],
    [5, "5 łodyg"],
    [12, "12 łodyg"],
    [22, "22 łodygi"],
    [25, "25 łodyg"],
  ])("%i stems → %s", (count, expected) => {
    expect(t("catalog.tier.stems", { count })).toBe(expected);
  });

  it("the pl page prints each size of the bouquet in its plural form", () => {
    const { view, html } = page("pl");
    const stems = view.tiers.map((tier) => tier.stems);
    expect(stems).toEqual([11, 15, 21]);
    for (const label of ["11 łodyg", "15 łodyg", "21 łodyg"]) {
      expect(html, label).toContain(label);
    }
  });
});

describe("T-31: no file of spec 009 constructs an Intl formatter", () => {
  const SPEC_009_FILES = [
    ...["src/modules/ui/product", "src/modules/geo/delivery"].flatMap((dir) =>
      readdirSync(resolve(ROOT, dir))
        .filter((file) => /\.tsx?$/u.test(file))
        .map((file) => join(dir, file)),
    ),
    "src/modules/catalog/product.ts",
    "src/modules/catalog/productSchema.ts",
    "src/app/[locale]/product-route.tsx",
  ];

  it("reads more than twenty files", () => {
    expect(SPEC_009_FILES.length).toBeGreaterThan(20);
  });

  it.each(SPEC_009_FILES)("%s", (file) => {
    const source = readFileSync(resolve(ROOT, file), "utf8");
    expect(source).not.toMatch(/\bIntl\.[A-Z][A-Za-z]+\s*\(/u);
  });
});
