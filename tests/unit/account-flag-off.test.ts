/**
 * AC-34 / T-33, the account half (spec 018 §9 AC-34 as amended by §14 A-founder-2026-10-22;
 * TASK-346): with `account.open` off, every account route answers 404 before it reads a session,
 * an order or a cookie, and the owner-session invoice link opens nothing.
 *
 * Each page's default export runs with `@/lib/flags` answering off, in `en-gb` and `pl`, and must
 * throw Next's 404 (`notFound()`, digest `NEXT_HTTP_ERROR_FALLBACK;404`). With the flag on, the
 * same call gets past the gate and fails later on what a unit test does not have (a request scope,
 * a database), which proves the 404 is the flag's and not the test's. The reminders unsubscribe
 * page is the one account route with no flag: a one-click stop must work whatever the flags say
 * (AC-58).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const flags = vi.hoisted(() => ({ on: false, unreadable: false }));

vi.mock("@/lib/flags", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/flags")>()),
  isEnabled: () =>
    flags.unreadable
      ? Promise.reject(new Error("connect ECONNREFUSED"))
      : Promise.resolve(flags.on),
}));
vi.mock("next-intl/server", () => ({
  setRequestLocale: () => undefined,
  getTranslations: () => Promise.resolve((key: string) => key),
}));
vi.mock("next/headers", () => ({
  cookies: () => Promise.reject(new Error("no request scope")),
  headers: () => Promise.reject(new Error("no request scope")),
}));

type Page = (props: {
  params: Promise<Record<string, string>>;
  searchParams: Promise<Record<string, string>>;
}) => Promise<unknown>;

/** A page module; its default export is called as `Page`. */
type Loaded = Promise<{ readonly default: unknown }>;

const PAGES: readonly [string, () => Loaded][] = [
  [
    "account",
    () => import("../../src/app/[locale]/(account)/account/page.tsx"),
  ],
  [
    "sign-in/confirm",
    () =>
      import("../../src/app/[locale]/(account)/account/sign-in/confirm/page.tsx"),
  ],
  [
    "orders/[reference]",
    () =>
      import("../../src/app/[locale]/(account)/account/orders/[reference]/page.tsx"),
  ],
  [
    "details",
    () => import("../../src/app/[locale]/(account)/account/details/page.tsx"),
  ],
  [
    "emails/confirm",
    () =>
      import("../../src/app/[locale]/(account)/account/emails/confirm/page.tsx"),
  ],
  [
    "recipients",
    () =>
      import("../../src/app/[locale]/(account)/account/recipients/page.tsx"),
  ],
  [
    "reminders",
    () => import("../../src/app/[locale]/(account)/account/reminders/page.tsx"),
  ],
  [
    "privacy",
    () => import("../../src/app/[locale]/(account)/account/privacy/page.tsx"),
  ],
  [
    "privacy-request",
    () =>
      import("../../src/app/[locale]/(account)/account/privacy-request/page.tsx"),
  ],
];

/** The thrown digest, or the message of a plain error. */
async function outcome(page: Page, locale: string): Promise<string> {
  try {
    await page({
      params: Promise.resolve({ locale, reference: "FO-AB12-CD34" }),
      searchParams: Promise.resolve({}),
    });
    return "rendered";
  } catch (error) {
    if (typeof error === "object" && error !== null && "digest" in error) {
      return String((error as { digest: unknown }).digest);
    }
    return error instanceof Error ? error.message : String(error);
  }
}

const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";

describe("a flag that cannot be read is off: the account fails closed, never with a 500", () => {
  beforeEach(() => {
    flags.unreadable = true;
  });

  it("accountOpen, recipientsOpen, remindersOpen and the shell's creditOpen answer false", async () => {
    const request =
      await import("../../src/app/[locale]/(account)/account/_parts/account-request.ts");
    expect(await request.accountOpen("pl")).toBe(false);
    expect(await request.recipientsOpen()).toBe(false);
    expect(await request.remindersOpen()).toBe(false);
    expect(await request.creditOpen()).toBe(false);
    flags.unreadable = false;
    flags.on = true;
    expect(await request.creditOpen()).toBe(true);
  });
});

describe("account.open off: every account route is a 404 (AC-34, T-33)", () => {
  beforeEach(() => {
    flags.on = false;
    flags.unreadable = false;
  });

  for (const [name, load] of PAGES) {
    for (const locale of ["en-gb", "pl"]) {
      it(`${name} in ${locale}`, async () => {
        const page = (await load()).default as Page;
        expect(await outcome(page, locale)).toBe(NOT_FOUND);
        flags.on = true;
        expect(await outcome(page, locale)).not.toBe(NOT_FOUND);
      });
    }
  }

  it("the owner-session invoice link answers 404", async () => {
    const { GET } =
      await import("../../src/app/[locale]/(account)/account/invoices/[invoiceId]/route.ts");
    const response = await GET(
      new Request("https://flowersoverseas.com/pl/account/invoices/x"),
      {
        params: Promise.resolve({
          locale: "pl",
          invoiceId: "8b3f5e4c-ad60-4e3f-9c9b-4a7dae1f2c33",
        }),
      },
    );
    expect(response.status).toBe(404);
  });
});
