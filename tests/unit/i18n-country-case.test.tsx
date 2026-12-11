/**
 * **T-56 / AC-56** (spec 003 §14 A-orchestrator-2026-12-10c clause 3; TASK-632, sweep finding
 * I18N-3): a German or Polish sentence names a country in its grammatical case through a message
 * key per country and locale, `destinations.{iso2}.in` ("w Polsce", "in Polen", "in den
 * Niederlanden"), never through code per country and never through a "{label}: {country}" line.
 *
 *  - every registry destination has the key in `en`, `de` and `pl`, read through `countries.ts`'s
 *    `inKey`, so a new country is a registry row and three catalogue values;
 *  - the product page for Poland, rendered in `pl` and `de` from `productView()` over the
 *    committed dataset, prints the picker's state line and every closed-day reason with the case
 *    form; the `unavailable` line and the all-booked line do the same;
 *  - no `pl` value under `delivery.*` or `product.*` (nor `de`) carries "kraj…: {country}" or opens
 *    a sentence with "{country}:". The scan's own red cases are the strings the sweep found.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { COUNTRIES, countryConfig } from "../../src/config/countries.ts";
import {
  ListingBreadcrumb,
  type ProductView,
  productView,
} from "../../src/modules/catalog";
import { deliveryGrid } from "../../src/modules/geo/delivery/calendar.ts";
import { addDays } from "../../src/modules/geo/delivery/zone.ts";
import { formatDate, loadMessages } from "../../src/modules/i18n";
import { DeliveryDatePicker } from "../../src/modules/ui/product/DeliveryDatePicker.tsx";
import { ProductPage } from "../../src/modules/ui/product/ProductPage.tsx";

const ROOT = resolve(import.meta.dirname, "../..");

type Catalogue = Record<string, unknown>;
const catalogue = (locale: string): Catalogue =>
  JSON.parse(
    readFileSync(resolve(ROOT, `messages/${locale}.json`), "utf8"),
  ) as Catalogue;

function valueAt(tree: Catalogue, key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        typeof node === "object" && node !== null
          ? (node as Catalogue)[part]
          : undefined,
      tree,
    );
}

function flatten(tree: Catalogue, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    return typeof value === "string"
      ? [[path, value] as [string, string]]
      : flatten(value as Catalogue, path);
  });
}

/** The case forms the drafts carry, per locale, for the seven and spec 051's 21 (Appendix C). */
const IN = {
  en: {
    PL: "in Poland",
    DE: "in Germany",
    FR: "in France",
    ES: "in Spain",
    IT: "in Italy",
    RO: "in Romania",
    NL: "in the Netherlands",
    AT: "in Austria",
    BE: "in Belgium",
    BG: "in Bulgaria",
    HR: "in Croatia",
    CY: "in Cyprus",
    CZ: "in the Czech Republic",
    DK: "in Denmark",
    EE: "in Estonia",
    FI: "in Finland",
    GR: "in Greece",
    HU: "in Hungary",
    IE: "in Ireland",
    LV: "in Latvia",
    LT: "in Lithuania",
    LU: "in Luxembourg",
    MT: "in Malta",
    PT: "in Portugal",
    SK: "in Slovakia",
    SI: "in Slovenia",
    SE: "in Sweden",
    GB: "in the United Kingdom",
  },
  de: {
    PL: "in Polen",
    DE: "in Deutschland",
    FR: "in Frankreich",
    ES: "in Spanien",
    IT: "in Italien",
    RO: "in Rumänien",
    NL: "in den Niederlanden",
    AT: "in Österreich",
    BE: "in Belgien",
    BG: "in Bulgarien",
    HR: "in Kroatien",
    CY: "auf Zypern",
    CZ: "in Tschechien",
    DK: "in Dänemark",
    EE: "in Estland",
    FI: "in Finnland",
    GR: "in Griechenland",
    HU: "in Ungarn",
    IE: "in Irland",
    LV: "in Lettland",
    LT: "in Litauen",
    LU: "in Luxemburg",
    MT: "auf Malta",
    PT: "in Portugal",
    SK: "in der Slowakei",
    SI: "in Slowenien",
    SE: "in Schweden",
    GB: "im Vereinigten Königreich",
  },
  pl: {
    PL: "w Polsce",
    DE: "w Niemczech",
    FR: "we Francji",
    ES: "w Hiszpanii",
    IT: "we Włoszech",
    RO: "w Rumunii",
    NL: "w Holandii",
    AT: "w Austrii",
    BE: "w Belgii",
    BG: "w Bułgarii",
    HR: "w Chorwacji",
    CY: "na Cyprze",
    CZ: "w Czechach",
    DK: "w Danii",
    EE: "w Estonii",
    FI: "w Finlandii",
    GR: "w Grecji",
    HU: "na Węgrzech",
    IE: "w Irlandii",
    LV: "na Łotwie",
    LT: "na Litwie",
    LU: "w Luksemburgu",
    MT: "na Malcie",
    PT: "w Portugalii",
    SK: "na Słowacji",
    SI: "w Słowenii",
    SE: "w Szwecji",
    GB: "w Wielkiej Brytanii",
  },
} as const;

