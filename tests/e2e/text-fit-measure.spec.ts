/**
 * T-124's unit cases (spec 004 §14 A-orchestrator-2026-12-09a, AC-118; TASK-248): the text-fit
 * measure on fixture HTML. The measure reads layout, which only a browser has, so its fixtures are
 * set into a blank page rather than rendered by Vitest's DOM-less `node` environment. No server is
 * involved: `page.setContent` needs none. Each case asserts the one failure its fixture is built
 * to produce, or none.
 */
import { expect, type Page, test } from "@playwright/test";

import {
  AC_118_OPTIONS,
  measureTextFit,
  type TextFitFailure,
} from "../support/text-fit.ts";

const VIEWPORT = { width: 800, height: 600 } as const;

const TWELVE_WORDS =
  "Every price here is the price you will pay, with delivery and tax";

async function measure(page: Page, body: string): Promise<TextFitFailure[]> {
  await page.setViewportSize(VIEWPORT);
  await page.setContent(
    `<!doctype html><html><head><style>
      body { margin: 0; font: 16px/1.4 sans-serif; }
      .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
        overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border-width: 0; }
      .row { display: flex; inline-size: 300px; gap: 0; }
      .row a { flex: none; inline-size: 120px; }
    </style></head><body>${body}</body></html>`,
  );
  const { failures } = await page
    .locator("body")
    .evaluate(measureTextFit, AC_118_OPTIONS);
  return [...failures];
}

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "e2e-desktop",
    "fixture geometry; measured once, in e2e-desktop",
  );
});

test("a 58 px column of twelve words fails (b)", async ({ page }) => {
  const failures = await measure(
    page,
    `<p id="note" style="inline-size: 58px">${TWELVE_WORDS}</p>`,
  );
  expect(
    failures.map(({ rule, selector, width }) => ({ rule, selector, width })),
  ).toEqual([{ rule: "b", selector: "p#note", width: 58 }]);
});

test("a 9 px column fails (b)", async ({ page }) => {
  const failures = await measure(
    page,
    `<div style="display: flex"><span id="hub" style="inline-size: 9px">We can make 40 of them there.</span></div>`,
  );
  expect(
    failures.map(({ rule, selector, width }) => ({ rule, selector, width })),
  ).toEqual([{ rule: "b", selector: "span#hub", width: 9 }]);
});

test("a nav item clipped by an overflow: hidden row fails (c)", async ({
  page,
}) => {
  const failures = await measure(
    page,
    `<nav class="row" style="overflow: hidden"><a id="one">Flowers</a><a id="two">Occasions</a><a id="three">Destinations</a></nav>`,
  );
  expect(
    failures.map(({ rule, selector, limit }) => ({ rule, selector, limit })),
  ).toEqual([{ rule: "c", selector: "a#three", limit: 300 }]);
});

test("the same row with overflow-x: auto passes", async ({ page }) => {
  const failures = await measure(
    page,
    `<nav class="row" style="overflow-x: auto"><a id="one">Flowers</a><a id="two">Occasions</a><a id="three">Destinations</a></nav>`,
  );
  expect(failures).toEqual([]);
});

test("an ellipsis field, a visually hidden span and a one-word 40 px label pass", async ({
  page,
}) => {
  const failures = await measure(
    page,
    `<div style="inline-size: 100px; overflow: hidden">
       <p style="inline-size: 300px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${TWELVE_WORDS}</p>
     </div>
     <span class="sr-only">${TWELVE_WORDS}</span>
     <div style="display: flex"><b style="inline-size: 40px">Roses</b></div>`,
  );
  expect(failures).toEqual([]);
});

test("two words whole on one line in a box under 12 advances pass", async ({
  page,
}) => {
  const failures = await measure(
    page,
    `<div style="display: flex"><span style="white-space: nowrap">By price</span></div>`,
  );
  expect(failures).toEqual([]);
});

test("a closed details' content is not measured, its summary is", async ({
  page,
}) => {
  const failures = await measure(
    page,
    `<details><summary id="sum" style="inline-size: 20px">Two words</summary><p style="inline-size: 20px">${TWELVE_WORDS}</p></details>`,
  );
  expect(failures.map(({ rule, selector }) => ({ rule, selector }))).toEqual([
    { rule: "b", selector: "summary#sum" },
  ]);
});

test("a page wider than its viewport fails (a)", async ({ page }) => {
  const failures = await measure(
    page,
    `<div style="inline-size: 2000px; block-size: 10px"></div>`,
  );
  expect(failures).toEqual([
    {
      rule: "a",
      selector: "html",
      width: 2000,
      limit: VIEWPORT.width,
      text: "",
    },
  ]);
});
