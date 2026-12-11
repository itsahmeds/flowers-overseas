/**
 * The phone chrome and the phone primitives, repository half (spec 004 §14 A24 clauses 3 and 4;
 * AC-47, AC-48, AC-49, AC-50; T-52 to T-55; TASK-195).
 *
 * What a server render can prove, so that the e2e suites (`tests/e2e/phone-chrome.spec.ts`,
 * `tests/e2e/action-bar.spec.ts`) only measure what needs a browser:
 *
 *  - **the Menu** is a native `<details>`/`<summary>` (it opens with JavaScript off), `md:hidden`,
 *    and holds exactly the header's published links, Send flowers, spec 003's `LocaleSwitcher`
 *    markup, the currency chip's text and label, and the help line, every target 44 px or more;
 *  - **below `md` the header draws two controls**: the strip, the chip row and the pill are
 *    `max-md:hidden`, so only the logo and the summary remain (T-52 red with the strip shown);
 *  - **the back link** names and links the trail's last ancestor, the trail stays in the HTML
 *    and exactly one of the two carries the breakpoint's `hidden` (T-55's contract half);
 *  - **the bar's rules** live in `globals.css`: card white, the safe area in its block size and
 *    padding, the document's foot padded while a bar is on the page, the fixed consent sheet
 *    standing on it (T-53's stylesheet half);
 *  - **the segmented control** is a fieldset with a legend and native radios (or links with
 *    `aria-current`), and **the scroller** scrolls and is focusable when its items are not.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { NextIntlClientProvider } from "next-intl";

import { COMPANY } from "../../src/config/company.ts";
import { megaMenuModel } from "../../src/modules/catalog";
import { loadMessages, localePath } from "../../src/modules/i18n";
import {
  type MegaMenuModel,
  panelEntries,
} from "../../src/modules/ui/layout/mega-model.ts";
import { SiteHeader } from "../../src/modules/ui/layout/SiteHeader.tsx";
import {
  Breadcrumbs,
  type Crumb,
  breadcrumbAncestor,
} from "../../src/modules/ui/primitives/Breadcrumbs.tsx";
import {
  GalleryDots,
  HorizontalScroller,
} from "../../src/modules/ui/primitives/HorizontalScroller.tsx";
import { SegmentedControl } from "../../src/modules/ui/primitives/SegmentedControl.tsx";
import { StickyActionBar } from "../../src/modules/ui/primitives/StickyActionBar.tsx";
import { withAppliedUtilities } from "./support/applied-utilities.ts";

const LOCALES = ["en", "en-gb", "de", "pl"] as const;
/** The locales the Menu offers: all four since TASK-636 showed `de` and `pl`. */
const SHOWN: readonly string[] = ["en", "en-gb", "de", "pl"];

/** The mega menu each locale's header draws out of context, built once with a fixed clock. */
const MENUS: Record<string, MegaMenuModel> = Object.fromEntries(
  await Promise.all(
    LOCALES.map(
      async (locale) =>
        [
          locale,
          await megaMenuModel(locale, null, {
            now: new Date("2026-10-25T09:00:00Z"),
          }),
        ] as const,
    ),
  ),
);

function renderHeader(locale: string): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, [
        "nav",
        "company",
        "a11y",
        "common",
        "languagePopup",
        "catalog",
        "shop",
        "destinations",
        "media",
      ])}
      timeZone="UTC"
    >
      <SiteHeader
        locale={locale}
        megaMenu={MENUS[locale] ?? { context: null, panels: [] }}
      />
    </NextIntlClientProvider>,
  );
}

/** The `<details data-fo-menu>` element, whole (it nests the six accordions, so by depth). */
function menuOf(html: string): string {
  const start = html.search(/<details[^>]*\sdata-fo-menu=""/u);
  if (start === -1) throw new Error("no Menu in the header");
  const tags = /<details\b|<\/details>/gu;
  tags.lastIndex = start;
  let depth = 0;
  for (let match = tags.exec(html); match !== null; match = tags.exec(html)) {
    depth += match[0] === "</details>" ? -1 : 1;
    if (depth === 0) return html.slice(start, match.index + match[0].length);
  }
  throw new Error("the Menu's <details> never closes");
}

/** The opening tag that contains `marker`. */
function tagWith(html: string, marker: string): string {
  const at = html.indexOf(marker);
  if (at < 0) throw new Error(`no ${marker}`);
  const start = html.lastIndexOf("<", at);
  return html.slice(start, html.indexOf(">", at) + 1);
}

function classOf(tag: string): string {
  return /class="([^"]*)"/u.exec(tag)?.[1] ?? "";
}

function hrefsOf(html: string): string[] {
  return [...html.matchAll(/<a\s[^>]*href="([^"]*)"/g)].map(
    (match) => match[1] ?? "",
  );
}

