/**
 * The country chooser end to end (spec 004 §14 A-founder-2026-10-24a item 3; T-83, T-84, T-85,
 * T-95, T-96; AC-77, AC-78, AC-79, AC-89, AC-90; TASK-385).
 *
 * HTTP first (no redirect is followed, so every `303` and `Set-Cookie` is seen as sent), then the
 * browser with JavaScript on and off for the history and the cookie. A `fo_locale` cookie keeps the
 * first-visit language popup closed in the browser cases; it is not read by the chooser.
 */
import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  test,
} from "@playwright/test";

const CHOOSER = "/en/choose-country";
/** The chooser form's action: the choice route (`src/lib/chooser-routes.ts`). */
const CHOICE = "/api/choose/en";
const PRODUCT_NEXT = "/product/vistula-red";

/** Every `next` shape of item 3 in `en`, and where a choice of Poland lands. */
const SHAPES: readonly { next: string; poland: string }[] = [
  { next: "", poland: "/en/poland/flowers" },
  { next: "/flowers/roses", poland: "/en/poland/flowers/roses" },
  {
    next: "/occasions/birthday",
    poland: "/en/poland/flowers/birthday-flowers",
  },
  { next: PRODUCT_NEXT, poland: "/en/poland/product/vistula-red" },
  { next: "/price/low", poland: "/en/poland/flowers?price=low" },
  // Spec 045's results in the chosen country (spec 004 AC-78 "spec 045's results with `q` for
  // search"; spec 045 §14 A-orchestrator-2026-10-24 item 1, AC-13; TASK-402): no words, so no `q`.
  { next: "/search", poland: "/en/search?to=pl" },
];

/** Today's shop countries in `en` and their shop roots. */
const SHOP: readonly { code: string; root: string }[] = [
  { code: "fr", root: "/en/france/flowers" },
  { code: "de", root: "/en/germany/flowers" },
  { code: "it", root: "/en/italy/flowers" },
  { code: "nl", root: "/en/netherlands/flowers" },
  { code: "pl", root: "/en/poland/flowers" },
  { code: "ro", root: "/en/romania/flowers" },
  { code: "es", root: "/en/spain/flowers" },
];

const cookieLine = (code: string): string =>
  `fo_dest=${code}; Max-Age=15552000; Path=/; SameSite=Lax; Secure`;

async function get(
  request: APIRequestContext,
  url: string,
  headers: Record<string, string> = {},
): Promise<{
  status: number;
  location: string | undefined;
  setCookies: string[];
  headers: Record<string, string>;
  html: string;
}> {
  const response = await request.get(url, { maxRedirects: 0, headers });
  return {
    status: response.status(),
    location: response.headers()["location"],
    setCookies: response
      .headersArray()
      .filter((header) => header.name.toLowerCase() === "set-cookie")
      .map((header) => header.value),
    headers: response.headers(),
    html: response.status() === 200 ? await response.text() : "",
  };
}

/**
 * The document's `<main>`: the chooser's own form. The header above it draws the "Sending to"
 * selector on every page, the chooser's included (spec 004 §14 A-founder-2026-10-24a item 5,
 * AC-93; `docs/design/wireframes/choose-country-desktop.dc.html` draws `.cm-seld` in its header;
 * TASK-384), with its own chips, field, list and remember line, so the page's buttons, options,
 * labels and sentences are read inside `<main>` (TASK-604).
 */
const mainOf = (html: string): string =>
  html.slice(html.indexOf("<main"), html.indexOf("</main>"));

/** The path of a `Location`, absolute or not. */
const pathOf = (location: string | undefined): string | undefined =>
  location === undefined
    ? undefined
    : (() => {
        const url = new URL(location, "http://x.test");
        return `${url.pathname}${url.search}`;
      })();

async function keepPopupClosed(
  context: BrowserContext,
  baseURL: string | undefined,
): Promise<void> {
  await context.addCookies([
    { name: "fo_locale", value: "en", url: baseURL ?? "http://localhost:3000" },
  ]);
}

