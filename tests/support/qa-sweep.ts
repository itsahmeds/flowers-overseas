/**
 * What the persona journeys of the QA sweep share (spec 001 §14 A15, AC-34; TASK-578).
 *
 * **The origin.** `.github/workflows/qa-sweep.yml`'s `journeys` job serves the build on port 3100
 * with its own migrated and seeded Postgres 16, `checkout.open` on for `PL`, `MAILER=capture` and
 * the four people of `QA_PEOPLE`; `QA_E2E_BASE_URL` names it. Every other workflow runs
 * `tests/e2e/**` without it, so each journey skips there with `NO_QA_ORIGIN`: the journeys write
 * orders, sign people in and flip a flag, and only that job gives them ground of their own.
 *
 * **Sign-in.** The admin and florist surfaces mail a one-time link. The capturing mailer keeps it
 * in the server's memory and `GET /api/internal/mail-capture?to=` reads it back behind the
 * placeholder `INTERNAL_CRON_SECRET` the origin started with (spec 012 §2.2; TASK-217). A journey
 * asks for a link, waits for a message it had not seen before, and presses the confirm page's one
 * Continue button, as a person would.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { type APIRequestContext, type Page, expect } from "@playwright/test";
import postgres from "postgres";

import { INTERNAL_SECRET_HEADER } from "../../src/jobs/internal";
import { SAMPLE, press, text } from "./checkout-e2e";

export const QA_ORIGIN = process.env.QA_E2E_BASE_URL;

export const NO_QA_ORIGIN =
  "no QA origin: set QA_E2E_BASE_URL (the journeys job of qa-sweep.yml does)";

/** The people `qa-sweep.yml` adds before the origin starts; the addresses are restated there. */
export const QA_PEOPLE = {
  owner: "qa.owner@example.com",
  staff: "qa.staff@example.com",
  floristOne: "qa.florist.one@example.com",
  floristTwo: "qa.florist.two@example.com",
} as const;

/** The seeded demo shop each florist belongs to (`seed/plan.ts`'s `demoPartnerCode`). */
export const QA_SHOPS = { floristOne: "demo-pl-1", floristTwo: "demo-pl-2" };

/** The secret `serve.sh` started the server with: `.env.example`'s, read, not restated. */
const PLACEHOLDER_SECRET = (() => {
  const line = readFileSync(resolve(process.cwd(), ".env.example"), "utf8")
    .split(/\r?\n/u)
    .find((row) => row.startsWith("INTERNAL_CRON_SECRET="));
  return line?.slice("INTERNAL_CRON_SECRET=".length).trim() ?? "";
})();

/** The admin catalogue's message `key` (`messages/admin/en.json`, English only); throws when missing. */
export function adminText(key: string): string {
  const catalogue = JSON.parse(
    readFileSync(resolve(process.cwd(), "messages/admin/en.json"), "utf8"),
  ) as unknown;
  const value = key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        typeof node === "object" && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      catalogue,
    );
  if (typeof value !== "string") throw new Error(`no admin message ${key}`);
  return value;
}

interface CapturedMessage {
  readonly providerRef: string;
  readonly [field: string]: unknown;
}

/** Every message the capturing mailer holds for `to`, oldest first. */
async function mailTo(
  request: APIRequestContext,
  to: string,
): Promise<readonly CapturedMessage[]> {
  const response = await request.get(
    `/api/internal/mail-capture?to=${encodeURIComponent(to)}`,
    { headers: { [INTERNAL_SECRET_HEADER]: PLACEHOLDER_SECRET } },
  );
  expect(response.status(), "GET /api/internal/mail-capture").toBe(200);
  const body = (await response.json()) as {
    readonly messages: readonly CapturedMessage[];
  };
  return body.messages;
}

/** The references of the messages `to` holds now, so a later wait can tell a new one apart. */
export async function seenMail(
  request: APIRequestContext,
  to: string,
): Promise<ReadonlySet<string>> {
  return new Set((await mailTo(request, to)).map((m) => m.providerRef));
}

/**
 * The first match of `pattern` in a message to `to` that is not in `seen`, waiting up to 20 s for
 * it (the core sends after the response). Returns the first capture group.
 */
export async function awaitMailMatch(
  request: APIRequestContext,
  to: string,
  seen: ReadonlySet<string>,
  pattern: RegExp,
): Promise<string> {
  let found = "";
  await expect
    .poll(
      async () => {
        const fresh = (await mailTo(request, to)).filter(
          (m) => !seen.has(m.providerRef),
        );
        for (const message of fresh.toReversed()) {
          const match = pattern.exec(JSON.stringify(message));
          if (match?.[1] !== undefined) {
            found = match[1];
            return true;
          }
        }
        return false;
      },
      {
        message: `a new mail to ${to} matching ${pattern.source}`,
        timeout: 20_000,
      },
    )
    .toBe(true);
  return found;
}

export type Surface = "admin" | "vendor";

/**
 * Sign `email` in to `surface` through its own form, the captured link and the confirm page's
 * Continue button. Lands on the surface's home.
 */