describe("the phone header (AC-47, T-52's contract half)", () => {
  it("is a native disclosure: `<details>` and `<summary>`, from `md` up not drawn", () => {
    const html = renderHeader("en");
    // The attribute itself, not a prefix of `data-fo-menu-summary` (React drops `true`).
    const details = tagWith(html, 'data-fo-menu=""');
    expect(details.startsWith("<details")).toBe(true);
    expect(classOf(details).split(" ")).toContain("md:hidden");
    // Closed on the server: it opens on activation, with or without JavaScript.
    expect(details).not.toMatch(/\sopen\b/u);
    const summary = tagWith(html, "data-fo-menu-summary");
    expect(summary.startsWith("<summary")).toBe(true);
    expect(classOf(summary)).toContain("min-h-(--target-min)");
    expect(menuOf(html)).toMatch(
      /<summary[^>]*>[\s\S]*>Menu<\/span>[\s\S]*<\/summary>/u,
    );
  });

  it("leaves the logo and the summary as the only controls below `md`: the strip and the item row are `max-md:hidden`", () => {
    for (const locale of LOCALES) {
      const html = renderHeader(locale);
      for (const marker of [
        "data-fo-utility",
        'data-fo-header-band="categories"',
      ]) {
        expect(
          classOf(tagWith(html, marker)).split(" "),
          `${locale} ${marker}`,
        ).toContain("max-md:hidden");
      }
      // The logo is not hidden at any width.
      expect(classOf(tagWith(html, "data-fo-header-logo"))).not.toMatch(
        /\bhidden\b/u,
      );
    }
  });

  it("holds the six items as accordions with the desktop panels' entries, in order, and no image (AC-104)", () => {
    for (const locale of LOCALES) {
      const html = renderHeader(locale);
      const menu = menuOf(html);
      const model = MENUS[locale];
      expect(model?.panels.length, locale).toBe(6);
      const accordions = [
        ...menu.matchAll(/<details[^>]*data-fo-menu-accordion="([^"]*)"/g),
      ].map((match) => match[1]);
      expect(accordions, locale).toEqual(
        model?.panels.map((panel) => panel.id),
      );
      // Every accordion closed on the server; each opens with JavaScript off.
      expect(menu, locale).not.toMatch(/<details[^>]*\sopen[\s=>]/u);
      // The entries equal the desktop panels' on the same page, in the same order.
      const entries = (markup: string): string[] =>
        [...markup.matchAll(/data-fo-mega-entry="([^"]*)"/g)].map(
          (match) => match[1] ?? "",
        );
      const desktop = html.slice(
        html.search(/<nav[^>]*data-fo-mega-context=/u),
        html.search(/<details[^>]*\sdata-fo-menu=""/u),
      );
      expect(entries(menu), locale).toEqual(entries(desktop));
      expect(entries(menu), locale).toEqual(
        (model?.panels ?? []).flatMap((panel) =>
          panelEntries(panel).map((entry) => entry.id),
        ),
      );
      // No image in the Menu: no `<img>`, no `<picture>`, no featured card.
      expect(menu, locale).not.toMatch(
        /<img\b|<picture\b|data-fo-mega-featured/u,
      );
      // The accordions follow the summary and lead the panel, before the switcher.
      expect(menu.indexOf("data-fo-mega-accordions"), locale).toBeLessThan(
        menu.indexOf("data-fo-menu-switcher"),
      );
    }
  });

  it("holds the shown locales' switcher as spec 003 renders it, the currency chip and the help line", () => {
    for (const locale of LOCALES) {
      const menu = menuOf(renderHeader(locale));
      const hrefs = hrefsOf(menu);
      // Spec 004 §14 A-founder-2026-10-24a item 5 (Q-24d): no Send flowers in the Menu.
      expect(hrefs, locale).not.toContain(`${localePath(locale, "home")}#send`);
      // Spec 041 §14 A-founder-2026-10-14d (AC-34): the help line opens WhatsApp, never `tel:`.
      expect(hrefs, locale).toContain(
        `https://wa.me/${COMPANY.contact.phoneE164.slice(1)}`,
      );
      expect(
        hrefs.filter((href) => href.startsWith("tel:")),
        locale,
      ).toEqual([]);
      // Spec 004 §14 A-founder-2026-10-14e (T-52's Menu case): the language links of
      // `shownLocales()`, all four launch locales since TASK-636.
      for (const other of SHOWN.filter((code) => code !== locale)) {
        expect(hrefs, `${locale} → ${other}`).toContain(
          localePath(other, "home"),
        );
      }
      // Spec 003 AC-3: the switcher's own markup, mounted, not restyled at the source.
      const switcher = menu.slice(
        menu.indexOf("data-fo-menu-switcher"),
        menu.indexOf("</nav>", menu.indexOf("data-fo-menu-switcher")),
      );
      expect(switcher).toMatch(/<nav aria-label="[^"]+"><ul><li>/u);
      expect([...switcher.matchAll(/<li>/g)], locale).toHaveLength(
        SHOWN.length,
      );
      if (SHOWN.includes(locale)) {
        expect(switcher).toContain('aria-current="page"');
      } else {
        expect(switcher).not.toContain('aria-current="page"');
      }
      // AC-8: the same text and label as the strip's chip.
      const strip = tagWith(renderHeader(locale), "data-fo-header-currency");
      const chip = tagWith(menu, "data-fo-menu-currency");
      expect(/aria-label="([^"]*)"/u.exec(chip)?.[1]).toBe(
        /aria-label="([^"]*)"/u.exec(strip)?.[1],
      );
    }
  });

  it("gives every interactive element in the panel at least 44 px, the switcher's current entry included", () => {
    const menu = menuOf(withAppliedUtilities(renderHeader("en")));
    const panel = menu.slice(menu.indexOf("data-fo-menu-panel"));
    const switcherAt = panel.indexOf("data-fo-menu-switcher");
    const switcherEnd = panel.indexOf("</nav>", switcherAt);
    const wrapper = classOf(tagWith(panel, "data-fo-menu-switcher"));
    // Every link and the current-locale entry, each with where it sits in the panel.
    const elements = [
      ...panel.matchAll(
        /<(?:a\s[^>]*|[a-z]+\s[^>]*aria-current="[^"]*"[^>]*)>/gu,
      ),
    ].map((match) => ({ tag: match[0], at: match.index }));
    // Every menu entry (all links out of context), `For florists` (spec 011 AC-9; TASK-210), the
    // three sibling shown locales (TASK-636), the current locale, the help line.
    const entries = (MENUS.en?.panels ?? []).flatMap((item) =>
      panelEntries(item),
    );
    expect(entries.every((entry) => entry.kind !== "facet")).toBe(true);
    expect(elements).toHaveLength(entries.length + 1 + 3 + 1 + 1);
    expect(
      elements.filter(({ tag }) => tag.includes('href="/en/for-florists"')),
    ).toHaveLength(1);
    expect(
      elements.filter(({ tag }) => tag.includes('href="https://wa.me/')),
    ).toHaveLength(1);
    expect(
      elements.filter(({ tag }) => tag.includes("aria-current")),
    ).toHaveLength(1);
    for (const { tag, at } of elements) {
      const own =
        /min-h-\[52px\]|min-h-\(--target-min\)|min-h-\(--control-send\)/u.test(
          classOf(tag),
        );
      const inSwitcher = at > switcherAt && at < switcherEnd;
      // Inside an accordion the rows share the desktop panel's markup (AC-103) and take the 44 px
      // target from the accordion body's rule.
      const body = panel.lastIndexOf("data-fo-menu-accordion=", at);
      const inAccordion =
        body !== -1 &&
        at < panel.indexOf("</details>", body) &&
        /\[&amp;_li&gt;a\]:min-h-\(--target-min\)/u.test(panel.slice(body, at));
      // Inside the switcher the size comes from the wrapper's rule for that element kind.
      // (`&` arrives HTML-escaped in the class attribute.)
      const rule = tag.includes("aria-current")
        ? "[&amp;_[aria-current]]:min-h-(--target-min)"
        : "[&amp;_a]:min-h-(--target-min)";
      expect(
        own || inAccordion || (inSwitcher && wrapper.includes(rule)),
        tag,
      ).toBe(true);
    }
  });

  it("names the open summary with the reviewed close label and draws a close mark, by CSS alone (A-founder-2026-10-19c clause 3)", () => {
    const menu = menuOf(withAppliedUtilities(renderHeader("en")));
    const summary = /<summary[\s\S]*?<\/summary>/u.exec(menu)?.[0] ?? "";
    // Closed: the bars and "Menu" show; the mark and "Close" are `display: none`, so they are out
    // of the accessibility tree and the name is "Menu". Open (`group-open:`): the reverse.
    expect(summary).toMatch(
      /<span class="group-open:hidden">Menu<\/span><span class="hidden group-open:inline" data-fo-menu-close="">Close<\/span><\/summary>$/u,
    );
    const mark = classOf(tagWith(summary, "data-fo-menu-close-mark")).split(
      " ",
    );
    expect(mark).toEqual(
      expect.arrayContaining(["hidden", "group-open:block"]),
    );
    expect(tagWith(summary, "data-fo-menu-close-mark")).toContain(
      'aria-hidden="true"',
    );
    // The bars hide when open, so only one mark is ever drawn.
    expect(summary).toMatch(
      /<span aria-hidden="true" class="relative block h-\[12px\] w-\[18px\] [^"]*group-open:hidden/u,
    );
    // `languagePopup.close` is "Close" in `en` (no new key, copy headroom zero).
    expect(menuOf(renderHeader("en-gb"))).toContain(">Close</span></summary>");
  });

  it("reads the Menu's close label from a drafted key, so `de` and `pl` show no English (QA-11, TASK-535)", () => {
    // `consent.*` is never machine-drafted (spec 003 §14 A15 clause 4), so the Menu, which is not
    // consent copy, read English on `/de` and `/pl` while it borrowed `consent.close`.
    const close = (locale: string): string =>
      /data-fo-menu-close="">([^<]*)<\/span><\/summary>/u.exec(
        menuOf(renderHeader(locale)),
      )?.[1] ?? "";
    expect(close("de")).toBe("Schließen");
    expect(close("pl")).toBe("Zamknij");
  });

  it("carries a scrim below the 65 px header that is not drawn until the motion module runs", () => {
    const menu = menuOf(renderHeader("en"));
    const scrim = tagWith(menu, "data-fo-menu-scrim");
    expect(scrim.startsWith("<div")).toBe(true);
    expect(scrim).toContain('aria-hidden="true"');
    expect(classOf(scrim).split(" ").sort()).toEqual(
      [
        "bg-scrim",
        "bottom-0",
        "end-0",
        "fixed",
        "hidden",
        "start-0",
        // TASK-520 put the search field's row under the 65 px header: 122 px in all.
        "top-[122px]",
      ].sort(),
    );
    // Before the panel, so the panel paints over it.
    expect(menu.indexOf("data-fo-menu-scrim")).toBeLessThan(
      menu.indexOf("data-fo-menu-panel"),
    );
    // Drawn only with the module's mark on `<html>`. The header is lifted over the docked bar
    // whenever the Menu is open, module or not (TASK-383): with JavaScript off the accordions run
    // to the sheet's foot, under the bar.
    expect(CSS).toMatch(
      /html\[data-fo-motion\] details\[data-fo-menu\]\[open\] \[data-fo-menu-scrim\] \{\s*display: block;\s*\}/u,
    );
    expect(CSS).toMatch(
      /(?:^|\n)\[data-fo-header\]:has\(details\[data-fo-menu\]\[open\]\) \{\s*z-index: var\(--layer-overlay\);\s*\}/u,
    );
  });

  it("is a panel that scrolls inside itself from the 64 px row's foot, over the search row (QA-30)", () => {
    const panel = classOf(tagWith(renderHeader("en"), "data-fo-menu-panel"))
      .split(" ")
      .filter((name) => /^(?:top-|max-h-|overflow-y-)/u.test(name))
      .sort();
    // TASK-533: over the header's search row, so the Menu's own form is the one field on screen.
    expect(panel).toEqual(
      ["max-h-[calc(100dvh-64px)]", "overflow-y-auto", "top-[64px]"].sort(),
    );
    // The covered row's field leaves the screen and the tab order while the Menu is open.
    expect(CSS).toMatch(
      /@media \(width < 48rem\) \{\s*\[data-fo-header\]:has\(details\[data-fo-menu\]\[open\]\)\s+\[data-fo-header-search-field\] \{\s*visibility: hidden;\s*\}\s*\}/u,
    );
  });
});