describe("AC-56: one case key per country and locale", () => {
  for (const locale of ["en", "de", "pl"] as const) {
    it(`${locale}: every destination's inKey resolves to its case form`, () => {
      const messages = catalogue(locale);
      expect(
        Object.fromEntries(
          COUNTRIES.map((country) => [
            country.iso2,
            valueAt(messages, country.inKey),
          ]),
        ),
      ).toStrictEqual(IN[locale]);
    });
  }
});

/** The label and sentence-opener constructions clause 3 retires (the sweep's DESIGN-2). */
const LABEL = /kraj\p{L}*(?:\s+\p{L}+)?\s*:\s*\{country\}/iu;
const OPENER = /(?:^|[.!?]\s+|\{)\s*\{country\}\s*:/u;

function labelled(value: string): boolean {
  return LABEL.test(value) || OPENER.test(value);
}

describe("AC-56: the scan of pl (and de) delivery.* and product.* values", () => {
  it("flags the constructions the sweep found and passes the case forms", () => {
    expect(
      [
        "Tak będą działać terminy dostaw, kraj: {country}.",
        "Kraj dostawy: {country}. Tak będą wyglądać terminy dostaw.",
        "W niedziele nie dostarczamy (kraj dostawy: {country})",
        "{title}, dostawa do kraju: {country}",
        "{country}: terminy dostaw pojawią się, gdy ruszą zamówienia.",
        "{hasNext, select, yes {Zajęte. {country}: najbliższy termin to {date}.} other {Zajęte.}}",
        "Tak będą wyglądać terminy dostaw {inCountry}. Zamówienia ruszą wkrótce.",
        "{descriptor} · {country}",
        "Zobacz {product} ({country})",
      ].map(labelled),
    ).toStrictEqual([true, true, true, true, true, true, false, false, false]);
  });

  for (const locale of ["pl", "de"] as const) {
    it(`${locale}: no delivery.* or product.* value names the country by label`, () => {
      const found = flatten(catalogue(locale)).filter(
        ([key, value]) =>
          /^(?:delivery|product)\./u.test(key) && labelled(value),
      );
      expect(found).toStrictEqual([]);
    });
  }
});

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

/** 09:00 Warsaw, Monday 21 December 2026: Christmas Eve to Boxing Day and two Sundays ahead. */
const CHRISTMAS_WEEK = new Date("2026-12-21T08:00:00Z");

async function pageText(
  locale: "pl" | "de",
  countryIso: "PL" | "DE" | "NL",
): Promise<string> {
  const view = await productView(
    { locale, countryIso, sku: "FO-BQ-001" },
    { parameterised: false, productLinks: true, now: CHRISTMAS_WEEK },
  );
  if (view === undefined) throw new Error(`${locale}/${countryIso}/FO-BQ-001`);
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

/** The text of every element carrying `attribute`, in document order. */
function textsOf(html: string, attribute: string): string[] {
  return [
    ...html.matchAll(
      new RegExp(
        `<(\\w+)[^>]*\\b${attribute}(?![\\w-])[^>]*>([\\s\\S]*?)</\\1>`,
        "gu",
      ),
    ),
  ].map((match) => (match[2] ?? "").replace(/<[^>]+>/gu, ""));
}

/** The picker's state line: the `<p>` the fieldset is described by. */
function stateLine(html: string): string {
  const match = /<p[^>]*id="delivery-notice"[^>]*>([\s\S]*?)<\/p>/u.exec(html);
  if (match === null) throw new Error("no picker notice");
  return (match[1] ?? "").replace(/<[^>]+>/gu, "");
}

describe("AC-56: the Polish and German product pages for Poland", () => {
  it("pl: the state line and the closed-day reasons say w Polsce", async () => {
    const html = await pageText("pl", "PL");
    expect(stateLine(html)).toBe(
      "Tak będą wyglądać terminy dostaw w Polsce. Zamówienia ruszą wkrótce.",
    );
    expect([...new Set(textsOf(html, "data-fo-date-why"))]).toStrictEqual([
      "Święto państwowe w Polsce",
      "W niedziele nie dostarczamy w Polsce",
    ]);
  });

  it("de: the state line and the closed-day reasons say in Polen", async () => {
    const html = await pageText("de", "PL");
    expect(stateLine(html)).toBe(
      "So werden die Liefertermine in Polen funktionieren. Bestellungen sind bald möglich.",
    );
    expect([...new Set(textsOf(html, "data-fo-date-why"))]).toStrictEqual([
      "Feiertag in Polen",
      "Sonntags liefern wir in Polen nicht",
    ]);
  });

  it("pl and de: a destination with no calendar takes its own case form", async () => {
    expect(stateLine(await pageText("pl", "DE"))).toBe(
      "Terminy dostaw w Niemczech pojawią się, gdy ruszą zamówienia.",
    );
    expect(stateLine(await pageText("de", "NL"))).toBe(
      "Liefertermine in den Niederlanden öffnen, sobald man bestellen kann.",
    );
  });
});

describe("AC-56: the all-booked line names the country through the key", () => {
  const operations = countryConfig("PL").operations;
  if (operations === undefined) throw new Error("Poland has no calendar");
  const grid = deliveryGrid({
    countryIso: "PL",
    operations,
    state: "live",
    at: new Date("2027-03-01T08:00:00Z"),
    capacity: Array.from({ length: 14 }, (_, offset) => ({
      date: addDays("2027-03-01", offset),
      state: "full" as const,
    })),
  });
  // The calendar's next open date, two days after the fully booked fortnight.
  const NEXT = "2027-03-16";
  const full = { ...grid, nextDate: NEXT } as ProductView["delivery"];
  const nextText = (locale: "pl" | "de"): string =>
    formatDate(new Date(`${NEXT}T12:00:00Z`), locale, "deliveryDate", "UTC");

  for (const locale of ["pl", "de"] as const) {
    it(`${locale}: the next date is stated with ${IN[locale].PL}`, () => {
      const html = renderToStaticMarkup(
        <NextIntlClientProvider
          locale={locale}
          messages={loadMessages(locale, ["catalog", "delivery", "product"])}
          timeZone="UTC"
        >
          <DeliveryDatePicker
            country={locale === "pl" ? "Polska" : "Polen"}
            delivery={full}
            inCountry={IN[locale].PL}
            locale={locale}
            look="buy"
          />
        </NextIntlClientProvider>,
      );
      expect(stateLine(html)).toBe(
        locale === "pl"
          ? `Wszystkie pokazane terminy są już zajęte. Najbliższy termin dostawy w Polsce to ${nextText("pl")}.`
          : `Alle angezeigten Termine sind ausgebucht. Der nächste Termin, an dem wir in Polen liefern können, ist der ${nextText("de")}.`,
      );
    });
  }
});
