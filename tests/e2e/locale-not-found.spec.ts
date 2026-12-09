/**
 * TASK-599, sweep finding CRAWL-1: a page under a real locale that calls `notFound()` answers the
 * 404 letter as **HTML**, with JavaScript off. The finding: `/en/kwiaty-dla-firm` and 51 other
 * prerendered locale 404s shipped `<html id="__next_error__">` with an empty `<body>`, so a crawler
 * or a visitor without JavaScript saw a blank page. `src/app/[locale]/not-found.tsx` renders the
 * letter inside the locale layout: status 404, the URL's `lang`, `noindex`, one `<h1>` in the
 * URL's language, and Home plus Destinations in that locale.
 *
 * `kwiaty-dla-firm` is the Polish business page's slug; under `/en` and `/de`, which do not own
 * it, the page calls `notFound()` in every environment, whatever the data flags.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

function heading(locale: string): string {
  const messages = JSON.parse(
    readFileSync(join(process.cwd(), "messages", `${locale}.json`), "utf8"),
  ) as { errors: { notFound: { heading: string } } };
  return messages.errors.notFound.heading;
}

const CASES = [
  { path: "/en/kwiaty-dla-firm", locale: "en", lang: "en", home: "/en" },
  { path: "/de/kwiaty-dla-firm", locale: "de", lang: "de", home: "/de" },
] as const;

test.describe("a locale 404 is a real page without JavaScript (TASK-599, CRAWL-1)", () => {
  test.use({ javaScriptEnabled: false });

  for (const item of CASES) {
    test(`${item.path}: 404, lang ${item.lang}, one h1 and the way home`, async ({
      page,
    }) => {
      const response = await page.goto(item.path);
      expect(response?.status()).toBe(404);
      await expect(page.locator("html")).toHaveAttribute("lang", item.lang);
      await expect(page.locator("html")).not.toHaveAttribute(
        "id",
        "__next_error__",
      );
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute(
        "content",
        /noindex/u,
      );
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveText(heading(item.locale));
      const letter = page.locator("main [data-fo-notice-letter]");
      await expect(letter.locator(`a[href="${item.home}"]`)).toHaveCount(1);
    });
  }
});