const TRAIL: readonly Crumb[] = [
  { key: "home", label: "Home", href: "/en" },
  { key: "destinations", label: "Destinations", href: "/en/send-flowers-to" },
  { key: "poland", label: "Poland", href: "/en/send-flowers-to/poland" },
  { key: "flowers", label: "Flowers", current: true },
];

function renderTrail(
  crumbs: readonly Crumb[],
  phone?: "back" | "trail",
): string {
  return renderToStaticMarkup(
    <Breadcrumbs
      crumbs={crumbs}
      label="Breadcrumb"
      {...(phone === undefined ? {} : { phone })}
    />,
  );
}

describe("the back link and the trail (AC-50, AC-32's phone half, T-55's contract half)", () => {
  it("names and links the trail's last ancestor", () => {
    expect(breadcrumbAncestor(TRAIL)?.key).toBe("poland");
    // The last ancestor **with a page**: a text crumb is passed over (review ruling, PR 208).
    expect(
      breadcrumbAncestor([
        { key: "home", label: "Home", href: "/en" },
        { key: "flowers", label: "Flowers" },
        { key: "roses", label: "Roses", current: true },
      ])?.key,
    ).toBe("home");
    const html = renderTrail(TRAIL);
    const back = tagWith(html, "data-fo-back-link");
    expect(back).toContain('href="/en/send-flowers-to/poland"');
    expect(html).toMatch(/data-fo-back-link[^>]*>[\s\S]*?Poland<\/a>/u);
  });

  it("keeps every crumb of the trail in the HTML, hides it below `md` and the back link from `md` up", () => {
    const html = renderTrail(TRAIL);
    const trail = html.slice(
      html.indexOf("data-fo-breadcrumb-trail"),
      html.indexOf("</ol>"),
    );
    for (const crumb of TRAIL) expect(trail).toContain(String(crumb.label));
    expect(
      classOf(tagWith(html, "data-fo-breadcrumb-trail")).split(" "),
    ).toContain("max-md:hidden");
    const back = classOf(tagWith(html, "data-fo-back-link")).split(" ");
    expect(back).toContain("md:hidden");
    expect(back).toContain("min-h-(--target-min)");
  });

  it("sits 14 px under the header below `md` and 20 px from `md` up", () => {
    const nav = classOf(tagWith(renderTrail(TRAIL), "data-fo-breadcrumb"));
    expect(nav.split(" ")).toEqual(
      expect.arrayContaining(["mt-[14px]", "md:mt-(--space-md2)"]),
    );
  });

  it("draws the chevron as the mirrored icon turned to the start, never a character", () => {
    const html = renderTrail(TRAIL);
    const link = html.slice(html.indexOf("data-fo-back-link"));
    const svg = tagWith(link, "<svg");
    expect(classOf(svg)).toContain("mirror-in-rtl");
    expect(classOf(svg)).toContain("-scale-x-100");
    expect(link).not.toMatch(/[‹<]\s*Poland/u);
  });

  it('draws no back link on the product page (`phone="trail"`), and keeps its trail displayed', () => {
    const html = renderTrail(TRAIL, "trail");
    expect(html).not.toContain("data-fo-back-link");
    expect(classOf(tagWith(html, "data-fo-breadcrumb-trail"))).not.toContain(
      "hidden",
    );
  });

  it("links back to the last ancestor that has a page when the nearest one is text (the category hub)", () => {
    const html = renderTrail([
      { key: "home", label: "Home", href: "/en" },
      { key: "flowers", label: "Flowers" },
      { key: "roses", label: "Roses", current: true },
    ]);
    expect(tagWith(html, "data-fo-back-link")).toContain('href="/en"');
    expect(html).toMatch(/data-fo-back-link[^>]*>[\s\S]*?Home<\/a>/u);
    expect(
      classOf(tagWith(html, "data-fo-breadcrumb-trail")).split(" "),
    ).toContain("max-md:hidden");
  });

  it("keeps the trail displayed only when no ancestor has a page", () => {
    const html = renderTrail([
      { key: "flowers", label: "Flowers" },
      { key: "roses", label: "Roses", current: true },
    ]);
    expect(html).not.toContain("data-fo-back-link");
    expect(classOf(tagWith(html, "data-fo-breadcrumb-trail"))).not.toContain(
      "hidden",
    );
  });
});

