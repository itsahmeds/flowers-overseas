/**
 * The header's Destinations panel laid out at featured size (spec 051 §2.5, AC-21; T-21's render
 * half; TASK-661), as the `d051` block of `docs/design/wireframes/chrome-desktop.dc.html` draws it:
 *
 *  - seven featured destinations (today): one "Opening soon" column in two sub-columns, as built
 *    (spec 004 item 5), so the committed header is unchanged;
 *  - 28 featured (the fixture): the same column in **four sub-columns of seven**, read down, from
 *    `md`, spanning four grid tracks, so the panel stays one screen high at 1440 (a new column
 *    count above 14 entries);
 *  - none featured: "All destinations" alone, no heading;
 *  - the phone Menu's accordion folds every column into one (`chrome-mobile.dc.html`: "28: one long
 *    column"), so the four-column classes apply from `md` only.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NextIntlClientProvider } from "next-intl";

import { activeCountries, countryConfig } from "../../src/config/countries.ts";
import {
  type MegaMenuData,
  megaMenuModel,
} from "../../src/modules/catalog/index.ts";
import { committedMegaMenuData } from "../../src/modules/catalog/mega-menu.ts";
import { localePath, loadMessages } from "../../src/modules/i18n/index.ts";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";
import {
  MegaMenuAccordions,
  MegaMenuNav,
} from "../../src/modules/ui/layout/MegaMenu.tsx";
import type { MegaMenuModel } from "../../src/modules/ui/layout/mega-model.ts";

const NOW = new Date("2026-10-25T09:00:00Z");

function render(model: MegaMenuModel, locale = "en-gb"): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, MESSAGE_NAMESPACES)}
      timeZone="UTC"
    >
      <MegaMenuNav locale={locale} model={model} navLabel="Categories" />
      <MegaMenuAccordions locale={locale} model={model} />
    </NextIntlClientProvider>,
  );
}

/** The desktop panel's markup, `data-fo-mega-panel="destinations"` to its `</details>`. */
function desktopPanel(html: string): string {
  const start = html.indexOf('data-fo-mega-panel="destinations"');
  return html.slice(start, html.indexOf("</details>", start));
}

/** The phone accordion's markup for Destinations. */
function accordion(html: string): string {
  const start = html.indexOf('data-fo-menu-accordion="destinations"');
  return html.slice(start, html.indexOf("</details>", start));
}

/** The class attribute of the first element carrying `marker`, in `markup`. */
function classOf(markup: string, marker: string): string {
  const at = markup.indexOf(marker);
  const open = markup.lastIndexOf("<", at);
  return /class="([^"]*)"/u.exec(markup.slice(open, at))?.[1] ?? "";
}

/** The `<ul>` right after the "Opening soon" column's heading. */
function listClass(markup: string): string {
  const column = markup.indexOf('data-fo-mega-column="soon"');
  const ul = markup.indexOf("<ul", column);
  return /class="([^"]*)"/u.exec(markup.slice(ul))?.[1] ?? "";
}

async function model(data?: MegaMenuData): Promise<MegaMenuModel> {
  return megaMenuModel("en-gb", null, {
    now: NOW,
    ...(data === undefined ? {} : { data }),
  });
}

const EVERY_GUIDE_FEATURED: MegaMenuData = {
  ...committedMegaMenuData,
  corridors: (locale) =>
    activeCountries().map((country) => ({
      iso2: country.iso2,
      path: localePath(locale, "destinations", country.iso2.toLowerCase()),
      nameKey: countryConfig(country.iso2).nameKey,
      open: false,
      sortWeight: country.sortWeight,
    })),
  featured: async () => activeCountries().map((country) => country.iso2),
};

describe("the Destinations panel's columns (AC-21)", () => {
  it("draws the seven featured as built: one column, two sub-columns, two grid tracks of three", async () => {
    const panel = desktopPanel(render(await model()));
    expect(panel.match(/data-fo-mega-entry="destination:/gu)).toHaveLength(7);
    expect(classOf(panel, 'data-fo-mega-column="soon"')).toBe("col-span-2");
    expect(listClass(panel)).toBe(
      "m-0 grid list-none p-0 grid-cols-2 gap-x-[20px]",
    );
    expect(panel).toContain("grid-cols-3 col-span-12");
  });

  it("draws 28 featured in four sub-columns read down, across four grid tracks, from md", async () => {
    const panel = desktopPanel(render(await model(EVERY_GUIDE_FEATURED)));
    expect(panel.match(/data-fo-mega-entry="destination:/gu)).toHaveLength(28);
    expect(classOf(panel, 'data-fo-mega-column="soon"')).toBe("col-span-4");
    expect(listClass(panel)).toBe(
      "m-0 grid list-none p-0 md:block md:columns-4 md:gap-x-[28px]",
    );
    expect(panel).toContain("grid-cols-4 col-span-12");
    // Each entry stays whole inside its sub-column.
    expect(panel.match(/<li class="md:break-inside-avoid">/gu)).toHaveLength(
      28,
    );
  });

  it("folds the 28 into one column in the phone Menu (the four-column classes are md-only)", async () => {
    const menu = accordion(render(await model(EVERY_GUIDE_FEATURED)));
    expect(menu.match(/data-fo-mega-entry="destination:/gu)).toHaveLength(28);
    expect(listClass(menu)).not.toMatch(/(^| )(columns-|block)/u);
  });

  it("with none featured draws All destinations alone, no heading", async () => {
    const none: MegaMenuData = {
      ...committedMegaMenuData,
      featured: async () => [],
    };
    const panel = desktopPanel(render(await model(none)));
    expect(panel).not.toContain("data-fo-mega-column=");
    expect(panel).not.toContain("<h3");
    expect(panel.match(/data-fo-mega-entry="/gu)).toHaveLength(1);
    expect(panel).toContain('data-fo-mega-entry="all-destinations"');
  });
});
