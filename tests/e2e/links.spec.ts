/**
 * **T-16 / AC-14** — the link crawl (spec 004 §6 "Internal links", §9 AC-14, §10 T-16; TASK-054).
 *
 * > "An e2e crawl of every `<a href>` in the header, footer and home of all four locales plus `/`
 * > finds **zero** links to a non-200 URL and zero links to an unpublished `site-links.ts` target;
 * > `robots.txt` still `Disallow: /`; every localised document still `noindex,nofollow` and `/`
 * > still `noindex,follow`."
 *
 * `tests/e2e/header.spec.ts` and `tests/e2e/footer.spec.ts` assert the two chrome halves against
 * the registry; this file is the whole-document crawl that closes the criterion, and it is
 * deliberately written as a crawl rather than as five more registry assertions: the point of
 * AC-14 is that **nothing on a served page** links to a URL that answers anything but 200 — a
 * section added by a later task, a copy edit that pastes an `href`, or a component that renders a
 * `#` placeholder are exactly the faults a registry-shaped test cannot see.
 *
 * Three properties, each with its own failure mode:
 *
 *  1. **Every internal `href` answers 200**, followed with `maxRedirects: 0` so a 308 to a
 *     trailing-slash variant is a failure and not a silently-followed hop. Anchors on the current
 *     page are resolved to their document; `mailto:`/`tel:` are checked for shape only, because
 *     they are not URLs a crawler fetches.
 *  2. **No `href` resolves to an unpublished `site-links.ts` target.** The registry's paths are
 *     computed per locale from the same data the chrome renders from, so publishing a page
 *     (spec 007) flips this from "must not appear" to "may appear" with no edit here.
 *  3. **The index gates are unchanged**: `robots.txt` still disallows everything, each localised
 *     document is `noindex,nofollow`, and `/` is `noindex,follow` (spec 003 AC-7).
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { expect, test, type APIRequestContext } from "@playwright/test";

import { LOCALES } from "@/config/locales";
import { SITE_LINKS, type SiteLink, isPublished } from "@/config/site-links";
// By path and not through the barrel: `@/modules/i18n`'s index re-exports the suggestion
// banner's `next/dynamic` loader, which Playwright's ESM loader cannot resolve outside the Next
// build. `routing.ts` is the URL builder and imports only the registry.
import { localePath, shownLocales } from "@/modules/i18n/routing";

import { CORE_RANGE_TODAY } from "../support/home-today.ts";

/**
 * The four launch locales, restated the way every other spec in this directory restates them
 * (`tests/e2e/footer.spec.ts`): a rename should show up as a diff here, not be absorbed.
 */
const LAUNCH_LOCALES = ["en", "en-gb", "de", "pl"] as const;

/**
 * The legal row's accessible name per launch locale (`footer.group.legal`), restated from
 * `messages/<locale>.json` rather than read from it: the row is an inline `<nav>` named by
 * `aria-label`, so a de or pl page names it in its own language.
 */
const LEGAL_ROW_NAME: Readonly<
  Record<(typeof LAUNCH_LOCALES)[number], string>
> = {
  en: "Legal",
  "en-gb": "Legal",
  de: "Rechtliches",
  pl: "Informacje prawne",
};

/**
 * The withdrawal and refunds page's leaf slug below the legal segment, per launch locale,
 * restated from `src/config/info-pages.ts` (spec 041 §6): de and pl name it in their own language.
 */
const WITHDRAWAL_LEAF: Readonly<
  Record<(typeof LAUNCH_LOCALES)[number], string>
> = {
  en: "cancellation",
  "en-gb": "cancellation",
  de: "widerruf",
  pl: "odstapienie-od-umowy",
};

/**
 * The terms and privacy leaf slugs below the legal segment, per launch locale, restated from
 * `src/config/info-pages.ts` (spec 041 §2's table) the same way.
 */
const TERMS_LEAF: Readonly<Record<(typeof LAUNCH_LOCALES)[number], string>> = {
  en: "terms",
  "en-gb": "terms",
  de: "agb",
  pl: "regulamin",
};
const PRIVACY_LEAF: Readonly<Record<(typeof LAUNCH_LOCALES)[number], string>> =
  {
    en: "privacy",
    "en-gb": "privacy",
    de: "datenschutz",
    pl: "polityka-prywatnosci",
  };

/**
 * The locales the chrome offers (spec 004 §14 A-founder-2026-10-14e: AC-14's crawl reads "the
 * shown locales plus `/`"), and the launch locales reached by URL only. Both are crawled: `/de`
 * and `/pl` keep AC-14's link rule on their own pages.
 */
