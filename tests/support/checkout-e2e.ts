/**
 * What the checkout's browser suites share (spec 010 §12 task 8; TASK-208): the database-backed
 * origin, the four locales' product pages, the message catalogue, and the few moves every suite
 * makes (start a demo order from the product page, press a step's visible submit, read a step).
 *
 * **The origin.** Every other e2e spec runs against the database-less preview origin. The checkout
 * writes a draft and places an order, so the `e2e` shards of `ci.yml` serve the same build a second
 * time on port 3100 with a migrated, seeded Postgres 16 and `checkout.open` on for `PL`;
 * `CHECKOUT_E2E_BASE_URL` names it. Without it a suite skips locally with the reason, and throws in
 * CI, where a skip would hide the only browser run of the checkout.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { type Page, expect } from "@playwright/test";

import { CHECKOUT_SAMPLES } from "../../src/config/checkout-samples";
import { formatDate } from "../../src/modules/i18n/format";
import type { LocaleCode } from "../../src/modules/i18n/registry";
import { settleImages } from "./settle-images";

export const CHECKOUT_ORIGIN = process.env.CHECKOUT_E2E_BASE_URL;
const IN_CI = process.env.CI === "true" || process.env.CI === "1";

if (CHECKOUT_ORIGIN === undefined && IN_CI) {
  throw new Error(
    "CHECKOUT_E2E_BASE_URL is not set: the e2e job must serve the database-backed origin (ci.yml, TASK-208)",
  );
}

export const NO_ORIGIN_REASON =
  "no database-backed origin: set CHECKOUT_E2E_BASE_URL (the e2e job in ci.yml does)";

/**
 * The checkout origin's server log, for the AC-34 log scan: `CHECKOUT_E2E_SERVER_LOG`, else the
 * file `serve.sh` writes for port 3100 on a runner (`$RUNNER_TEMP/preview-origin-3100.log`).
 * `undefined` locally when neither exists; in CI a missing log is an error, never a skip.
 */
export function checkoutServerLog(): string | undefined {
  const named =
    process.env.CHECKOUT_E2E_SERVER_LOG ??
    (process.env.RUNNER_TEMP === undefined
      ? undefined
      : join(process.env.RUNNER_TEMP, "preview-origin-3100.log"));
  if (named !== undefined && existsSync(named)) return named;
  if (IN_CI) {
    throw new Error(
      `the checkout origin's server log is missing (${named ?? "unnamed"}): serve.sh writes it on port 3100`,
    );
  }
  return undefined;
}

/** The two journey locales (`en-gb`, `pl`) and the other two of the four-locale matrix. */
export const PDP = {
  en: "/en/poland/product/amber-hour",
  "en-gb": "/en-gb/poland/product/amber-hour",
  de: "/de/polen/produkt/amber-hour",
  pl: "/pl/polska/produkt/amber-hour",
} as const;

export type CheckoutLocale = keyof typeof PDP;

export const FOUR_LOCALES = ["en", "en-gb", "de", "pl"] as const;
export const JOURNEY_LOCALES = ["en-gb", "pl"] as const;

type Messages = Record<string, unknown>;

const catalogues = new Map<string, Messages>();

function catalogue(locale: string): Messages {
  const file = locale === "pl" ? "pl" : locale === "de" ? "de" : "en";
  const cached = catalogues.get(file);
  if (cached !== undefined) return cached;
  const read = JSON.parse(
    readFileSync(resolve(process.cwd(), "messages", `${file}.json`), "utf8"),
  ) as Messages;
  catalogues.set(file, read);
  return read;
}

/** The message `key` in `locale`'s catalogue; throws when it is missing. */
export function text(locale: string, key: string): string {
  const value = key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        typeof node === "object" && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      catalogue(locale),
    );
  if (typeof value !== "string") throw new Error(`no message ${key}`);
  return value;
}

export const SAMPLE = CHECKOUT_SAMPLES.PL;
export const CARD = {
  message: "Happy birthday from far away",
  signAs: "Love, Kasia",
};
export const REFERENCE = /FO-[0-9A-Z]{4}-[0-9A-Z]{4}/u;

/** Every value a URL or a log line must never carry (AC-34), for the draft `token`. */
export function personalValues(token: string): string[] {
  return [
    token,
    SAMPLE.recipient.fields.fullName,
    SAMPLE.recipient.fields.street,
    SAMPLE.recipient.fields.postcode,
    SAMPLE.recipient.fields.phone,
    SAMPLE.recipient.fields.phone.replaceAll(" ", ""),
    SAMPLE.buyer.email,
    SAMPLE.buyer.buyerName,
    CARD.message,
    CARD.signAs,
  ];
}

/** The visible submit with this label: the form's own on a wide screen, the sticky bar's on a phone. */
export async function press(page: Page, label: string): Promise<void> {
  // The stylesheet decides which of the two is shown, so wait for it before choosing.
  await page.waitForLoadState("load");
  await page
    .locator('button[type="submit"]:not([aria-hidden="true"])', {
      hasText: label,
    })
    .filter({ visible: true })
    .first()
    .click();
  await page.waitForLoadState("domcontentloaded");
}

/** The screen the checkout drew: `recipient`, `card`, `details`, `review`, `closed`, … */
export async function expectScreen(page: Page, screen: string): Promise<void> {
  await expect(page.locator("[data-fo-checkout]")).toHaveAttribute(
    "data-fo-checkout",
    screen,
  );
}

