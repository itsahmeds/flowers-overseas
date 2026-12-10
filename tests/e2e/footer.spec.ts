/**
 * T-11 (browser half) / AC-9, and the footer's share of AC-14 and §8 (TASK-049).
 *
 * Runs in both Playwright e2e projects, so every assertion below is made at the mobile artboard
 * (Pixel 7) *and* the desktop one — the colophon is the component with the most collapsing to do
 * between the two canvases, and "the payment sentence is present on desktop only" is exactly the
 * class of regression a desktop-only suite misses.
 *
 * All four locales, because the copy is per catalogue and `de`/`pl` are machine drafts: a key that
 * failed to resolve renders as the key itself, which the `data-fo-*` -free assertions below would
 * not catch but the copy assertions do.
 *
 * What is deliberately **not** here: the cookie-settings control actually re-opening the consent
 * banner. AC-9's re-open clause is wired by TASK-051, which owns the islands; this file asserts
 * that the control exists, is keyboard reachable and carries the attribute the island binds to,
 * and TASK-051 adds the behavioural half.
 */
import { expect, test } from "@playwright/test";

const LOCALES = ["en", "en-gb", "de", "pl"] as const;

/** Copy that must appear in the footer of every locale, from `messages/<locale>.json`. */
const REQUIRED_TEXT: Record<(typeof LOCALES)[number], readonly string[]> = {
  en: ["Sending", "Destinations", "Cookie settings", "Payment"],
  "en-gb": ["Sending", "Destinations", "Cookie settings", "Payment"],
  // TASK-176 drafted the footer labels in German and Polish (`reviewed: false`).
  de: ["Versand", "Zielländer", "Cookie-Einstellungen", "Zahlung"],
  pl: ["Wysyłka", "Kierunki", "Ustawienia plików cookie", "Płatność"],
};

