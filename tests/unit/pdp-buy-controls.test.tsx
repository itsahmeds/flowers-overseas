/**
 * The product page's buy controls and card message (spec 009 §14 A-orchestrator-2026-12-10d and
 * -10k; spec 010 AC-5 as read; `docs/design/wireframes/product-{desktop,mobile}.dc.html` `d1210`;
 * TASK-627): the unit halves of T-46, T-47 and T-48.
 *
 *  - **AC-39 (T-46 unit half).** Every buy control, the docked bar's included, is a `POST` submit
 *    of the buy form to the start route, and that form holds the textarea named `cardMessage`; the
 *    form's own submit ("Use this date") posts to the select route; nothing on the page is a `GET`
 *    submit of that form.
 *  - **AC-40 (T-47 unit half).** In DOM order: the date picker, then the card fieldset (the
 *    textarea in it), then the first in-flow buy control; the textarea precedes every buy control.
 *  - **AC-41 (T-48 unit half).** The four fixtures, each with the exact set of controls and the
 *    exact line: `preview` with the demo; `live` with every date fully booked and the next date
 *    20 days after the window; the same with none within 60 days; `live` with a date.
 *
 * Every view is the real `productView()` over the committed dataset; the two all-booked fixtures
 * replace only its delivery grid, with the shape the calendar gives a fully booked window (spec
 * 024 §5.3), because a booked capacity needs a database.
 */
import { NextIntlClientProvider, createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CHECKOUT_START_PATH } from "../../src/config/checkout-entry.ts";
import { PRODUCT_SELECT_PATH } from "../../src/config/product-select.ts";
import {
  ListingBreadcrumb,
  type ProductView,
  productView,
} from "../../src/modules/catalog";
import { checkoutEntryFor } from "../../src/modules/geo";
import { addDays } from "../../src/modules/geo/delivery/zone.ts";
import { withActivePartnersProvider } from "../../src/modules/geo/partners.ts";
import { formatDate, loadMessages } from "../../src/modules/i18n";
import { FULLY_BOOKED_REASON_KEY as FULLY_BOOKED } from "../../src/modules/ui/product/DateChip.tsx";

/** The calendar's reason for a date whose capacity is used up (spec 024 §5.3), as its literal type. */
const FULLY_BOOKED_REASON_KEY = FULLY_BOOKED as "delivery.reason.fullyBooked";
import {
  NEXT_DATE_SHOWN_DAYS,
  shownNextDate,
} from "../../src/modules/ui/product/DeliveryDatePicker.tsx";
import {
  BUY_FORM_ID,
  ProductPage,
  purchaseControls,
} from "../../src/modules/ui/product/ProductPage.tsx";
import { instantOf } from "../../src/modules/ui/product/labels.ts";

const LOCALES = ["en", "en-gb", "de", "pl"] as const;
type Locale = (typeof LOCALES)[number];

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
  "finder",
] as const;

/** 09:00 Warsaw, Monday 1 March 2027: a window with selectable dates in `live`. */
const NOW = new Date("2027-03-01T08:00:00Z");
const AMBER = "FO-BQ-001";
const partnered = { hasActivePartners: (iso2: string) => iso2 === "PL" };

async function viewOf(locale: Locale, live: boolean): Promise<ProductView> {
  const make = () =>
    productView(
      { locale, countryIso: "PL", sku: AMBER },
      { parameterised: false, productLinks: true, now: NOW },
    );
  const view = live
    ? await withActivePartnersProvider(partnered, make)
    : await make();
  if (view === undefined) throw new Error("Amber Hour to Poland is a page");
  expect(view.delivery.state).toBe(live ? "live" : "preview");
  return view;
}

