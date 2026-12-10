/**
 * The account's nav on a phone (spec 018 §14 C.13, `docs/design/wireframes/account-*-mobile.dc.html`
 * `.M .ac-nav`; TASK-620): at 390 px the list is one scrolling row of chips, so
 *
 * - every item keeps its words on one line (red with `whitespace-nowrap` or the items' `flex-none`
 *   taken off: squeezed into 390 px, the pl "Twoje dane" and "Wyloguj się" wrapped and "Wyloguj
 *   się" ran off the right edge);
 * - scrolled to its end, the row shows "Sign out" whole, inside the row's own box;
 * - the row scrolls inside the page: the page itself is no wider than the screen and the row ends
 *   at its edge (red with the nav's `min-w-0` taken off, when the chips' width widened the
 *   account's grid column and every card ran past the right edge).
 *
 * The surface is the real `AccountShell` over the dev gallery's fixture
 * (`/dev/components/spec-018/{locale}/details-emails`, the page `sign-in-express` photographs).
 */
import { expect, test } from "@playwright/test";

const LOCALES = ["en-gb", "pl"] as const;

for (const locale of LOCALES) {
  test(`${locale} at 390 px: each account nav item is one line and Sign out scrolls fully into view`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const path = `/dev/components/spec-018/${locale}/details-emails`;
    const response = await page.goto(path);
    expect(
      response?.status(),
      `${path} must be served; is ENABLE_DEV_UI=true on the target?`,
    ).toBe(200);

    const nav = page.locator("[data-fo-account] nav");
    const items = nav.locator("a, button");
    await expect(items.last()).toBeAttached();
    const wrapped = await items.evaluateAll((elements) =>
      elements.flatMap((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const lines = new Set(
          Array.from(range.getClientRects(), (rect) => Math.round(rect.top)),
        ).size;
        return lines === 1
          ? []
          : [`${element.textContent ?? ""}: ${String(lines)} lines`];
      }),
    );
    expect(wrapped).toEqual([]);

    const fit = await nav.locator("ul").evaluate((list) => {
      list.scrollLeft = list.scrollWidth;
      const box = list.getBoundingClientRect();
      const signOut = list.querySelector("button[type=submit]");
      const button = signOut?.getBoundingClientRect();
      return {
        start: button?.left ?? Number.NaN,
        end: button?.right ?? Number.NaN,
        rowStart: box.left,
        rowEnd: box.right,
      };
    });
    expect(fit.start).toBeGreaterThanOrEqual(fit.rowStart);
    expect(fit.end).toBeLessThanOrEqual(fit.rowEnd);

    const page390 = await page.evaluate(() => ({
      overflow:
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
      rowEnd:
        document
          .querySelector("[data-fo-account] nav ul")
          ?.getBoundingClientRect().right ?? Number.NaN,
      width: document.documentElement.clientWidth,
    }));
    expect(page390.overflow, "the page is wider than the screen").toBe(0);
    expect(page390.rowEnd).toBeLessThanOrEqual(page390.width);
  });
}
