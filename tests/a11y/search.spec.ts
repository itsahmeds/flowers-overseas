/**
 * axe on site search (spec 045 AC-29, T-29; AC-46's accessibility half; TASK-410).
 *
 *  - Every §2.7 state the results page can reach today, with and without a destination, at
 *    390 × 844 and 1440 × 900: zero serious or critical findings, no exception list. Each case
 *    first asserts the state it audits (`data-fo-search-state` on `<main>`), so a URL that drifts
 *    into another state cannot pass as this one. "Date hides some" is not reachable: no
 *    destination takes delivery dates (`deliveryDatesOpen`), so the date control is absent and the
 *    state is the unit suite's (T-15).
 *  - The header with its search form, and the opened suggestions listbox (on by default since
 *    §14 A-founder-2026-11-08a), at both sizes.
 *  - The field's accessible name is the resolved `nav.search.label`.
 *  - A query of `<script>alert(1)</script>` renders as text inside a `<bdi>` and opens no dialog.
 *  - Every control of the results page and the header form is at least 44 × 44 CSS px. Links
 *    inside running text are WCAG 2.5.8's inline exception and are not measured.
 *
 * `/admin/search` is not here: the a11y job runs against a build with no admin session and no
 * database (TASK-410's brief, carry-forward). Countries are test data; nothing under `src/` names
 * one.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

import { atRest } from "../support/at-rest.ts";

/** The resolved `nav.search.label` (`en`), read from the catalogue, never restated. */
const SEARCH_LABEL = (
  JSON.parse(
    readFileSync(
      resolve(import.meta.dirname, "../../messages/en.json"),
      "utf8",
    ),
  ) as { nav: { search: { label: string } } }
).nav.search.label;

const BLOCKING = new Set(["serious", "critical"]);
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const MIN_TARGET_PX = 44;

const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

const HEADER = "header[data-fo-header]";
const FIELD = `${HEADER} form[role=search] input[name=q]`;

/** [label, path, the `data-fo-search-state` the page must carry]. */
const STATES = [
  ["empty", "/en/search?to=pl", "empty"],
  ["empty, no destination", "/en/search", "noDestination-empty"],
  ["too short", "/en/search?q=r&to=pl", "tooShort"],
  ["results", "/en/search?q=roses&to=pl", "results"],
  ["results, no destination", "/en/search?q=roses", "noDestination-results"],
  ["no results", "/en/search?q=qqqqqq&to=pl", "noResults"],
  [
    "no results, no destination",
    "/en/search?q=qqqqqq",
    "noDestination-noResults",
  ],
  ["rate limited", "/en/-search/limited?q=roses&to=pl", "rateLimited"],
] as const;

async function blocking(page: Page, include?: string): Promise<unknown[]> {
  const builder = new AxeBuilder({ page }).withTags(TAGS);
  const results = await (
    include === undefined ? builder : builder.include(include)
  ).analyze();
  return results.violations
    .filter((violation) => BLOCKING.has(violation.impact ?? ""))
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      targets: violation.nodes.map((node) => node.target.join(" ")),
    }));
}

/**
 * Every visible control under `scope` smaller than 44 × 44 CSS px: buttons, fields, selects,
 * summaries, and links that are not inside running text (a `p`, or an `li` that holds text beside
 * the link).
 */
async function smallTargets(page: Page, scope: string): Promise<string[]> {
  return page.evaluate(
    ({ scope, min }) => {
      const inline = (element: Element): boolean => {
        if (element.tagName !== "A") return false;
        const parent = element.parentElement;
        if (parent === null) return false;
        if (parent.closest("p") !== null) return true;
        const own = (parent.textContent ?? "").trim();
        const link = (element.textContent ?? "").trim();
        return parent.tagName !== "LI" ? false : own !== link;
      };
      const out: string[] = [];
      for (const root of document.querySelectorAll(scope)) {
        for (const element of root.querySelectorAll(
          "a[href], button, input:not([type=hidden]), select, summary, textarea",
        )) {
          const box = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          if (box.width === 0 || box.height === 0) continue;
          if (style.visibility === "hidden") continue;
          if (inline(element)) continue;
          if (box.width < min || box.height < min) {
            const name =
              element.getAttribute("aria-label") ??
              (element.textContent ?? "").trim().slice(0, 40);
            out.push(
              `${element.tagName.toLowerCase()} "${name}" ${Math.round(box.width)}x${Math.round(box.height)}`,
            );
          }
        }
      }
      return out;
    },
    { scope, min: MIN_TARGET_PX },
  );
}

for (const size of SIZES) {
  test.describe(`${size.width} × ${size.height}`, () => {
    test.use({ viewport: size });

    for (const [label, path, state] of STATES) {
      test(`${label} (${path}): axe clean, 44 px targets`, async ({ page }) => {
        await page.goto(path);
        await expect(page.locator("main")).toHaveAttribute(
          "data-fo-search-state",
          state,
        );
        await atRest(page);
        expect(await blocking(page), path).toEqual([]);
        expect(
          await smallTargets(page, `main, ${HEADER} form[role=search]`),
          path,
        ).toEqual([]);
      });
    }

    test("the header with its search form: axe clean, the field named by nav.search.label", async ({
      page,
    }) => {
      await page.goto("/en");
      await atRest(page);
      const field = page.locator(FIELD).first();
      await expect(field).toBeVisible();
      await expect(field).toHaveAccessibleName(SEARCH_LABEL);
      expect(await blocking(page, HEADER)).toEqual([]);
      expect(await smallTargets(page, `${HEADER} form[role=search]`)).toEqual(
        [],
      );
    });

    test("the opened suggestions listbox: axe clean, options are links with nothing inside", async ({
      page,
    }) => {
      // TASK-410 found `nested-interactive` (serious) here: each `role="option"` held an `<a>`.
      // TASK-551 made each suggestion the `<a role="option">` itself; this case is its gate.
      await page.goto("/en");
      await atRest(page);
      const field = page.locator(FIELD).first();
      await field.click();
      await field.pressSequentially("ros");
      const listbox = page.locator("#header-search-lb");
      await expect(listbox).toBeVisible();
      await expect(field).toHaveAttribute("aria-expanded", "true");
      expect(await blocking(page, HEADER)).toEqual([]);
      const options = listbox.locator("[role=option]");
      expect(await options.count()).toBeGreaterThan(1);
      expect(
        await options.evaluateAll((nodes) =>
          nodes
            .filter((node) =>
              node.querySelector(
                "a, button, input, select, textarea, [tabindex]",
              ),
            )
            .map((node) => node.id),
        ),
      ).toEqual([]);
      await expect(
        listbox.locator("a[role=option][href]").first(),
      ).toBeVisible();
      expect(await smallTargets(page, "#header-search-lb")).toEqual([]);
    });
  });
}

test("a script as the query is text inside <bdi> and runs nothing", async ({
  page,
}) => {
  const query = "<script>alert(1)</script>";
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await page.goto(`/en/search?q=${encodeURIComponent(query)}&to=pl`);
  await atRest(page);
  await expect(page.locator("main bdi").filter({ hasText: query })).toHaveCount(
    1,
  );
  expect(await page.locator("main script").count()).toBe(0);
  expect(dialogs).toEqual([]);
});