const CSS = readFileSync(
  resolve(import.meta.dirname, "../../src/app/globals.css"),
  "utf8",
);

/** The body of the first block that opens with `selector {`. */
function block(selector: string): string {
  const start = CSS.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no ${selector} block`);
  let depth = 0;
  for (let index = CSS.indexOf("{", start); index < CSS.length; index += 1) {
    if (CSS[index] === "{") depth += 1;
    if (CSS[index] === "}") depth -= 1;
    if (depth === 0) return CSS.slice(start, index + 1);
  }
  throw new Error(`unclosed ${selector}`);
}

describe("short screens (A-founder-2026-10-19c clause 5, AC-47, AC-48; T-52, T-53 stylesheet half)", () => {
  const short = block("@media (max-height: 500px)");

  it("unsticks the header and does not draw the docked bar under 500 px tall, at any width", () => {
    expect(short).toMatch(/\[data-fo-header\] \{\s*position: relative;\s*\}/u);
    expect(short).toMatch(/\[data-fo-action-bar\] \{\s*display: none;\s*\}/u);
    // With the bar gone, its foot padding and the consent sheet's lift go too.
    expect(short).toMatch(
      /body:has\(\[data-fo-action-bar\]\) \{\s*padding-block-end: 0;\s*\}/u,
    );
    expect(short).toMatch(
      /body:has\(\[data-fo-action-bar\]\) \[data-fo-consent-sheet="fixed"\] \{\s*inset-block-end: 0;\s*\}/u,
    );
  });

  it("comes after the bar's phone rules, so it wins them, and is the only height query", () => {
    expect(CSS.indexOf("@media (max-height: 500px)")).toBeGreaterThan(
      CSS.indexOf("@media (width < 48rem) {\n  body:has([data-fo-action-bar])"),
    );
    expect(CSS.match(/max-height: 500px/gu)).toHaveLength(1);
  });
});

describe("the sticky action bar (AC-48, T-53's stylesheet half)", () => {
  it("is opaque card white, fixed to the foot, with the safe area in its block size and its block-end padding", () => {
    const bar = block("@utility action-bar");
    expect(bar).toContain("position: fixed;");
    expect(bar).toContain("inset-block-end: 0;");
    expect(bar).toContain("background-color: var(--color-card);");
    expect(bar).toMatch(
      /block-size: calc\(76px \+ env\(safe-area-inset-bottom\)\);/u,
    );
    expect(bar).toMatch(
      /padding-block: 10px calc\(14px \+ env\(safe-area-inset-bottom\)\);/u,
    );
    // Hidden by a transform, so showing or hiding it moves no layout.
    expect(bar).toMatch(
      /\[data-fo-action-bar="hidden"\][^}]*translate: 0 100%/u,
    );
  });

  it("pads the document's foot by the bar plus the safe area, and stands the fixed consent sheet on it, below `md`", () => {
    const phone = block("@media (width < 48rem)");
    expect(phone).toMatch(
      /body:has\(\[data-fo-action-bar\]\) \{\s*padding-block-end: calc\(76px \+ env\(safe-area-inset-bottom\)\);/u,
    );
    // On the bar in either state: scoping it to `="shown"` moves the fixed sheet by an `inset`
    // change each time the bar toggles, a layout shift (T-53's CLS case measured 0.19).
    expect(phone).toMatch(
      /body:has\(\[data-fo-action-bar\]\) \[data-fo-consent-sheet="fixed"\] \{\s*inset-block-end: calc\(76px \+ env\(safe-area-inset-bottom\)\);/u,
    );
    expect(phone).not.toMatch(/data-fo-action-bar="/u);
  });

  it("renders the action and the caller's price, phone only, and formats nothing", () => {
    const html = renderToStaticMarkup(
      <StickyActionBar
        action={{ href: "#buy", label: "Continue" }}
        price={{ amount: "€55.90", caption: "Medium" }}
      />,
    );
    const root = classOf(tagWith(html, "data-fo-action-bar"));
    expect(root.split(" ")).toEqual(
      expect.arrayContaining(["action-bar", "md:hidden"]),
    );
    expect(html).toContain('data-fo-action-bar="shown"');
    expect(html).toMatch(/data-fo-action-bar-price[\s\S]*€55\.90/u);
    expect(html).toContain('href="#buy"');
    const source = readFileSync(
      resolve(
        import.meta.dirname,
        "../../src/modules/ui/primitives/StickyActionBar.tsx",
      ),
      "utf8",
    );
    expect(source).not.toMatch(/formatMoney\(|Intl\./u);
  });

  it("marks the hidden state for the stylesheet", () => {
    const html = renderToStaticMarkup(
      <StickyActionBar action={{ href: "#buy", label: "Continue" }} hidden />,
    );
    expect(html).toContain('data-fo-action-bar="hidden"');
  });

  it("refuses an action that is not an in-page link to its twin in the flow (repeats, never replaces)", () => {
    // The contract is the prop's type (`#${string}`) and a render-time refusal for a value
    // that slips past it, so a bar can never carry the page's only way to an action.
    for (const href of ["/en/checkout", "https://example.com/#buy", "#", ""]) {
      expect(
        () =>
          renderToStaticMarkup(
            <StickyActionBar
              action={{ href: href as `#${string}`, label: "Continue" }}
            />,
          ),
        href,
      ).toThrow(/in-page link/u);
    }
    const html = renderToStaticMarkup(
      <StickyActionBar action={{ href: "#buy", label: "Continue" }} />,
    );
    const links = [...html.matchAll(/<a\s[^>]*href="([^"]*)"/gu)].map(
      (match) => match[1],
    );
    expect(links).toEqual(["#buy"]);
    // No slot for arbitrary children: the action is the one in-page link above.
    const source = readFileSync(
      resolve(
        import.meta.dirname,
        "../../src/modules/ui/primitives/StickyActionBar.tsx",
      ),
      "utf8",
    );
    expect(source).not.toMatch(/readonly children/u);
  });

  it("with submits, draws twins of the page form's submits by its id, the price only when given, and no link (spec 010 AC-5; `d1210`)", () => {
    const submit = {
      form: "buy-form",
      formAction: "/api/checkout/start",
      name: "then",
    } as const;
    const html = renderToStaticMarkup(
      <StickyActionBar
        action={{ href: "#buy", label: "Ordering is not open yet" }}
        price={{ amount: "£44.90", caption: "15 stems" }}
        submits={[
          {
            ...submit,
            value: "basket",
            label: "Add to basket",
            look: "ghost",
            narrow: true,
          },
          {
            ...submit,
            value: "checkout",
            label: "Try a demo order",
            look: "ghost",
          },
        ]}
      />,
    );
    const buttons = [...html.matchAll(/<button\s[^>]*>/gu)].map((m) => m[0]);
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button).toContain('form="buy-form"');
      expect(button).toContain('formAction="/api/checkout/start"');
      expect(button).toContain('type="submit"');
    }
    expect(buttons[0]).toContain('value="basket"');
    expect(buttons[0]).toContain("flex-none");
    expect(buttons[1]).toContain('value="checkout"');
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("Ordering is not open yet");
    // The demo bar of `product-mobile.dc.html` (`d1210`): the size and its price at the start,
    // then the submit.
    expect(html).toMatch(
      /^<div[^>]*data-fo-action-bar="shown"><p[^>]*data-fo-action-bar-price[^>]*><small[^>]*>15 stems<\/small><span[^>]*><span[^>]*data-fo-action-bar-hold[^>]*>£44\.90<\/span><strong[^>]*>£44\.90<\/strong><\/span><\/p><div[^>]*><button/u,
    );
    const bare = renderToStaticMarkup(
      <StickyActionBar
        action={{ href: "#buy", label: "Ordering is not open yet" }}
        submits={[
          { ...submit, value: "checkout", label: "Continue", look: "accent" },
        ]}
      />,
    );
    expect(bare).not.toContain("data-fo-action-bar-price");
  });

  it("holds the price's edge: the amount's cell is sized by an unseen copy set in the fallback faces alone, and the drawn amount adds no width (TASK-677, FONT-2)", () => {
    const html = renderToStaticMarkup(
      <StickyActionBar
        action={{ href: "#buy", label: "Continue" }}
        price={{ amount: "PLN 239.00", caption: "15 stems" }}
      />,
    );
    const hold = tagWith(html, "data-fo-action-bar-hold");
    // Unseen and unread: the price is read once, from the drawn amount.
    expect(hold).toContain('aria-hidden="true"');
    expect(html).toMatch(
      /<span[^>]*data-fo-action-bar-hold[^>]*>PLN 239\.00<\/span><strong[^>]*>PLN 239\.00<\/strong>/u,
    );
    // The drawn amount shares the copy's cell and gives it no width of its own.
    const strong = /<strong[^>]*>/u.exec(html)?.[0] ?? "";
    expect(classOf(strong).split(" ")).toEqual(
      expect.arrayContaining([
        "contain-inline-size",
        "col-start-1",
        "row-start-1",
        "whitespace-nowrap",
      ]),
    );
    // The copy's faces: the display stack's metric-matched fallbacks and nothing a web font
    // could ever swap into, in the same cell, unseen, on one line, with Fraunces' room.
    const rule = block("& [data-fo-action-bar-hold]");
    expect(rule).toMatch(
      /font-family:\s*"displayFont Fallback", "Fraunces Fallback Liberation", "Iowan Old Style",\s*Georgia, serif;/u,
    );
    expect(rule).toMatch(/grid-area: 1 \/ 1;/u);
    expect(rule).toMatch(/visibility: hidden;/u);
    expect(rule).toMatch(/white-space: nowrap;/u);
    expect(rule).toMatch(
      /letter-spacing: calc\(var\(--tracking-display\) \+ 0\.03em\);/u,
    );
  });

  it("refuses a submit that names no form of the page", () => {
    for (const form of ["", "#buy-form", "buy form"]) {
      expect(
        () =>
          renderToStaticMarkup(
            <StickyActionBar
              action={{ href: "#buy", label: "Continue" }}
              submits={[
                {
                  form,
                  formAction: "/api/checkout/start",
                  name: "then",
                  value: "checkout",
                  label: "Continue",
                  look: "accent",
                },
              ]}
            />,
          ),
        form,
      ).toThrow(/page form/u);
    }
  });
});

