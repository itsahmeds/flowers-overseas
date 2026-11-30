/**
 * The header's "Sending to" selector (spec 004 §14 A-founder-2026-10-24a items 3 and 5, AC-88,
 * AC-93; T-94 and T-99 unit halves; TASK-384): the route's `next`, the model the `@header` slot
 * hands the header, and the served HTML in and out of context.
 *
 * The browser halves (the 303's landing page and prices, the basket across the change, the label's
 * layout shift with JavaScript on) are T-94 and T-99's e2e, owed to the later test pass.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NextIntlClientProvider } from "next-intl";

import {
  chooserPicker,
  headerSelectorModel,
  megaMenuModel,
  resolveLocalePath,
  routeChooserNext,
} from "../../src/modules/catalog";
import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import type { HeaderSelectorModel } from "../../src/modules/ui";
import { SELECTOR_LIST_ID } from "../../src/modules/ui/layout/SendingToSelector.tsx";
import { SiteHeader } from "../../src/modules/ui/layout/SiteHeader.tsx";

const nextOf = async (segments: readonly string[]) =>
  routeChooserNext(await resolveLocalePath("en", segments));

describe("the route's `next` (AC-88: the same page in the new country)", () => {
  it("a product page carries its product", async () => {
    expect(await nextOf(["poland", "product", "amber-hour"])).toStrictEqual({
      locale: "en",
      kind: "product",
      sku: "FO-BQ-001",
    });
  });

  it("a country category and its hub carry the category", async () => {
    const hub = await nextOf(["flowers", "roses"]);
    expect(hub).toStrictEqual({ locale: "en", kind: "category", key: "roses" });
    expect(await nextOf(["poland", "flowers", "roses"])).toStrictEqual(hub);
  });

  it("an occasion hub carries the occasion", async () => {
    expect(await nextOf(["occasions", "birthday"])).toStrictEqual({
      locale: "en",
      kind: "occasion",
      key: "birthday",
    });
  });

  it("a shop root and the home carry the empty `next` (the new country's shop root)", async () => {
    expect(await nextOf(["poland", "flowers"])).toStrictEqual({
      locale: "en",
      kind: "home",
    });
    expect(await nextOf([])).toBeUndefined();
  });
});

describe("the model the `@header` slot hands the header", () => {
  it("in context on a product page: the country, the product's choice route and `from`", async () => {
    const model = await headerSelectorModel(
      "en",
      ["poland", "product", "amber-hour"],
      "PL",
    );
    expect(model?.country).toStrictEqual({ code: "pl", name: "Poland" });
    expect(model?.action).toBe("/api/choose/en/product/amber-hour");
    expect(model?.hidden).toStrictEqual([{ name: "from", value: "pl" }]);
  });

  it("out of context: no country, no `from`, the chooser's own buttons and list", async () => {
    const model = await headerSelectorModel("en", ["flowers", "roses"], null);
    const picker = await chooserPicker("en", {
      locale: "en",
      kind: "category",
      key: "roses",
    });
    expect(model).toStrictEqual({ ...picker, country: null, hidden: [] });
    expect(model?.action).toBe("/api/choose/en/flowers/roses");
  });

  it("a route the router does not know asks with the empty `next`", async () => {
    const model = await headerSelectorModel("en", ["choose-country"], null);
    expect(model?.action).toBe("/api/choose/en");
  });

  it("a pseudo-locale draws none", async () => {
    expect(await headerSelectorModel("en-XA", [], null)).toBeUndefined();
  });
});

function header(locale: string, selector: HeaderSelectorModel): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, MESSAGE_NAMESPACES)}
      timeZone="UTC"
    >
      <SiteHeader
        locale={locale}
        megaMenu={{ context: null, panels: [] }}
        selector={selector}
        switcher={null}
      />
    </NextIntlClientProvider>,
  );
}

/** Each `<summary>` text of the selector, in document order (the bar's, then the Menu's). */
const summaries = (html: string): string[] =>
  [...html.matchAll(/data-fo-selector-label="">([^<]*)</gu)].map(
    (match) => match[1] ?? "",
  );

describe("the served selector (AC-93)", () => {
  it("in context reads `nav.sendingTo` with the URL's country, in the bar and the Menu", async () => {
    const model = await headerSelectorModel(
      "en",
      ["poland", "product", "amber-hour"],
      "PL",
    );
    if (model === undefined) throw new Error("no model");
    const html = header("en", model);
    expect(summaries(html)).toStrictEqual([
      "Sending to Poland",
      "Sending to Poland",
    ]);
    // The URL's country's button is pressed; the form posts the product's choice with `from`.
    expect(html.match(/<button[^>]*aria-pressed="true"[^>]*>/gu)).toEqual([
      expect.stringContaining('value="pl"'),
      expect.stringContaining('value="pl"'),
    ]);
    expect(
      html.match(/<form[^>]*action="\/api\/choose\/en\/product\/amber-hour"/gu),
    ).toHaveLength(2);
    expect(
      html.match(/<input type="hidden" name="from" value="pl"\/>/gu),
    ).toHaveLength(2);
  });

  it("out of context reads `nav.sendingToChoose`, with no pressed button", async () => {
    const model = await headerSelectorModel("en", [], null);
    if (model === undefined) throw new Error("no model");
    const html = header("en", model);
    expect(summaries(html)).toStrictEqual([
      "Sending to: choose a country",
      "Sending to: choose a country",
    ]);
    expect(html).not.toContain('aria-pressed="true"');
    expect(html).not.toContain('name="from"');
  });

  it("is a native disclosure in the panels' group, its two forms naming one country list", async () => {
    const model = await headerSelectorModel("en", [], null);
    if (model === undefined) throw new Error("no model");
    const html = header("en", model);
    expect(
      html.match(/<details[^>]*data-fo-selector="(bar|sheet)"[^>]*>/gu),
    ).toEqual([
      expect.stringContaining('name="fo-mega"'),
      expect.stringContaining('name="fo-mega"'),
    ]);
    expect(
      html.match(new RegExp(`<datalist id="${SELECTOR_LIST_ID}"`, "gu")),
    ).toHaveLength(1);
    expect(
      html.match(new RegExp(`list="${SELECTOR_LIST_ID}"`, "gu")),
    ).toHaveLength(2);
    // The served HTML never reads the cookie: the remembered label is the island's, after paint.
    expect(html).not.toContain("fo_dest");
  });

  it("is absent without a model, and the menu model stays the menu's", async () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider
        locale="en"
        messages={loadMessages("en", MESSAGE_NAMESPACES)}
        timeZone="UTC"
      >
        <SiteHeader
          locale="en"
          megaMenu={await megaMenuModel("en", null)}
          switcher={null}
        />
      </NextIntlClientProvider>,
    );
    expect(html).not.toContain("data-fo-selector");
  });
});