/** The live view with every grid date fully booked and `nextDate` `days` after the last. */
function allBooked(view: ProductView, days: number | null): ProductView {
  const dates = view.delivery.dates.map((date) => ({
    date: date.date,
    selectable: false,
    reasonKey: FULLY_BOOKED_REASON_KEY,
    occasionKeys: [...date.occasionKeys],
  }));
  const last = dates.at(-1)?.date ?? "";
  const delivery: ProductView["delivery"] = {
    state: view.delivery.state,
    dates,
    noticeKey: "delivery.picker.allBooked",
    ...(view.delivery.timeZone === undefined
      ? {}
      : { timeZone: view.delivery.timeZone }),
    ...(view.delivery.cutoffLocal === undefined
      ? {}
      : { cutoffLocal: view.delivery.cutoffLocal }),
    ...(days === null ? {} : { nextDate: addDays(last, days) }),
  };
  return { ...view, delivery };
}

function render(view: ProductView): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={view.locale}
      messages={loadMessages(view.locale as Locale, [...NAMESPACES])}
      timeZone="UTC"
    >
      <ProductPage
        breadcrumb={<ListingBreadcrumb crumbs={view.breadcrumb} />}
        checkout={{
          entry: checkoutEntryFor(view.delivery.state, {
            environment: "production",
          }),
          action: CHECKOUT_START_PATH,
        }}
        view={view}
      />
    </NextIntlClientProvider>,
  );
}

const decode = (text: string): string =>
  text
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .replaceAll("<!-- -->", "");

/** Every `<button …>` opening tag with its text, in document order. */
function buttons(html: string): { tag: string; text: string }[] {
  return [...html.matchAll(/(<button\b[^>]*>)([\s\S]*?)<\/button>/gu)].map(
    (match) => ({
      tag: match[1] ?? "",
      text: decode((match[2] ?? "").replaceAll(/<[^>]+>/gu, "")).trim(),
    }),
  );
}

/** The submits that buy: `name="then"` (the flow's and the bar's). */
const buyControls = (html: string) =>
  buttons(html).filter((button) => button.tag.includes('name="then"'));

/** The opening tag of the docked bar and its subtree, or "" when there is none. */
function bar(html: string): string {
  const start = html.indexOf("data-fo-action-bar=");
  return start === -1 ? "" : html.slice(html.lastIndexOf("<div", start));
}

const messagesOf = (locale: Locale) =>
  createTranslator({
    locale,
    messages: loadMessages(locale, [...NAMESPACES]),
  } as Parameters<typeof createTranslator>[0]) as unknown as (
    key: string,
    values?: Record<string, string>,
  ) => string;

describe("spec 009 AC-39 (T-46 unit half): the message goes only in the buy form's POST", () => {
  for (const locale of LOCALES) {
    it(`${locale}: every buy control posts the buy form, which holds \`cardMessage\`, to the start route; no GET submit`, async () => {
      for (const view of [
        await viewOf(locale, true),
        await viewOf(locale, false),
      ]) {
        const html = render(view);
        const where = `${locale} ${view.delivery.state}`;
        const form = /<form\b[^>]*>[\s\S]*?<\/form>/u.exec(html)?.[0] ?? "";
        const open = /^<form\b[^>]*>/u.exec(form)?.[0] ?? "";
        expect(open, where).toContain(`id="${BUY_FORM_ID}"`);
        expect(open, where).toContain('method="post"');
        expect(open, where).toContain(`action="${PRODUCT_SELECT_PATH}"`);
        expect(form, where).toMatch(/<textarea\b[^>]*\sname="cardMessage"/u);
        const controls = buyControls(html);
        expect(controls.length, where).toBeGreaterThan(0);
        for (const { tag } of controls) {
          expect(tag, where).toContain('formMethod="post"');
          expect(tag, where).toContain(`formAction="${CHECKOUT_START_PATH}"`);
          // Inside the form, or a twin naming it by `form=`.
          expect(
            form.includes(tag) || tag.includes(`form="${BUY_FORM_ID}"`),
            where,
          ).toBe(true);
        }
        expect(html, where).not.toMatch(/(?:formM|m)ethod="get"/iu);
      }
    });
  }

  it("the no-JavaScript update control is the form's own submit, so it posts to the select route", async () => {
    const html = render(await viewOf("en", true));
    const form = /<form\b[^>]*>[\s\S]*?<\/form>/u.exec(html)?.[0] ?? "";
    const own = buttons(form).filter(
      (button) => !button.tag.includes("formAction="),
    );
    expect(own.map((button) => button.text)).toEqual(["Use this date"]);
    expect(own[0]?.tag).toContain('type="submit"');
  });
});