const OPTIONS = [
  { value: "s", label: "Small", detail: "9 stems" },
  { value: "m", label: "Medium", detail: "15 stems" },
  { value: "l", label: "Large", detail: "25 stems" },
] as const;

describe("the segmented control (AC-49, T-54's contract half)", () => {
  it("is a fieldset with a legend and one native radio per option, the selection `checked`", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        legend="Size"
        name="tier"
        options={OPTIONS}
        selected="m"
      />,
    );
    expect(html).toMatch(/^<fieldset[^>]*><legend[^>]*>Size<\/legend>/u);
    const radios = [...html.matchAll(/<input[^>]*>/g)].map((match) => match[0]);
    expect(radios).toHaveLength(3);
    for (const radio of radios) {
      expect(radio).toContain('type="radio"');
      expect(radio).toContain('name="tier"');
    }
    expect(radios.filter((radio) => /\schecked=""/u.test(radio))).toEqual([
      expect.stringContaining('value="m"'),
    ]);
    for (const label of [...html.matchAll(/<label[^>]*>/g)]) {
      expect(label[0]).toContain("min-h-[52px]");
    }
  });

  it("in its link form marks only the selected option `aria-current`", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        legend="Size"
        options={OPTIONS.map((option) => ({
          ...option,
          href: `?tier=${option.value}`,
        }))}
        selected="l"
      />,
    );
    expect(html).not.toContain("<input");
    const links = [...html.matchAll(/<a[^>]*>/g)].map((match) => match[0]);
    expect(links).toHaveLength(3);
    expect(links.filter((link) => link.includes("aria-current"))).toEqual([
      expect.stringContaining('href="?tier=l"'),
    ]);
    for (const link of links) expect(link).toContain("min-h-[52px]");
  });
});