export async function signIn(
  page: Page,
  surface: Surface,
  email: string,
): Promise<void> {
  const seen = await seenMail(page.request, email);
  const signInPage = await page.goto(`/${surface}/sign-in`);
  expect(signInPage?.status(), `/${surface}/sign-in`).toBe(200);
  const form = page.locator(`form[action="/${surface}/api/auth/request"]`);
  await form.locator('input[name="email"]').fill(email);
  await form.locator('button[type="submit"]').click();
  await page.waitForLoadState("domcontentloaded");
  const token = await awaitMailMatch(
    page.request,
    email,
    seen,
    new RegExp(`/${surface}/sign-in/confirm\\?t=([A-Za-z0-9_-]+)`, "u"),
  );
  await page.goto(`/${surface}/sign-in/confirm?t=${token}`);
  await page
    .locator(
      `form[action="/${surface}/api/auth/confirm"] button[type="submit"]`,
    )
    .click();
  await page.waitForLoadState("domcontentloaded");
  await expect(page).toHaveURL(new RegExp(`/${surface}/?(?:\\?.*)?$`, "u"));
}

/** The product page a buyer reaches from the home page of `locale`, through the PL shop root. */
export const SHOP = {
  en: {
    home: "/en",
    root: "/en/poland/flowers",
    product: "/en/poland/product/",
  },
  de: { home: "/de", root: "/de/polen/blumen", product: "/de/polen/produkt/" },
} as const;

export type BuyerLocale = keyof typeof SHOP;

export interface PlacedOrder {
  readonly reference: string;
  /** The total the review stated before placing. */
  readonly total: string;
}

/** A buyer address unique to this run and journey, so a lookup reads this journey's mail only. */
export function buyerEmail(journey: string): string {
  return `qa.buyer.${journey}.${Date.now().toString(36)}@example.com`;
}

/** Step 1 with "Use sample details" and the first open date. */
export async function recipientStep(page: Page): Promise<void> {
  await page.locator('button[value="sample"]').click();
  await page.waitForLoadState("domcontentloaded");
  // The sample is a post and a fresh render: wait for it before reading the dates.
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

/** Step 3 with this journey's own buyer address, and the sample's name and country where empty. */
export async function detailsStep(page: Page, email: string): Promise<void> {
  await page.locator("#co-email").fill(email);
  if ((await page.locator("#co-buyerName").inputValue()) === "") {
    await page.locator("#co-buyerName").fill(SAMPLE.buyer.buyerName);
  }
  if ((await page.locator("#co-residenceCountry").inputValue()) === "") {
    await page
      .locator("#co-residenceCountry")
      .selectOption(SAMPLE.buyer.residenceCountry);
  }
}

/**
 * The demo checkout from a product page already open to its confirmation: sample recipient, first
 * open date, `message` on the card, `email` as the buyer. Returns the reference and the total the
 * review stated.
 */
export async function checkoutFromProduct(
  page: Page,
  locale: BuyerLocale,
  options: { readonly email: string; readonly message: string },
): Promise<PlacedOrder> {
  await page.locator('[data-fo-pdp-entry] button[value="checkout"]').click();
  await page.waitForLoadState("domcontentloaded");
  await expect(page.locator("[data-fo-checkout]")).toHaveAttribute(
    "data-fo-checkout",
    "recipient",
  );
  await recipientStep(page);
  await press(page, text(locale, "checkout.action.toYourCard"));
  await expect(page.locator("[data-fo-checkout]")).toHaveAttribute(
    "data-fo-checkout",
    "card",
  );
  await page.locator("#co-cardMessage").fill(options.message);
  await press(page, text(locale, "checkout.action.toCard"));
  await expect(page.locator("[data-fo-checkout]")).toHaveAttribute(
    "data-fo-checkout",
    "details",
  );
  await detailsStep(page, options.email);
  await press(page, text(locale, "checkout.action.toReview"));
  await expect(page.locator("[data-fo-checkout]")).toHaveAttribute(
    "data-fo-checkout",
    "review",
  );
  await expect(page.locator("[data-fo-review]")).toContainText(options.message);
  const total = await reviewTotal(page);
  await press(page, text(locale, "checkout.demo.place"));
  await expect(page).toHaveURL(new RegExp(`/${locale}/checkout/done$`, "u"));
  const done = page.locator("[data-fo-confirmation]");
  await expect(done).toBeVisible();
  const reference =
    (await done.locator("[data-fo-reference]").first().textContent()) ?? "";
  const match = /FO-[0-9A-Z]{4}-[0-9A-Z]{4}/u.exec(reference);
  expect(match, "the confirmation's reference").not.toBeNull();
  return { reference: match?.[0] ?? "", total };
}

/** The all-in total the review states (the summary panel's `[data-fo-total]`). */
export async function reviewTotal(page: Page): Promise<string> {
  const figure = page.locator("[data-fo-total] strong").first();
  await expect(figure, "the review's total").toBeVisible();
  return (await figure.innerText()).trim();
}

/** A demo order on the PL product page `path`, for the staff and edge journeys. */
export async function placeDemoOrder(
  page: Page,
  locale: BuyerLocale,
  path: string,
  email: string,
): Promise<PlacedOrder> {
  const product = await page.goto(path);
  expect(product?.status(), path).toBe(200);
  return checkoutFromProduct(page, locale, {
    email,
    message: "Happy birthday from far away",
  });
}

/** How many orders the QA database holds (`QA_DATABASE_URL`, the journeys job's service). */
export async function orderCount(): Promise<number> {
  const url = process.env.QA_DATABASE_URL;
  if (url === undefined) throw new Error("QA_DATABASE_URL is not set");
  const sql = postgres(url, { max: 1 });
  try {
    const [row] = await sql<
      { n: number }[]
    >`select count(*)::int as n from "order"`;
    return row?.n ?? 0;
  } finally {
    await sql.end();
  }
}
