/**
 * Spec 050's programme terms (§5.2 "Spec 041", §6; T-40 page half, T-44; AC-40 page half, AC-44,
 * and AC-3's terms term; TASK-487): the four drafts parse with spec 041's schema and carry the
 * sections AC-44 lists; the page is `noindex, follow`, self-canonical, outside every hreflang set
 * and sitemap; the amounts table prints `referral_setting`'s figures; a draft never counts as
 * published for the switch.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { pathsForTag, REFERRAL_SETTINGS_CACHE_TAG } from "@/lib/cache";
import { LegalDocumentPage, legalDocumentView } from "@/modules/content";
import { formatMoney, loadMessages } from "@/modules/i18n";
import {
  referralTermsAmounts,
  referralTermsPublished,
} from "@/modules/referrals";
import {
  infoPageHreflangPaths,
  infoPageMetadata,
  pageIndexability,
} from "@/modules/seo";
import { getFileReviewIndex } from "../../src/modules/i18n/file-review.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const LOCALES = ["en", "en-gb", "de", "pl"] as const;
const PATHS = {
  en: "/en/legal/referral",
  "en-gb": "/en-gb/legal/referral",
  de: "/de/rechtliches/empfehlungsprogramm",
  pl: "/pl/informacje-prawne/program-polecen",
} as const;
const PRODUCTION = {
  environment: "production",
  siteUrl: "https://flowersoverseas.com",
} as const;

function render(node: ReactElement, locale: string): string {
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
      {node}
    </NextIntlClientProvider>,
  );
}

describe("spec 050 programme terms", () => {
  it.each(LOCALES)(
    "T-44 (AC-44): %s parses and carries the listed sections, a draft the lawyer has not reviewed",
    (locale) => {
      const file = readFileSync(
        join(ROOT, "content/legal", locale, "referral.md"),
        "utf8",
      );
      const [, front = ""] = file.split("---\n");
      expect(front).toMatch(/^lawyerReviewed: false$/mu);
      expect(front).toMatch(/^inForce: false$/mu);
      // Review is the ledger's (spec 012b §2.9): the file claims none, and nobody approved it.
      expect(front).not.toMatch(/^reviewed/mu);
      expect(
        getFileReviewIndex().reviewed(
          "info_page_file",
          `content/legal/${locale}/referral.md`,
          locale,
          file,
        ),
      ).toBe(false);
      expect(file).not.toMatch(/[–—]/u);
      expect([...file.matchAll(/\{#([a-z-]+)\}/gu)].map((m) => m[1])).toEqual([
        "who-can-take-part",
        "amounts",
        "first-order",
        "when-credit-is-added",
        "using-credit",
        "not-cash",
        "removal",
        "changes",
        "who-runs-it",
        "complaints",
      ]);
      expect(file).toContain("[[amounts]]");
      const view = legalDocumentView("referral", locale);
      expect(view?.path).toBe(PATHS[locale]);
      expect(view?.draftLine).toBe("infoPages.legal.notInForce");
      // The removal section lists exactly five reasons.
      const removal = view?.sections.find(
        (section) => section.id === "removal",
      );
      const list = removal?.blocks.find((block) => block.kind === "list");
      expect(list?.kind === "list" ? list.items.length : 0).toBe(5);
    },
  );

  it.each(LOCALES)(
    "T-40 (AC-40): %s is noindex, follow, self-canonical, in no hreflang set",
    (locale) => {
      const head = infoPageMetadata("referral", locale, PRODUCTION);
      expect(head?.robots).toBe("noindex,follow");
      expect(head?.alternates?.canonical).toBe(
        `https://flowersoverseas.com${PATHS[locale]}`,
      );
      expect(head?.alternates?.languages).toBeUndefined();
      expect(
        pageIndexability(
          { pageType: "referral", locale, exists: true, reviewed: true },
          PRODUCTION,
        ).indexable,
      ).toBe(false);
    },
  );

  it("T-40 (AC-40): no hreflang paths, and a settings save refreshes the four pages", async () => {
    expect(infoPageHreflangPaths("referral")).toEqual({});
    expect(new Set(await pathsForTag(REFERRAL_SETTINGS_CACHE_TAG))).toEqual(
      new Set(Object.values(PATHS)),
    );
  });

  it("T-40 (AC-40): the amounts table prints the settings' figures, money through Intl", () => {
    const view = legalDocumentView("referral", "en");
    if (view === undefined) throw new Error("no referral terms in en");
    const html = render(
      <LegalDocumentPage
        view={{
          ...view,
          amounts: {
            rows: [
              { currency: "EUR", rewardMinor: 600, minOrderMinor: 3500 },
              { currency: "GBP", rewardMinor: 650, minOrderMinor: 3000 },
            ],
            creditValidMonths: 6,
            maxRewardsPerReferrer: 10,
            maxCreditShareBp: 5000,
          },
        }}
      />,
      "en",
    );
    const row = (currency: string) =>
      new RegExp(
        `data-fo-referral-amount="${currency}"[^>]*>(?:(?!</tr>).)*</tr>`,
        "su",
      ).exec(html)?.[0] ?? "";
    const money = (amountMinor: number, currency: "EUR" | "GBP") =>
      formatMoney({ amountMinor, currency }, "en");
    expect(row("GBP")).toContain(`>${money(650, "GBP")}<`);
    expect(row("GBP")).toContain(`>${money(3000, "GBP")}<`);
    expect(row("EUR")).toContain(`>${money(600, "EUR")}<`);
    expect(row("EUR")).toContain(`>${money(3500, "EUR")}<`);
    expect(html).toMatch(/data-fo-referral-rule="creditMonths">6</u);
    expect(html).toMatch(/data-fo-referral-rule="rewardCap">10</u);
    expect(html).toMatch(/data-fo-referral-rule="creditShare">50\s?%</u);
    const without = render(<LegalDocumentPage view={view} />, "en");
    expect(without).not.toContain("data-fo-referral-amounts");
    expect(without).toContain(
      "The current amounts are shown in your account and at checkout.",
    );
  });

  it("reads no database while next build prerenders or where none is configured", async () => {
    expect(
      await referralTermsAmounts({
        NEXT_PHASE: "phase-production-build",
        DATABASE_URL: "postgres://x@127.0.0.1/db",
      }),
    ).toBeUndefined();
    expect(await referralTermsAmounts({})).toBeUndefined();
  });

  it.each(LOCALES)(
    "AC-3: the %s draft does not count as published for the switch",
    (locale) => {
      expect(referralTermsPublished(locale)).toBe(false);
    },
  );
});