describe("the horizontal scroller and the gallery dots (AC-49, T-54's contract half)", () => {
  const items = ["a", "b", "c"].map((key) => ({ key, node: key }));

  it("scrolls sideways, is named, and calls itself no carousel", () => {
    const html = renderToStaticMarkup(
      <HorizontalScroller itemsFocusable items={items} label="Dates" />,
    );
    const root = tagWith(html, "data-fo-scroller");
    expect(classOf(root).split(" ")).toContain("overflow-x-auto");
    expect(classOf(root)).not.toMatch(/overflow-(?:x-)?hidden/u);
    expect(root).toContain('aria-label="Dates"');
    expect(html).not.toContain("aria-roledescription");
    // Items that can take focus: the row itself does not.
    expect(root).not.toContain("tabindex");
  });

  it("takes focus itself when no item can", () => {
    const html = renderToStaticMarkup(
      <HorizontalScroller itemsFocusable={false} items={items} label="Dates" />,
    );
    expect(tagWith(html, "data-fo-scroller")).toContain('tabindex="0"');
  });

  it("draws dots only as in-page links with 24 × 24 targets, and none for one image", () => {
    const links = [
      { href: "#p1", label: "Photo 1" },
      { href: "#p2", label: "Photo 2" },
    ] as const;
    const html = renderToStaticMarkup(
      <GalleryDots current={1} label="Photos" links={links} />,
    );
    const anchors = [...html.matchAll(/<a[^>]*>/g)].map((match) => match[0]);
    expect(anchors).toHaveLength(2);
    for (const anchor of anchors) {
      expect(anchor).toMatch(/href="#p\d"/u);
      expect(classOf(anchor).split(" ")).toEqual(
        expect.arrayContaining(["h-[24px]", "w-[24px]"]),
      );
    }
    expect(anchors.filter((anchor) => anchor.includes("aria-current"))).toEqual(
      [expect.stringContaining('href="#p2"')],
    );
    expect(
      renderToStaticMarkup(
        <GalleryDots current={0} label="Photos" links={links.slice(0, 1)} />,
      ),
    ).toBe("");
  });
});