/** "Try a demo order" on the product page: step 1 with a fresh draft. */
export async function startDemo(
  page: Page,
  locale: CheckoutLocale,
): Promise<void> {
  const product = await page.goto(PDP[locale]);
  expect(product?.status(), PDP[locale]).toBe(200);
  await page.locator('[data-fo-pdp-entry] button[value="checkout"]').click();
  await page.waitForLoadState("domcontentloaded");
  await expectScreen(page, "recipient");
}

/** Step 1 with "Use sample details", and a date if none is chosen yet. */
export async function applySample(page: Page): Promise<void> {
  await page.locator('button[value="sample"]').click();
  await page.waitForLoadState("domcontentloaded");
  await expect(page.locator("#co-fullName")).toHaveValue(
    SAMPLE.recipient.fields.fullName,
  );
  if (
    (await page.locator('input[name="deliveryDate"]:checked').count()) === 0
  ) {
    await page
      .locator('input[name="deliveryDate"]:not([disabled])')
      .first()
      .check({ force: true });
  }
}

/** Step 3's buyer fields, each filled where it is empty. */
export async function fillDetails(page: Page): Promise<void> {
  if ((await page.locator("#co-email").inputValue()) === "") {
    await page.locator("#co-email").fill(SAMPLE.buyer.email);
  }
  if ((await page.locator("#co-buyerName").inputValue()) === "") {
    await page.locator("#co-buyerName").fill(SAMPLE.buyer.buyerName);
  }
  if ((await page.locator("#co-residenceCountry").inputValue()) === "") {
    await page
      .locator("#co-residenceCountry")
      .selectOption(SAMPLE.buyer.residenceCountry);
  }
}

/** Tab (at most `limit` times) until the focused element matches `selector`. */
export async function tabTo(
  page: Page,
  selector: string,
  limit = 120,
): Promise<void> {
  for (let presses = 0; presses < limit; presses += 1) {
    const there = await page.evaluate(
      (wanted) => document.activeElement?.matches(wanted) === true,
      selector,
    );
    if (there) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${selector} in ${String(limit)} presses`);
}

/** The step's own visible submit, reached with Tab and pressed with Enter. */
export async function submitByKeyboard(
  page: Page,
  label: string,
): Promise<void> {
  await page.waitForLoadState("load");
  const id = await page
    .locator('button[type="submit"]:not([aria-hidden="true"])', {
      hasText: label,
    })
    .filter({ visible: true })
    .first()
    .evaluate((button) => {
      button.setAttribute("data-fo-keyboard-target", "");
      return true;
    });
  expect(id).toBe(true);
  await tabTo(page, "[data-fo-keyboard-target]");
  await page.keyboard.press("Enter");
  await page.waitForLoadState("domcontentloaded");
}

/** axe's serious and critical violations on the page (AC-37), as `id: targets` lines. */
export async function seriousViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  return results.violations
    .filter(
      (violation) =>
        violation.impact === "serious" || violation.impact === "critical",
    )
    .map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(", ")}`,
    );
}

/* -------------------------------------------------------------------------- */
/* Baselines (T-39, T-79)                                                      */
/* -------------------------------------------------------------------------- */

const DATED_STYLE = resolve(process.cwd(), "tests/e2e/checkout-dated.css");
const DATE_MARK = "[date]";
const DATE_STYLES = [
  "deliveryDate",
  "calendarDate",
  "weekdayDayMonth",
  "dayMonth",
  "longDate",
] as const;

/** Every date the checkout may print for the next 60 days, longest first. */
function datesFrom(locale: LocaleCode, today: Date): string[] {
  const out = new Set<string>();
  for (let offset = 0; offset < 60; offset += 1) {
    const day = new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate() + offset,
        12,
      ),
    );
    for (const style of DATE_STYLES) {
      out.add(formatDate(day, locale, style, "Europe/Warsaw"));
    }
  }
  return [...out].toSorted((a, b) => b.length - a.length);
}

/**
 * Replace each of `dates`, and the order reference, in `<main>`'s text with a fixed mark, and keep
 * doing so: an island that renders a date after hydration (step 1's date line) is marked again
 * by a `MutationObserver`, so the picture never catches the real date.
 */
async function markDates(page: Page, dates: readonly string[]): Promise<void> {
  await page.evaluate(
    ({ list, mark, reference }) => {
      const main = document.querySelector("main");
      if (main === null) return;
      const pattern = new RegExp(reference, "gu");
      const apply = (): void => {
        const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
        for (
          let node = walker.nextNode();
          node !== null;
          node = walker.nextNode()
        ) {
          let value = (node.nodeValue ?? "").replace(pattern, "FO-0000-0000");
          for (const date of list) value = value.split(date).join(mark);
          if (value !== node.nodeValue) node.nodeValue = value;
        }
      };
      apply();
      new MutationObserver(apply).observe(main, {
        subtree: true,
        childList: true,
        characterData: true,
      });
    },
    { list: dates, mark: DATE_MARK, reference: REFERENCE.source },
  );
}

/**
 * A full-page baseline of the screen as it stands: fonts and images settled, at the top, today's
 * dates and the order reference replaced by fixed marks, the calendar hidden
 * (`tests/e2e/checkout-dated.css`).
 */
export async function shootStill(
  page: Page,
  name: string,
  locale: LocaleCode,
): Promise<void> {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await settleImages(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await markDates(page, datesFrom(locale, new Date()));
  await expect(page).toHaveScreenshot(name, {
    fullPage: true,
    stylePath: DATED_STYLE,
  });
}