for (const locale of LOCALES) {
  test.describe(`/${locale} footer`, () => {
    test("is a single `contentinfo` landmark with the colophon's parts", async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const footer = page.getByRole("contentinfo");
      await expect(footer).toHaveCount(1);
      for (const text of REQUIRED_TEXT[locale]) {
        await expect(footer).toContainText(text);
      }
      // The link columns with a page behind them and the language list are named navigation
      // landmarks. `Company` has entries with a page in every locale: spec 011's florists' landing
      // (TASK-210) and spec 041's How it works and Help and contact, in English (TASK-182) and as
      // the de/pl drafts (TASK-184); a group with no page is not drawn at all (spec 004 §14 A20).
      await expect(
        footer.locator('nav[aria-labelledby$="-group-sending"]'),
      ).toHaveCount(1);
      await expect(
        footer.locator('nav[aria-labelledby$="-group-company"]'),
      ).toHaveCount(1);
    });

    test("draws no unpublished target and links to no non-200 URL (AC-14, §14 A20)", async ({
      page,
      request,
    }) => {
      await page.goto(`/${locale}`);
      const hrefs = await page
        .getByRole("contentinfo")
        .locator("a[href]")
        .evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute("href") ?? ""),
        );

      // Only the language list, the footer's published targets and the help channel's WhatsApp
      // link carry a URL in Phase 0 (spec 041 AC-34: never `tel:`).
      expect(hrefs.filter((href) => href.startsWith("tel:"))).toEqual([]);
      const internal = hrefs.filter((href) => href.startsWith("/"));
      expect(internal.length).toBeGreaterThan(0);
      for (const href of internal) {
        const response = await request.get(href, { maxRedirects: 0 });
        expect(response.status(), href).toBe(200);
      }
      for (const href of hrefs) {
        expect(href, href).not.toBe("#");
        expect(href, href).not.toBe("");
      }
      // No disabled-looking control stands in for an unpublished page.
      expect(
        await page
          .getByRole("contentinfo")
          .locator("a[aria-disabled], [role=link][aria-disabled]")
          .count(),
      ).toBe(0);
    });

    test("states no company registry data and no payment method (AC-9, §8)", async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const text = (await page.getByRole("contentinfo").innerText()) ?? "";

      for (const forbidden of [
        "OÜ",
        "[COMPANY LEGAL NAME]",
        "[REGISTERED ADDRESS]",
        "[REGISTRATION NO]",
        "BLIK",
        "Klarna",
        "PayPal",
        "Visa",
        "Mastercard",
        "Apple Pay",
        "Trustpilot",
        // §14 A10: the processor sentence waits for a payment integration.
        "Stripe",
      ]) {
        expect(text, forbidden).not.toContain(forbidden);
      }
      // No third-party logo, and no image at all: the only vector in the footer is our own mark.
      expect(await page.getByRole("contentinfo").locator("img").count()).toBe(
        0,
      );
    });

    test("prints the company's colophon with the country in the locale's language (spec 041 T-38)", async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const country = new Intl.DisplayNames([locale], { type: "region" }).of(
        "US",
      );
      await expect(page.getByRole("contentinfo")).toContainText(
        `Flowers Overseas LLC, 30 N Gould St Ste R, Sheridan, WY 82801, ${country}, 2026-002113883.`,
      );
      const text = await page.getByRole("contentinfo").innerText();
      expect(text).not.toMatch(/VAT|USt-IdNr|NIP/u);
      // T-38 / T-39: "82801" only in the colophon and the JSON-LD; no person's name anywhere.
      const html = await page.content();
      expect(html).not.toMatch(/Hameed|Tahoor|Sheikh Ahmad/u);
      // Next 16's flight payload (the inline `self.__next_f.push(…)` scripts) is the serialised
      // server tree, so it carries the colophon and the JSON-LD a second time. It is read apart:
      // it may hold the postcode no more often than those two nodes do, so a third surface in it
      // (an island's props, say) still fails, and so does one anywhere in the document.
      const found = await page.evaluate(() => {
        const count = (text: string): number => text.split("82801").length - 1;
        const isFlight = (node: Element): boolean =>
          node.tagName === "SCRIPT" &&
          !node.hasAttribute("src") &&
          /^\(?self\.__next_f/u.test(node.textContent ?? "");
        const allowed = [
          ...document.querySelectorAll(
            'footer, script[type="application/ld+json"]',
          ),
        ];
        const flight = [...document.querySelectorAll("script")].filter(
          isFlight,
        );
        const copy = document.documentElement.cloneNode(true) as HTMLElement;
        for (const node of copy.querySelectorAll(
          'footer, script[type="application/ld+json"]',
        ))
          node.remove();
        for (const node of [...copy.querySelectorAll("script")].filter(
          isFlight,
        ))
          node.remove();
        return {
          outside: count(copy.outerHTML),
          allowed: count(allowed.map((node) => node.outerHTML).join("")),
          flight: count(flight.map((node) => node.textContent ?? "").join("")),
        };
      });
      expect(found.outside).toBe(0);
      expect(found.allowed).toBeGreaterThan(0);
      expect(found.flight).toBeLessThanOrEqual(found.allowed);
    });

    test("carries the cookie-settings control, keyboard reachable (AC-9)", async ({
      page,
    }) => {
      await page.goto(`/${locale}`);
      const control = page
        .getByRole("contentinfo")
        .locator("button[data-fo-consent-reopen]");
      await expect(control).toHaveCount(1);
      await expect(control).toBeVisible();
      await control.focus();
      await expect(control).toBeFocused();
      // ≥44 px tap target (§5.3).
      const box = await control.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    });
  });
}