/** Every `.ts`/`.tsx` under `src/`, with its source. */
function sources(dir: string): { path: string; text: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/u.test(entry.name)
      ? [{ path, text: readFileSync(path, "utf8") }]
      : [];
  });
}

/** Whether the module's first statement is the `"use client"` directive (comments skipped). */
function isClientModule(text: string): boolean {
  let rest = text.trimStart();
  for (;;) {
    if (rest.startsWith("//")) {
      const end = rest.indexOf("\n");
      rest = end < 0 ? "" : rest.slice(end + 1).trimStart();
    } else if (rest.startsWith("/*")) {
      const end = rest.indexOf("*/");
      rest = end < 0 ? "" : rest.slice(end + 2).trimStart();
    } else {
      return rest.startsWith('"use client"') || rest.startsWith("'use client'");
    }
  }
}

describe("the Menu's hook survives the server render (PR 208 breaker hole 2)", () => {
  it("writes `data-fo-menu` literally in the server component, never from a client module's export", () => {
    const sheet = readFileSync(
      resolve(import.meta.dirname, "../../src/modules/ui/layout/MenuSheet.tsx"),
      "utf8",
    );
    expect(sheet).toMatch(/^\s*data-fo-menu=""$/mu);
    const escape = readFileSync(
      resolve(
        import.meta.dirname,
        "../../src/modules/ui/motion/MotionIsland.tsx",
      ),
      "utf8",
    );
    expect(isClientModule(escape)).toBe(true);
    // The client module exports the component and nothing else.
    expect(
      [...escape.matchAll(/^export\s+(?:const|function|let)\s+(\w+)/gmu)].map(
        (m) => m[1],
      ),
    ).toEqual(["MotionIsland"]);
  });

  it('no server module under src/ imports a non-component value from a `"use client"` module', () => {
    const root = resolve(import.meta.dirname, "../../src");
    const all = sources(root);
    const clients = new Set(
      all.filter(({ text }) => isClientModule(text)).map(({ path }) => path),
    );
    const offences: string[] = [];
    for (const { path, text } of all) {
      if (clients.has(path)) continue;
      for (const match of text.matchAll(
        /^import\s+(?!type\b)\{([^}]*)\}\s+from\s+"(\.{1,2}\/[^"]+)";/gmu,
      )) {
        const spec = match[2] ?? "";
        const base = resolve(dirname(path), spec);
        const target = [base, `${base}.ts`, `${base}.tsx`].find((candidate) =>
          clients.has(candidate),
        );
        if (target === undefined) continue;
        for (const raw of (match[1] ?? "").split(",")) {
          const name =
            raw
              .trim()
              .replace(/^type\s+/u, "")
              .split(/\s+as\s+/u)[0] ?? "";
          if (name === "" || raw.trim().startsWith("type ")) continue;
          // A component (PascalCase with a lower-case letter) crosses as a client reference,
          // which is what it is for; a constant or a function value does not survive.
          if (!/^[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*$/u.test(name)) {
            offences.push(
              `${path.slice(root.length + 1)}: ${name} from ${spec}`,
            );
          }
        }
      }
    }
    expect(offences).toEqual([]);
  });
});