const SHOWN_LOCALES = shownLocales().map((locale) => locale.code);
const HIDDEN_LOCALES = LAUNCH_LOCALES.filter(
  (locale) => !SHOWN_LOCALES.includes(locale),
);

/** The locale homes — AC-14's page set, less `/`, which is a 308 since spec 003 §14 A16. */
const PAGES = [...SHOWN_LOCALES, ...HIDDEN_LOCALES].map(
  (locale) => `/${locale}`,
);

/** A path that is a link target rather than a page fetch. */
function isFetchable(href: string): boolean {
  return href.startsWith("/");
}

/**
 * The paths every **unpublished** registry target would occupy, per locale. A link to any of
 * them is the fault AC-14 names, whether the chrome rendered it or a section did.
 */
function unpublishedPaths(): ReadonlySet<string> {
  const paths = new Set<string>();
  for (const link of SITE_LINKS as readonly SiteLink[]) {
    if (isPublished(link.id)) continue;
    // A `pending` target has no route shape at all, so there is no path it could occupy; a
    // `route` target has one, and that is the path nothing may link to while it is unpublished.
    // A `listingPage` target is never resolved from the registry at all: the header's listing
    // entries are the mega menu's (TASK-383), so no URL for one reaches a document from here.
    if (link.target.kind !== "route") continue;
    for (const locale of LAUNCH_LOCALES) {
      paths.add(localePath(locale, link.target.pageType));
    }
  }
  return paths;
}

async function statusOf(
  request: APIRequestContext,
  href: string,
): Promise<number> {
  const response = await request.get(href, { maxRedirects: 0 });
  return response.status();
}

test.describe("AC-14: the site links to nothing that is not there", () => {
  for (const path of PAGES) {
    test(`${path} links only to 200 documents`, async ({ page, request }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);

      const hrefs = await page
        .locator("a[href]")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("href") ?? ""),
        );

      expect(
        hrefs.length,
        "the page renders at least one link",
      ).toBeGreaterThan(0);

      const seen = new Set<string>();
      for (const href of hrefs) {
        // A placeholder or an empty target is a dead link with extra steps.
        expect(href, "empty or placeholder href").not.toBe("");
        expect(href, "placeholder href").not.toBe("#");

        // An in-page anchor resolves to the document it is on, which is already 200.
        const target = href.startsWith("#") ? path : href;
        if (!isFetchable(target)) {
          // Everything else the footer renders is a **contact channel**, not a page of ours:
          // `mailto:`, `tel:` and the WhatsApp deep link. They are checked for shape and not
          // fetched — AC-14 is about our own URL space, and a test suite must make no request to
          // a third party. `http:` is refused as well as malformed: an insecure outbound link is
          // a finding of its own.
          expect(target, target).toMatch(
            /^(?:mailto:|tel:|https:\/\/)[^\s]+$/u,
          );
          continue;
        }
        // The anchor half of `/en#destinations` is not part of the request.
        const url = target.split("#")[0] ?? target;
        if (seen.has(url)) continue;
        seen.add(url);
        expect(await statusOf(request, url), `${path} → ${href}`).toBe(200);
      }
    });

    test(`${path} links to no unpublished site-links target`, async ({
      page,
    }) => {
      await page.goto(path);
      const hrefs = await page
        .locator("a[href]")
        .evaluateAll((nodes) =>
          nodes.map((node) => (node.getAttribute("href") ?? "").split("#")[0]),
        );

      const unpublished = unpublishedPaths();
      for (const href of hrefs) {
        expect(
          unpublished.has(href ?? ""),
          `${path} links to the unpublished target ${href ?? ""}`,
        ).toBe(false);
      }
    });
  }

  test("pins the shown set: every launch locale, German and Polish since TASK-636", () => {
    expect(SHOWN_LOCALES).toEqual(["en", "en-gb", "de", "pl"]);
    expect(HIDDEN_LOCALES).toEqual([]);
  });

  for (const locale of SHOWN_LOCALES) {
    test(`/${locale} links into no hidden locale (spec 003 §14 A-founder-2026-10-14c clause 6)`, async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const hrefs = await page
        .locator("a[href]")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("href") ?? ""),
        );
      expect(
        hrefs.filter((href) =>
          HIDDEN_LOCALES.some(
            (hidden) => href === `/${hidden}` || href.startsWith(`/${hidden}/`),
          ),
        ),
      ).toEqual([]);
    });
  }

  test("robots.txt still disallows the whole site", async ({ request }) => {
    const response = await request.get("/robots.txt");
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain("Disallow: /");
  });

  for (const locale of LAUNCH_LOCALES) {
    test(`/${locale} is still noindex,nofollow`, async ({ page }) => {
      await page.goto(`/${locale}`);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        "content",
        /noindex/,
      );
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        "content",
        /nofollow/,
      );
    });
  }

  test("/ passes authority on as a permanent redirect to /en (spec 003 §14 A16)", async ({
    request,
  }) => {
    const response = await request.get("/", { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers()["location"]).toMatch(/\/en$/u);
  });
});