test.describe("the chooser page (AC-77, T-83)", () => {
  for (const { next } of SHAPES) {
    test(`${CHOOSER}${next} is its own noindex, uncached page with no dialog`, async ({
      request,
    }) => {
      const page = await get(request, `${CHOOSER}${next}`);
      expect(page.status).toBe(200);
      expect(page.setCookies).toEqual([]);
      expect(page.headers["x-robots-tag"]).toBe("noindex, nofollow");
      expect(page.headers["cache-control"]).toMatch(/\bprivate\b/u);
      expect(page.headers["cache-control"]).toMatch(/\bno-store\b/u);
      expect(page.html).toMatch(
        /<meta name="robots" content="noindex, nofollow"\s*\/?>/u,
      );
      expect(page.html.match(/<h1\b/gu)).toHaveLength(1);
      expect(page.html).toMatch(
        /<h1[^>]*>Where should the flowers go\?<\/h1>/u,
      );
      expect(page.html).toContain("<main");
      expect(page.html).not.toMatch(/role="dialog"|aria-modal|<dialog\b/u);
      // Every registry country, spec 051's 21 included.
      expect(mainOf(page.html).match(/<option value="/gu)).toHaveLength(28);
      expect(mainOf(page.html)).toContain(
        "We will remember this country on this device. Change it any time under Sending to.",
      );
    });
  }

  test("with a remembered country it answers 200, never 3xx, Continue first", async ({
    request,
  }) => {
    const page = await get(request, `${CHOOSER}${PRODUCT_NEXT}`, {
      cookie: "fo_dest=fr",
    });
    expect(page.status).toBe(200);
    expect(page.location).toBeUndefined();
    expect(page.setCookies).toEqual([]);
    const firstButton = /<button\b[^>]*>([^<]*)<\/button>/u.exec(
      mainOf(page.html),
    );
    expect(firstButton?.[1]).toBe("Continue to France");
  });

  test("its URLs carry no personal data: path-only next, no query in any chooser link", async ({
    request,
  }) => {
    const page = await get(request, `${CHOOSER}${PRODUCT_NEXT}?to=Swedn`);
    const links = [
      ...page.html.matchAll(/href="([^"]*choose-country[^"]*)"/gu),
    ].map((match) => match[1] ?? "");
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link, link).not.toMatch(/[?@]|\d{3,}/u);
    }
  });
});