test.describe("the occasion-reminder endpoint (design round 6)", () => {
  test("the footer renders no reminder form: the endpoint stores and sends nothing (§14 A20)", async ({
    page,
  }) => {
    await page.goto("/en");
    const footer = page.getByRole("contentinfo");
    await expect(footer.locator("form, input")).toHaveCount(0);
    await expect(footer).not.toContainText("Occasion reminders");
  });

  test("refuses a body that is not a form post and never 5xxs on a bad one", async ({
    request,
  }) => {
    const asJson = await request.post("/api/reminders", {
      data: { email: "a@b.test" },
    });
    expect(asJson.status()).toBe(415);

    const invalid = await request.post("/api/reminders", {
      form: { email: "not-an-email", locale: "en" },
    });
    expect(invalid.status()).toBe(400);

    const unknownLocale = await request.post("/api/reminders", {
      form: { email: "a@b.test", locale: "fr" },
    });
    expect(unknownLocale.status()).toBe(400);
  });

  test("is never cached and never indexed", async ({ request }) => {
    const response = await request.post("/api/reminders", {
      form: { email: "a@b.test", locale: "en" },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["x-robots-tag"]).toContain("noindex");
    expect(response.headers()["set-cookie"]).toBeUndefined();
    expect(response.headers()["location"]).toBe("/en#footer-reminders");
  });
});

test.describe("the footer adds no client JavaScript (§14 A1)", () => {
  test("the locale document still works entirely without scripting", async ({
    browser,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    const response = await page.goto("/de");
    expect(response?.status()).toBe(200);

    const footer = page.getByRole("contentinfo");
    await expect(footer).toBeVisible();
    // The language list is plain links to the shown locales: navigation, not a handler. `/de` is
    // reached by URL only and lists English and English (UK) (spec 003 §14 A-founder-2026-10-14c).
    await expect(
      footer.locator('nav[aria-label] a[href="/en-gb"]').first(),
    ).toBeVisible();
    await expect(footer.locator('nav[aria-label] a[href="/pl"]')).toHaveCount(
      0,
    );
    await context.close();
  });
});

test.describe("the colophon's v2 metrics (chrome artboards, TASK-176)", () => {
  /**
   * The numbers `chrome-desktop.dc.html` and `chrome-mobile.dc.html` draw, read from the browser's
   * computed values: `e2e-desktop` (1 280 px) gets the desktop artboard's, `e2e-mobile` (412 px)
   * the mobile one's. The visual baselines catch any change but name none; this names the value.
   */
  test("sets the artboard's padding, airmail edge, column grid and fine row", async ({
    page,
  }) => {
    await page.goto("/en");
    const wide = (page.viewportSize()?.width ?? 0) >= 1024;

    const metrics = await page.evaluate(() => {
      const footer = document.querySelector("footer");
      if (!footer) throw new Error("no footer");
      const wrap = footer.firstElementChild as HTMLElement;
      const grid = footer.querySelector("[data-fo-footer-grid]") as HTMLElement;
      const fine = footer.querySelector("[data-fo-footer-fine]") as HTMLElement;
      const heading = footer.querySelector("h2") as HTMLElement;
      const edge = window.getComputedStyle(footer, "::before");
      const style = window.getComputedStyle;
      return {
        padBlockStart: style(footer).paddingBlockStart,
        padBlockEnd: style(footer).paddingBlockEnd,
        padInline: style(wrap).paddingInlineStart,
        edge: edge.blockSize,
        columns: style(grid).gridTemplateColumns.split(" ").length,
        gap: style(grid).columnGap,
        heading: style(heading).fontSize,
        fine: style(fine).fontSize,
        fineBorder: style(fine).borderBlockStartWidth,
      };
    });

    expect(metrics.padBlockStart).toBe("64px");
    expect(metrics.padBlockEnd).toBe("32px");
    expect(metrics.padInline).toBe(wide ? "56px" : "20px");
    // The third and last airmail edge (A21 clause 2), 9 px.
    expect(metrics.edge).toBe("9px");
    // Four columns at 1 280 px (about, Sending, Help & WhatsApp, Payment), one on a phone.
    expect(metrics.columns).toBe(wide ? 4 : 1);
    expect(metrics.gap).toBe(wide ? "48px" : "36px");
    // The column headings in the label voice (13 px) and the fine row at 14 px.
    expect(metrics.heading).toBe("13px");
    expect(metrics.fine).toBe("14px");
    expect(metrics.fineBorder).toBe("1px");
  });
});
