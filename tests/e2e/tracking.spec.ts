/**
 * The tracking routes on the built preview (spec 018 §5.3, §6; AC-7, AC-12; T-07 browser half,
 * T-12; TASK-338).
 *
 * The preview has no database and no `SIGNED_LINK_SECRET`, so only links that fail before either
 * is read are requested here: a token without a dot and one whose MAC is not 16 bytes. Both must
 * answer the one not-working page with status 404, in the URL's language, with the lookup form,
 * the robots meta and header, `no-store`, `Referrer-Policy: no-referrer`, and no canonical or
 * alternate. Forged, rotated and expired links resolve to the same failure value in
 * `tests/integration/tracking-page.test.ts`, which is what makes their page this one.
 */
import { expect, test } from "@playwright/test";

const LOCALES = [
  { code: "en-gb", lang: "en-GB", title: "This tracking link does not work." },
  { code: "pl", lang: "pl", title: "This tracking link does not work." },
] as const;

const BAD_TOKENS = ["not-a-token", "eyJ4IjoxfQ.c2hvcnQ"] as const;

test.describe("tracking: the not-working page (AC-7, AC-12)", () => {
  for (const locale of LOCALES) {
    test(`one 404 body for every bad link in ${locale.code}`, async ({
      page,
    }) => {
      const mains: string[] = [];
      for (const token of BAD_TOKENS) {
        const response = await page.goto(`/${locale.code}/track/${token}`);
        expect(response?.status()).toBe(404);
        const headers = response?.headers() ?? {};
        expect(headers["x-robots-tag"]).toBe("noindex, nofollow");
        expect(headers["cache-control"]).toContain("no-store");
        expect(headers["referrer-policy"]).toBe("no-referrer");
        await expect(page.locator("html")).toHaveAttribute("lang", locale.lang);
        // Two robots metas: ours (`transactionalMetadata()`, `noindex,nofollow`) and the
        // `noindex` Next 16 inserts for every `notFound()` thrown while the page streams
        // (`next/dist/server/app-render/make-get-server-inserted-html.js`). A crawler obeys the
        // union, so: exactly one carries ours, and none of them allows indexing.
        const robots = await page
          .locator('meta[name="robots"]')
          .evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute("content") ?? ""),
          );
        expect(
          robots.filter((content) => /noindex,\s*nofollow/u.test(content)),
        ).toHaveLength(1);
        expect(robots.filter((content) => !/noindex/u.test(content))).toEqual(
          [],
        );
        await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
        await expect(page.locator('link[rel="alternate"]')).toHaveCount(0);
        const main = page.locator('main[data-fo-track="not-working"]');
        await expect(main.locator("h1")).toHaveText(locale.title);
        // The lookup form itself (`../track/LookupForm.tsx`): since TASK-339 (spec 018 AC-8) it
        // posts to the bound `lookupTrackingAction`, not to a URL, so there is no `action` path
        // to read here. Where it lands is the JavaScript-off case below.
        await expect(main.locator("form[data-fo-track-lookup]")).toHaveCount(1);
        await expect(main.locator('input[name="reference"]')).toBeVisible();
        await expect(main.locator('input[name="email"]')).toBeVisible();
        // The body, less the server action's hidden fields: Next encrypts the bound locale with
        // a fresh IV per render, as a nonce differs per response.
        mains.push(
          await main.evaluate((node) => {
            const copy = node.cloneNode(true) as HTMLElement;
            for (const hidden of copy.querySelectorAll(
              'input[type="hidden"][name^="$ACTION"]',
            ))
              hidden.remove();
            return copy.innerHTML;
          }),
        );
      }
      expect(new Set(mains).size).toBe(1);
    });

    test.fixme(
      `the not-working page's form is the lookup in ${locale.code}, with JavaScript off`,
      {
        annotation: {
          type: "fixme",
          description:
            "NF-1 (TASK-621, ruling E3 on TASK-617): Next 16.4.6 ships an empty shell for a thrown notFound(), so this form needs JavaScript while the page keeps its 404",
        },
      },
      async ({ browser }) => {
        // AC-7 "the body offers the lookup form": a native POST of it answers as the lookup does
        // (AC-8), a 303 to the one sent page, whatever was typed.
        const context = await browser.newContext({ javaScriptEnabled: false });
        const page = await context.newPage();
        await page.goto(`/${locale.code}/track/${BAD_TOKENS[0]}`);
        const form = page.locator(
          'main[data-fo-track="not-working"] form[data-fo-track-lookup]',
        );
        await form.locator('input[name="reference"]').fill("FO-AB12CD");
        await form.locator('input[name="email"]').fill("buyer@example.com");
        await form.locator('button[type="submit"]').click();
        await expect(page).toHaveURL(
          new RegExp(`/${locale.code}/track\\?sent=1$`, "u"),
        );
        await context.close();
      },
    );
  }

  test("the photo and the calendar file answer a bare 404 for a bad link", async ({
    request,
  }) => {
    for (const path of ["photo", "calendar.ics"]) {
      const response = await request.get(`/en-gb/track/not-a-token/${path}`);
      expect(response.status()).toBe(404);
      expect(response.headers()["x-robots-tag"]).toBe("noindex, nofollow");
      expect(response.headers()["referrer-policy"]).toBe("no-referrer");
      expect(await response.text()).toBe("");
    }
  });
});