test.describe("the choice (AC-78, T-84)", () => {
  for (const { code, root } of SHOP) {
    test(`choosing ${code} by button answers 303 to its shop root with one fo_dest`, async ({
      request,
    }) => {
      const answer = await get(request, `${CHOICE}?to=${code}&to=`);
      expect(answer.status).toBe(303);
      expect(pathOf(answer.location)).toBe(root);
      expect(answer.setCookies).toEqual([cookieLine(code)]);
      expect(answer.headers["cache-control"]).toBe("private, no-store");
    });
  }

  for (const { next, poland } of SHAPES) {
    test(`Poland by name, code and path form from ${CHOOSER}${next}`, async ({
      request,
    }) => {
      for (const url of [
        `${CHOICE}${next}?to=fr&to=Polska`,
        `${CHOICE}${next}?to=Poland`,
        `${CHOICE}${next}?to=pl`,
        `${CHOOSER}/pl${next}`,
      ]) {
        const answer = await get(request, url);
        expect(answer.status, url).toBe(303);
        expect(pathOf(answer.location), url).toBe(poland);
        expect(answer.setCookies, url).toEqual([cookieLine("pl")]);
      }
    });
  }

  test("an unknown name lists the closest names and every shop country, with no cookie", async ({
    request,
  }) => {
    const back = await get(request, `${CHOICE}${PRODUCT_NEXT}?to=Swedn`);
    expect(back.status).toBe(303);
    expect(pathOf(back.location)).toBe(`${CHOOSER}${PRODUCT_NEXT}?to=Swedn`);
    expect(back.setCookies).toEqual([]);
    const page = await get(request, `${CHOOSER}${PRODUCT_NEXT}?to=Swedn`);
    expect(page.status).toBe(200);
    expect(page.setCookies).toEqual([]);
    expect(page.html).toContain("We could not find “Swedn”.");
    // Sweden is a registry country since spec 051, the nearest name; Spain is the next.
    expect(page.html).toMatch(
      /Did you mean <a[^>]*href="\/en\/choose-country\/se\/product\/vistula-red"[^>]*rel="nofollow"[^>]*>Sweden<\/a>/u,
    );
    expect(page.html).toMatch(
      /<a[^>]*href="\/en\/choose-country\/es\/product\/vistula-red"[^>]*rel="nofollow"[^>]*>Spain<\/a>\?/u,
    );
    expect(page.html.match(/data-fo-choose-country="[a-z]{2}"/gu)).toHaveLength(
      7,
    );
  });

  /**
   * Spec 051 T-22 (AC-22; TASK-663): the picker's buttons stay the shop set, its datalist names
   * the 28, and choosing a destination of the 21 answers the not-live page with the waitlist form.
   * Sweden has no published guide in any locale yet, so the page links none (a guide that does not
   * exist is never linked; spec 004 AC-14).
   */
  test("spec 051 T-22: choosing Sweden answers the not-live page with the waitlist form", async ({
    request,
  }) => {
    const chooser = await get(request, CHOOSER);
    const main = mainOf(chooser.html);
    expect(
      [...main.matchAll(/data-fo-choose-country="([a-z]{2})"/gu)]
        .map((match) => match[1])
        .sort(),
    ).toEqual(SHOP.map(({ code }) => code).sort());
    expect(main.match(/<option value="/gu)).toHaveLength(28);
    expect(main).toContain('<option value="Sweden">');

    for (const url of [`${CHOICE}?to=Sweden`, `${CHOICE}?to=se`]) {
      const answer = await get(request, url);
      expect(answer.status, url).toBe(303);
      expect(answer.setCookies, url).toEqual([]);
      const landing = pathOf(answer.location) ?? "";
      const page = await get(request, landing);
      expect(page.status, landing).toBe(200);
      expect(page.headers["x-robots-tag"], landing).toBe("noindex, nofollow");
      const body = mainOf(page.html);
      expect(body).toMatch(
        /<h1[^>]*>We don(?:'|&#x27;|’)t deliver to Sweden yet\.<\/h1>/u,
      );
      expect(body).toMatch(
        /<form action="\/api\/waitlist\/en\/join"[^>]*method="post"[^>]*data-fo-waitlist/u,
      );
      expect(body).toContain(
        '<input type="hidden" name="country" value="se"/>',
      );
      expect(body.match(/<input[^>]*type="checkbox"/gu)).toHaveLength(1);
      // No guide to Sweden exists in `en` yet, so nothing links one.
      expect(body).not.toContain("/en/send-flowers-to/sweden");
      expect(body).not.toMatch(/data-fo-product|€|£|zł/u);
    }
  });

  test("choosing Germany on /pl keeps /pl (AC-89)", async ({ request }) => {
    const answer = await get(request, "/api/choose/pl?to=de");
    expect(answer.status).toBe(303);
    expect(pathOf(answer.location)).toBe("/pl/niemcy/kwiaty");
  });
});

test.describe("no guessing (AC-89, T-95)", () => {
  const VARIANTS: readonly Record<string, string>[] = [
    { "cf-ipcountry": "DE" },
    { "accept-language": "pl-PL,pl;q=0.9" },
    { "x-forwarded-for": "81.2.69.160" },
    { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" },
  ];

  test("every answer is the same whatever the geography, language or agent", async ({
    request,
  }) => {
    for (const url of [
      `${CHOICE}${PRODUCT_NEXT}?to=pl`,
      `${CHOOSER}/de/flowers/roses`,
    ]) {
      const plain = await get(request, url);
      for (const headers of VARIANTS) {
        const varied = await get(request, url, headers);
        expect(varied.status, JSON.stringify(headers)).toBe(plain.status);
        expect(varied.location, JSON.stringify(headers)).toBe(plain.location);
        expect(varied.setCookies, JSON.stringify(headers)).toEqual(
          plain.setCookies,
        );
      }
    }
    const plain = await get(request, `${CHOOSER}${PRODUCT_NEXT}`);
    const buttonsOf = (html: string): string[] =>
      [...html.matchAll(/<button\b[^>]*>([^<]*)<\/button>/gu)].map(
        (match) => match[1] ?? "",
      );
    for (const headers of VARIANTS) {
      const varied = await get(request, `${CHOOSER}${PRODUCT_NEXT}`, headers);
      expect(buttonsOf(varied.html), JSON.stringify(headers)).toEqual(
        buttonsOf(plain.html),
      );
    }
  });
});

test.describe("the cookie (AC-90, T-96)", () => {
  test("no page view sets fo_dest; only a choice does", async ({ request }) => {
    for (const url of [
      "/en",
      "/en/poland/flowers",
      "/en/occasions",
      `${CHOOSER}${PRODUCT_NEXT}`,
      `${CHOOSER}${PRODUCT_NEXT}?to=Swedn`,
      `${CHOOSER}${PRODUCT_NEXT}?to=pl`,
      `${CHOICE}${PRODUCT_NEXT}?to=Swedn`,
    ]) {
      const answer = await get(request, url);
      expect(
        answer.setCookies.filter((line) => line.startsWith("fo_dest=")),
        url,
      ).toEqual([]);
    }
  });

  test("document.cookie gains fo_dest only after the choice", async ({
    page,
    context,
    baseURL,
  }) => {
    await keepPopupClosed(context, baseURL);
    await page.goto("/en");
    expect(await page.evaluate(() => document.cookie)).not.toContain("fo_dest");
    await page.goto(`${CHOOSER}${PRODUCT_NEXT}`);
    expect(await page.evaluate(() => document.cookie)).not.toContain("fo_dest");
    await expect(
      page
        .getByRole("main")
        .getByText(
          "We will remember this country on this device. Change it any time under Sending to.",
        ),
    ).toBeVisible();
    await page.getByRole("button", { name: "Poland", exact: true }).click();
    await page.waitForURL("**/en/poland/product/vistula-red");
    expect(await page.evaluate(() => document.cookie)).toContain("fo_dest=pl");
  });
});

test.describe("history, JavaScript on (AC-79, T-85)", () => {
  test("Back from the product page returns to the page before the chooser", async ({
    page,
    context,
    baseURL,
  }) => {
    await keepPopupClosed(context, baseURL);
    await page.goto("/en/occasions");
    await page.goto(`${CHOOSER}${PRODUCT_NEXT}`);
    // The replace lives in the motion module, which loads after the paint.
    await expect(page.locator("html[data-fo-motion]")).toHaveCount(1, {
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Poland", exact: true }).click();
    await page.waitForURL("**/en/poland/product/vistula-red");
    await page.goBack();
    await page.waitForURL("**/en/occasions");
    expect(new URL(page.url()).pathname).toBe("/en/occasions");
  });

  test("a typed name goes the same way", async ({ page, context, baseURL }) => {
    await keepPopupClosed(context, baseURL);
    await page.goto("/en/occasions");
    await page.goto(`${CHOOSER}${PRODUCT_NEXT}`);
    await expect(page.locator("html[data-fo-motion]")).toHaveCount(1, {
      timeout: 15_000,
    });
    const field = page.getByRole("main").getByLabel("Search all countries");
    await field.fill("Polska");
    await field.press("Enter");
    await page.waitForURL("**/en/poland/product/vistula-red");
    await page.goBack();
    await page.waitForURL("**/en/occasions");
  });
});

test.describe("history, JavaScript off (AC-79, T-85)", () => {
  test.use({ javaScriptEnabled: false });

  test("Back shows the chooser again with 200 and Continue first, never a redirect", async ({
    page,
    context,
    baseURL,
    request,
  }) => {
    await keepPopupClosed(context, baseURL);
    await page.goto("/en/occasions");
    await page.goto(`${CHOOSER}${PRODUCT_NEXT}`);
    await page.getByRole("button", { name: "Poland", exact: true }).click();
    await page.waitForURL("**/en/poland/product/vistula-red");
    await page.goBack();
    await page.waitForURL(`**${CHOOSER}${PRODUCT_NEXT}`);
    await expect(
      page.getByRole("button", { name: "Continue to Poland" }),
    ).toBeVisible();
    const again = await get(request, `${CHOOSER}${PRODUCT_NEXT}`, {
      cookie: "fo_dest=pl",
    });
    expect(again.status).toBe(200);
    expect(again.location).toBeUndefined();
  });
});
