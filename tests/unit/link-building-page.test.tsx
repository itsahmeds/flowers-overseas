/**
 * The link building service page (spec 041 §14 A-founder-2026-12-22; AC-52, T-56; TASK-678): in
 * each launch locale it names the seller and Grovant, links nowhere outside and shows no price; it
 * is `noindex, follow`, in no hreflang set and no sitemap; it waits for the registered company; the
 * imprint links it and the footer, the header's pages and the trust pages do not.
 */
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { COMPANY, CompanySchema } from "@/config/company";
import { INFO_PAGE_IDS, infoPage } from "@/config/info-pages";
import { SITE_LINKS } from "@/config/site-links";
import {
  LegalDocumentPage,
  infoPageExists,
  infoPageView,
  legalDocumentView,
} from "@/modules/content";
import { loadMessages } from "@/modules/i18n";
import {
  infoPageHreflangPaths,
  infoPageMetadata,
  pageIndexability,
} from "@/modules/seo";

const PATHS = {
  en: "/en/legal/link-building",
  "en-gb": "/en-gb/legal/link-building",
  de: "/de/rechtliches/linkaufbau",
  pl: "/pl/informacje-prawne/budowanie-linkow",
} as const;
const LOCALES = ["en", "en-gb", "de", "pl"] as const;
const PRODUCTION = {
  environment: "production",
  siteUrl: "https://flowersoverseas.com",
} as const;

/** The committed company before its registration: no registry field may be set. */
const UNREGISTERED = CompanySchema.parse({
  ...COMPANY,
  registered: false,
  legalName: undefined,
  registryName: undefined,
  registrationNumber: undefined,
  address: undefined,
});

function html(locale: (typeof LOCALES)[number]): string {
  const view = legalDocumentView("link-building", locale);
  if (view === undefined) throw new Error(`no link building page in ${locale}`);
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, [
        "a11y",
        "common",
        "breadcrumb",
        "infoPages",
        "company",
        "consent",
      ])}
      timeZone="UTC"
    >
      <LegalDocumentPage view={view} />
    </NextIntlClientProvider>,
  );
}

describe("T-56 / AC-52: the link building service page", () => {
  it.each(LOCALES)(
    "%s renders at its own path, names the seller and Grovant, and carries no outside link or price",
    (locale) => {
      const page = html(locale);
      expect(legalDocumentView("link-building", locale)?.path).toBe(
        PATHS[locale],
      );
      expect(page.match(/<h1[\s>]/gu)).toHaveLength(1);
      const seller = legalDocumentView("link-building", locale)?.sections.find(
        (section) => section.id === "who-sells-it",
      );
      expect(JSON.stringify(seller)).toContain("Flowers Overseas LLC");
      const grovant = legalDocumentView("link-building", locale)?.sections.find(
        (section) => section.id === "grovant",
      );
      expect(JSON.stringify(grovant?.blocks)).toContain("Grovant");
      const hrefs = [...page.matchAll(/href="([^"]*)"/gu)].map((m) => m[1]);
      expect(hrefs.length).toBeGreaterThan(0);
      expect(
        hrefs.filter(
          (href) => !/^(?:\/(?!\/)|#|tel:|mailto:)/u.test(href ?? ""),
        ),
      ).toEqual([]);
      expect(page).not.toMatch(/[€£$]\s?\d|\d\s?(?:€|zł|EUR|USD|GBP|PLN)/u);
      expect(page).not.toMatch(/[–—]/u);
      // Clause 2: a statement of fact, with no version header, regime, draft line or stamp.
      expect(page).not.toContain("data-fo-legal-version-header");
      expect(legalDocumentView("link-building", locale)).toMatchObject({
        kind: "imprint",
        draftLine: undefined,
        stamp: undefined,
        toc: [],
      });
    },
  );

  it.each(LOCALES)(
    "%s is noindex, follow in production, self-canonical, in no hreflang set",
    (locale) => {
      const head = infoPageMetadata("link-building", locale, PRODUCTION);
      expect(head?.robots).toBe("noindex,follow");
      expect(head?.alternates?.canonical).toBe(
        `https://flowersoverseas.com${PATHS[locale]}`,
      );
      expect(head?.alternates?.languages).toBeUndefined();
      // The sitemap lists only what this answers `true` for, even once the text is reviewed.
      expect(
        pageIndexability(
          { pageType: "link-building", locale, exists: true, reviewed: true },
          PRODUCTION,
        ).indexable,
      ).toBe(false);
    },
  );

  it("is in no hreflang set, and waits for the registered company", () => {
    expect(infoPageHreflangPaths("link-building")).toEqual({});
    for (const locale of LOCALES) {
      expect(infoPageExists("link-building", locale)).toBe(true);
      expect(
        infoPageExists("link-building", locale, { company: UNREGISTERED }),
      ).toBe(false);
    }
  });

  it.each(LOCALES)(
    "the %s imprint links it; no site link and no other page does",
    (locale) => {
      const linksOf = (pageId: (typeof INFO_PAGE_IDS)[number]) =>
        (
          legalDocumentView(pageId, locale) ?? infoPageView(pageId, locale)
        )?.links.map((link) => link.href) ?? [];
      expect(linksOf("imprint")).toContain(PATHS[locale]);
      expect(
        INFO_PAGE_IDS.filter(
          (pageId) =>
            pageId !== "imprint" && linksOf(pageId).includes(PATHS[locale]),
        ),
      ).toEqual([]);
      expect(infoPage("link-building").siteLinkId).toBeUndefined();
      expect(JSON.stringify(SITE_LINKS)).not.toContain("link-building");
    },
  );
});