/**
 * **TASK-173 — every visible chrome control is a real link or is not shown** (spec 004 AC-14 as
 * §14 A20 amends it; spec 008 §14 A14). The founder clicked the live site on 2026-10-03 and found
 * a menu, a search, a basket, most of a footer and five bouquet cards that looked like controls
 * and did nothing. The crawl above asks "does every link answer 200", which a page of dead text
 * passes; this one asks the other half too — **which** controls the chrome draws, that each is an
 * `<a>`, and that each answers 200 — in the header, the footer and the home's Popular choices
 * (the trending row until TASK-386) of every launch locale.
 */
const CHROME = [
  "[data-fo-utility]",
  "[data-fo-header]",
  "footer",
  '[data-fo-home-section="selection"]',
] as const;

test.describe("TASK-173: every chrome control is a link that answers 200, or is not drawn", () => {
  for (const locale of LAUNCH_LOCALES) {
    test(`/${locale}: the header, footer and trending row draw only live links`, async ({
      page,
      request,
    }) => {
      expect((await page.goto(`/${locale}`))?.status()).toBe(200);

      // The header's mega menu (spec 004 §14 A-founder-2026-10-24a item 5; TASK-383): six items,
      // and every entry inside them an `<a>` in this locale (out of context, no form).
      await expect(page.locator("[data-fo-mega-summary]")).toHaveCount(6);
      const entries = await page
        .locator("[data-fo-header] [data-fo-mega-entry]")
        .evaluateAll((nodes) =>
          nodes.map((node) => ({
            id: node.getAttribute("data-fo-mega-entry") ?? "",
            tag: node.tagName,
            href: node.getAttribute("href") ?? "",
          })),
        );
      expect(entries.length).toBeGreaterThan(40);
      for (const item of entries) {
        expect(item.tag, item.id).toBe("A");
        expect(item.href, item.id).toMatch(new RegExp(`^/${locale}/`, "u"));
      }
      // All destinations is the hub.
      expect(entries.find((item) => item.id === "all-destinations")?.href).toBe(
        localePath(locale, "destinations"),
      );
      // …then the Basket icon link (spec 010 §14 A-founder-2026-10-22 D10; TASK-349).
      await expect(
        page.locator('[data-fo-header] [data-fo-header-item="basket"]'),
      ).toHaveAttribute("href", `/${locale}/basket`);

      // The footer's link columns are the entries with a page, and nothing else. Spec 041's trust
      // pages exist in English (TASK-182) and as the de/pl drafts (TASK-184), so every launch
      // locale draws Delivery and payment and the guarantee under Sending, and How it works and
      // Help and contact under Company, each at its own locale's path. Spec 018 §5.3 "Chrome"
      // (TASK-339) adds "Track an order" after Occasions, at launch and not flag-gated, to the
      // lookup page `/{locale}/track`, whose segment is the same word in every locale
      // (`transactionalPages`, `src/config/site-links.ts`). "Your account" follows it only where
      // the `account.open` flag is on, which no CI build sets.
      const sending = await page
        .locator('footer nav[aria-labelledby$="-group-sending"] a')
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("href") ?? ""),
        );
      expect(sending).toEqual([
        localePath(locale, "destinations"),
        localePath(locale, "occasions"),
        `/${locale}/track`,
        localePath(locale, "delivery"),
        localePath(locale, "guarantee"),
      ]);
      const company = await page
        .locator('footer nav[aria-labelledby$="-group-company"] a')
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("href") ?? ""),
        );
      // For florists (spec 011, TASK-210) has a landing in every locale, between How it works and
      // Help and contact in registry order. For business (spec 048 §6 "Internal links", §13 Q8;
      // TASK-480, `for-business` in `site-links.ts`) follows it wherever the business page's
      // content file exists, which today is `en` and `en-gb` (`content/pages/{locale}/
      // business.md`); elsewhere `missingInfoPageLinkIds()` keeps it off the footer.
      const business = existsSync(
        resolve(
          import.meta.dirname,
          `../../content/pages/${locale}/business.md`,
        ),
      );
      expect(company).toEqual([
        localePath(locale, "howItWorks"),
        localePath(locale, "forFlorists"),
        ...(business ? [localePath(locale, "business")] : []),
        localePath(locale, "help"),
        // The imprint, since the committed identity carried the support mailbox (TASK-624, DEC-2).
        localePath(locale, "imprint"),
      ]);
      // Spec 041's legal row: terms and privacy (since TASK-624, DEC-2), then cookies and
      // withdrawal and refunds (TASK-183, TASK-184), in every launch locale, in registry order.
      const legal = await page
        .locator(`footer nav[aria-label="${LEGAL_ROW_NAME[locale]}"] a`)
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("href") ?? ""),
        );
      expect(legal).toEqual([
        localePath(locale, "legal", TERMS_LEAF[locale]),
        localePath(locale, "legal", PRIVACY_LEAF[locale]),
        localePath(locale, "legal", "cookies"),
        localePath(locale, "legal", WITHDRAWAL_LEAF[locale]),
      ]);

      // Popular choices (v3, AC-95): the whole core range, each card a chooser link, then See all.
      await expect(
        page.locator('[data-fo-home-section="selection"] article a[href]'),
      ).toHaveCount(CORE_RANGE_TODAY.length);

      // Every `<a>` in the four chrome regions has a target, and every internal one answers 200.
      const hrefs = new Set<string>();
      for (const region of CHROME) {
        await expect(
          page.locator(`${region} a:not([href])`),
          region,
        ).toHaveCount(0);
        for (const href of await page
          .locator(`${region} a[href]`)
          .evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute("href") ?? ""),
          )) {
          expect(href, region).not.toBe("");
          expect(href, region).not.toBe("#");
          if (href.startsWith("/")) hrefs.add(href.split("#")[0] ?? href);
          else expect(href, href).toMatch(/^(?:tel:|https:\/\/)[^\s]+$/u);
        }
      }
      // Exactly: the mega menu's entries and featured cards (the footer's hubs are among the
      // entries; TASK-383 replaced the eight-link category row), the header's Basket link (TASK-349),
      // the lockup's home, the switcher's
      // sibling shown homes (every other shown locale, all four shown since TASK-636; spec 003
      // §14 A-founder-2026-10-14c), Popular choices' cards and See all (the trending row until
      // TASK-386) and, in every
      // launch locale, the footer's trust, florists' and legal pages (TASK-184). A further control is a diff
      // here.
      const siblings = SHOWN_LOCALES.filter((shown) => shown !== locale);
      expect(siblings.length).toBe(
        SHOWN_LOCALES.length - (SHOWN_LOCALES.includes(locale) ? 1 : 0),
      );
      const featured = await page
        .locator("[data-fo-header] [data-fo-mega-featured] a[href]")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("href") ?? ""),
        );
      expect(featured.length).toBeGreaterThan(0);
      // Popular choices, which replaced the trending row on the v3 home (spec 004 §14
      // A-founder-2026-10-24a item 4, AC-95; TASK-386): each core product's card links the
      // chooser with that product as `next` (counted above), then See all.
      const config = LOCALES.find((entry) => entry.code === locale);
      const chooserProduct = `/${locale}/${config?.chooseSegment ?? ""}/${config?.pathSegments.product ?? ""}/`;
      const selectionCards = await page
        .locator('[data-fo-home-section="selection"] article a[href]')
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("href") ?? ""),
        );
      for (const href of selectionCards) {
        expect(href.startsWith(chooserProduct), href).toBe(true);
      }
      const selection = await page
        .locator('[data-fo-home-section="selection"] a[href]')
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("href") ?? ""),
        );
      const expected = new Set<string>([
        ...entries.map((item) => item.href),
        ...featured,
        `/${locale}/basket`,
        `/${locale}`,
        ...siblings.map((shown) => `/${shown}`),
        ...selection,
        ...sending,
        ...company,
        ...legal,
      ]);
      expect([...hrefs].sort()).toEqual([...expected].sort());
      for (const href of hrefs) {
        expect(await statusOf(request, href), href).toBe(200);
      }

      // And the words the founder read as dead controls are not on the page at all.
      if (locale === "en" || locale === "en-gb") {
        for (const word of [
          "Sign in",
          "My orders",
          // "Basket" has a page since TASK-349 and is a live header link above; so has "For
          // florists" since TASK-210.
          "Add-ons",
          // "Withdrawal and refunds" has a page since TASK-183 and is a live footer link above.
          "Search flowers, occasions, a city or a country",
        ]) {
          for (const region of ["[data-fo-header]", "footer"]) {
            await expect(
              page.locator(region),
              `${region}: ${word}`,
            ).not.toContainText(word);
          }
        }
        // "Imprint" has a page since TASK-624 (PR 831): in the footer it is that one live link,
        // and the header still draws no such word (TASK-633).
        await expect(page.locator("[data-fo-header]")).not.toContainText(
          "Imprint",
        );
        await expect(
          page.locator("footer a", { hasText: "Imprint" }),
        ).toHaveAttribute("href", localePath(locale, "imprint"));
      }
    });
  }
});
