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
 *
 * TASK-621 (NF-1, ruling E1 on TASK-617's escalations): since TASK-617 a path its locale does not
 * own is not prerendered, and the `[locale]` layout's `dynamicParams = false` refuses it at the
 * routing layer, so it is answered by the **root** 404 (`src/app/not-found.tsx`): a real document
 * in the x-default locale, `lang="en"`, the English title and letter, Home `/en`. `/de` therefore
 * expects that document, not a German one; a 404 in the URL's own language at the routing layer
 * waits for a spec 003 AC-8 amendment.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test } from "@playwright/test";

interface NotFoundMessages {
  readonly errors: { readonly notFound: { readonly heading: string } };
  readonly meta: { readonly notFound: { readonly title: string } };
}

function messages(locale: string): NotFoundMessages {
  return JSON.parse(
    readFileSync(join(process.cwd(), "messages", `${locale}.json`), "utf8"),
  ) as NotFoundMessages;
}

/**
 * `title` is set where the case is the root 404, whose `<title>` is its own
 * (`meta.notFound.title`, spec 003 AC-25).
 */
const CASES: readonly {
  readonly path: string;
  readonly locale: string;
  readonly lang: string;
  readonly home: string;
  readonly title?: string;
}[] = [
  { path: "/en/kwiaty-dla-firm", locale: "en", lang: "en", home: "/en" },
  {
    path: "/de/kwiaty-dla-firm",
    locale: "en",
    lang: "en",
    home: "/en",
    title: messages("en").meta.notFound.title,
  },
];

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
      if (item.title !== undefined) await expect(page).toHaveTitle(item.title);
      await expect(page.locator("h1")).toHaveText(
        messages(item.locale).errors.notFound.heading,
      );
      const letter = page.locator("main [data-fo-notice-letter]");
      await expect(letter.locator(`a[href="${item.home}"]`)).toHaveCount(1);
    });
  }
});