describe("spec 009 AC-40 (T-47 unit half): the card field comes after the dates and before every buy control", () => {
  for (const live of [true, false]) {
    it(`${live ? "live" : "preview"}: picker, card fieldset, textarea, then the first buy control, in DOM order`, async () => {
      for (const locale of LOCALES) {
        const html = render(await viewOf(locale, live));
        const picker = html.indexOf("data-fo-picker-state=");
        const card = html.indexOf("data-fo-pdp-card=");
        const textarea = html.indexOf("<textarea");
        const firstBuy = html.indexOf(buyControls(html)[0]?.tag ?? "!");
        expect(picker, locale).toBeGreaterThan(-1);
        expect(card, locale).toBeGreaterThan(picker);
        expect(textarea, locale).toBeGreaterThan(card);
        expect(firstBuy, locale).toBeGreaterThan(textarea);
        // The card fieldset closes before the action block opens.
        expect(
          html.indexOf("data-fo-pdp-action", card),
          locale,
        ).toBeGreaterThan(html.indexOf("</fieldset>", textarea));
        for (const { tag } of buyControls(html)) {
          expect(html.indexOf(tag), locale).toBeGreaterThan(textarea);
        }
      }
    });
  }
});

describe("spec 009 AC-41 (T-48 unit half): no purchase control without a date", () => {
  it("preview with the demo: “Try a demo order”, the state line, and no “Add to basket” in the flow or the bar", async () => {
    for (const locale of LOCALES) {
      const view = await viewOf(locale, false);
      const t = messagesOf(locale);
      const html = render(view);
      const controls = buyControls(html).map((button) => button.text);
      expect(controls, locale).toEqual([
        t("product.entry.demo"),
        t("product.entry.demo"),
      ]);
      expect(decode(html), locale).not.toContain(
        t("product.entry.addToBasket"),
      );
      expect(
        buyControls(bar(html)).map((button) => button.text),
        locale,
      ).toEqual([t("product.entry.demo")]);
      const country = /<b class="text-ink">([^<]+)<\/b>/u.exec(html)?.[1] ?? "";
      expect(decode(html), locale).toContain(
        t("delivery.picker.preview", { country: decode(country) }),
      );
    }
  });

  it("live, every date fully booked, the next date 20 days after the window: no purchase control, no bar, and the line naming that date", async () => {
    for (const locale of LOCALES) {
      const view = allBooked(await viewOf(locale, true), 20);
      const t = messagesOf(locale);
      const html = render(view);
      expect(buyControls(html), locale).toEqual([]);
      expect(bar(html), locale).toBe("");
      expect(html, locale).not.toContain("data-fo-pdp-status");
      const next = view.delivery.nextDate ?? "";
      const line = /<p[^>]*data-fo-all-booked[^>]*>([\s\S]*?)<\/p>/u.exec(html);
      expect(line?.[0], locale).toContain('role="status"');
      const country = /<b class="text-ink">([^<]+)<\/b>/u.exec(html)?.[1] ?? "";
      expect(decode(line?.[1] ?? ""), locale).toBe(
        t("delivery.picker.allBooked", {
          hasNext: "yes",
          country: decode(country),
          date: formatDate(instantOf(next), locale, "deliveryDate", "UTC"),
        }),
      );
      // The card field and the trust points stay (drawn choice 2).
      expect(html, locale).toContain('name="cardMessage"');
    }
  });

  it("live, every date fully booked, no next date within 60 days: the line without a date", async () => {
    for (const [locale, days] of [
      ["en", NEXT_DATE_SHOWN_DAYS + 1],
      ["pl", null],
    ] as const) {
      const view = allBooked(await viewOf(locale, true), days);
      const t = messagesOf(locale);
      const html = render(view);
      expect(buyControls(html), locale).toEqual([]);
      const line = /<p[^>]*data-fo-all-booked[^>]*>([\s\S]*?)<\/p>/u.exec(html);
      expect(decode(line?.[1] ?? ""), locale).toBe(
        t("delivery.picker.allBooked", {
          hasNext: "no",
          country: "",
          date: "",
        }),
      );
    }
  });

  it("live with one selectable date: the continue label and “Add to basket”, in the flow and in the bar", async () => {
    for (const locale of LOCALES) {
      const view = await viewOf(locale, true);
      const one = {
        ...view,
        delivery: {
          ...view.delivery,
          dates: view.delivery.dates.map((date, index) =>
            index === 0 || !date.selectable
              ? date
              : {
                  date: date.date,
                  selectable: false,
                  reasonKey: FULLY_BOOKED_REASON_KEY,
                  occasionKeys: [...date.occasionKeys],
                },
          ),
        },
      };
      expect(
        one.delivery.dates.filter((date) => date.selectable),
        locale,
      ).toHaveLength(1);
      const html = render(one);
      const values = buyControls(html).map(
        (button) => /value="([^"]+)"/u.exec(button.tag)?.[1],
      );
      expect(values, locale).toEqual([
        "checkout",
        "basket",
        "basket",
        "checkout",
      ]);
      expect(
        buyControls(bar(html)).map(
          (button) => /value="([^"]+)"/u.exec(button.tag)?.[1],
        ),
        locale,
      ).toEqual(["basket", "checkout"]);
      expect(html, locale).not.toMatch(/<button[^>]*disabled/u);
    }
  });

  it("decides from the view model alone: `continue` needs `live` and a selectable date, `demo` is the route's", () => {
    const dates = (selectable: boolean) => [
      { date: "2027-03-02", selectable, occasionKeys: [] },
    ];
    const delivery = (
      state: "live" | "preview" | "unavailable",
      selectable: boolean,
    ) =>
      ({
        delivery: { state, dates: dates(selectable), noticeKey: "x" },
      }) as unknown as Pick<ProductView, "delivery">;
    expect(purchaseControls(delivery("live", true), "continue")).toBe(
      "continue",
    );
    expect(purchaseControls(delivery("live", false), "continue")).toBe("none");
    expect(purchaseControls(delivery("preview", false), "demo")).toBe("demo");
    expect(purchaseControls(delivery("preview", false), "none")).toBe("none");
    expect(purchaseControls(delivery("live", true), undefined)).toBe("none");
  });

  it("names the next date only within 60 days after the grid's last date", () => {
    const grid = [{ date: "2027-03-14", selectable: false, occasionKeys: [] }];
    const at = (nextDate: string) => shownNextDate({ dates: grid, nextDate });
    expect(at("2027-03-15")).toBe("2027-03-15");
    expect(at(addDays("2027-03-14", NEXT_DATE_SHOWN_DAYS))).toBe(
      addDays("2027-03-14", NEXT_DATE_SHOWN_DAYS),
    );
    expect(at(addDays("2027-03-14", NEXT_DATE_SHOWN_DAYS + 1))).toBeUndefined();
    // Across the spring DST change (28 March 2027 in Europe): still calendar days.
    expect(at("2027-05-13")).toBe("2027-05-13");
    expect(at("2027-05-14")).toBeUndefined();
    expect(shownNextDate({ dates: grid })).toBeUndefined();
  });
});
