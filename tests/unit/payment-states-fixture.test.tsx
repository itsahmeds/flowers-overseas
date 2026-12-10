/**
 * `/dev/components/payments/{locale}/{state}` (spec 013 AC-34's audit surface, T-34; TASK-265):
 * the route the axe and visual suites open, rendered here so a wrong state fails before a browser
 * runs. Each state draws the page's own code over the fixtures: step 3 ready (no message) and
 * declined (the bank's decline sentence in the alert region), and each confirmation state with
 * its §5.3 sentence; `<main>` carries the locale's `lang` and `dir`; unknown values and a missing
 * `ENABLE_DEV_UI` are a 404.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createTranslator } from "next-intl";

vi.hoisted(() => {
  process.env["ENABLE_PSEUDO_LOCALES"] = "true";
});

import type { LocaleCode } from "../../src/config/locales.ts";
import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";

vi.mock("next-intl/server", () => ({
  setRequestLocale: vi.fn(),
  getTranslations: ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace?: string;
  }) =>
    Promise.resolve(
      createTranslator({
        locale,
        messages: loadMessages(locale, MESSAGE_NAMESPACES),
        ...(namespace === undefined ? {} : { namespace }),
      } as Parameters<typeof createTranslator>[0]),
    ),
}));
vi.mock("next/headers", () => ({ cookies: vi.fn(), headers: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: vi.fn(),
}));
vi.mock("../../src/app/[locale]/(checkout)/checkout/pay-actions.ts", () => ({
  payStepAction: vi.fn(),
  payDeclinedAction: vi.fn(),
}));

const { default: PaymentStatesFixturePage } =
  await import("../../src/app/(dev)/dev/components/payments/[locale]/[segment]/page.tsx");
const { PAYMENT_HARNESS_STATES } =
  await import("../../src/app/(dev)/dev/components/payment-state-names.ts");

const en = createTranslator({
  locale: "en-gb",
  messages: loadMessages("en-gb", MESSAGE_NAMESPACES),
} as Parameters<typeof createTranslator>[0]) as unknown as (
  key: string,
  values?: Record<string, unknown>,
) => string;

async function page(locale: string, segment: string): Promise<string> {
  const element = await PaymentStatesFixturePage({
    params: Promise.resolve({ locale, segment }),
  });
  return renderToStaticMarkup(element);
}

/** The sentence each fixture must show in `en-gb` (Appendix A and spec 018's labels). */
const SENTENCE: Readonly<Record<string, string>> = {
  "step3-ready": en("payments.step.payTitle"),
  "step3-declined": en("payments.error.cardDeclined"),
  paid: en("payments.confirmation.paid"),
  "not-completed": en("payments.confirmation.notCompleted"),
  "cancelled-unpaid": en("payments.confirmation.cancelled"),
  "being-made": en("tracking.headline.beingMade"),
  "on-its-way": en("tracking.headline.onItsWay"),
  delivered: en("tracking.headline.delivered"),
  closed: en("tracking.headline.closed"),
  "cancelled-by-you-refunding": en(
    "payments.confirmation.cancelledByYouRefunding",
    { amount: "£45.90" },
  ),
  "cancelled-by-you-refunded": en(
    "payments.confirmation.cancelledByYouRefunded",
    { amount: "£45.90" },
  ),
  "not-delivered-refunding": en("payments.confirmation.notDeliveredRefunding", {
    amount: "£45.90",
  }),
  "not-delivered-refunded": en("payments.confirmation.notDeliveredRefunded", {
    amount: "£45.90",
  }),
};

function visible(html: string): string {
  return html
    .replace(/<[^>]+>/gu, " ")
    .replace(/&#x27;/gu, "'")
    .replace(/\s+/gu, " ");
}

describe("the payment states fixture route (spec 013 AC-34 surface)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("serves thirteen states: step 3 ready and declined, and eleven confirmation states", () => {
    expect([...PAYMENT_HARNESS_STATES].sort()).toEqual(
      Object.keys(SENTENCE).sort(),
    );
  });

  it.each(Object.entries(SENTENCE))(
    "en-gb %s shows its sentence",
    async (state, sentence) => {
      vi.stubEnv("ENABLE_DEV_UI", "true");
      const html = await page("en-gb", state);
      expect(html).toContain(`data-fo-payment-state="${state}"`);
      expect(visible(html)).toContain(sentence);
    },
  );

  it("the decline sentence is only on the declined state", async () => {
    vi.stubEnv("ENABLE_DEV_UI", "true");
    const decline = en("payments.error.cardDeclined");
    expect(visible(await page("en-gb", "step3-ready"))).not.toContain(decline);
    expect(await page("en-gb", "step3-declined")).toMatch(
      /role="alert"[^>]*>\s*<p[^>]*>[^<]*declined/u,
    );
  });

  it.each([
    ["pl", "pl", "ltr"],
    ["ar-XB", "ar-XB", "rtl"],
  ] as const)(
    "%s: <main> carries the locale's lang and dir",
    async (locale, lang, dir) => {
      vi.stubEnv("ENABLE_DEV_UI", "true");
      const main = /<main[^>]*>/u.exec(
        await page(locale as LocaleCode, "paid"),
      )?.[0];
      expect(main).toContain(`lang="${lang}"`);
      expect(main).toContain(`dir="${dir}"`);
    },
  );

  it.each(["en-gb", "pl"])(
    "%s: the confirmation's order card shows Amber Hour's photograph",
    async (locale) => {
      vi.stubEnv("ENABLE_DEV_UI", "true");
      expect(await page(locale, "paid")).toMatch(
        /data-fo-media-asset="fo-bq-001-hero"[^>]*>\s*<picture/u,
      );
    },
  );

  it.each([
    ["pl", "18 łodyg"],
    ["en-gb", "18 stems"],
  ])(
    "%s step 3: the order's tier line is in the page's language (TASK-631, I18N-2)",
    async (locale, line) => {
      vi.stubEnv("ENABLE_DEV_UI", "true");
      const html = visible(await page(locale, "step3-ready"));
      expect(html).toContain(line);
      if (locale === "pl") expect(html).not.toContain("18 stems");
    },
  );

  it("ar-XB: the order card has no photograph, because the pseudo-locale has no alt text", async () => {
    vi.stubEnv("ENABLE_DEV_UI", "true");
    expect(await page("ar-XB", "paid")).not.toContain("data-fo-media-asset");
  });

  it.each([
    ["en-gb", "nope"],
    ["xx", "paid"],
  ])("%s/%s is a 404", async (locale, state) => {
    vi.stubEnv("ENABLE_DEV_UI", "true");
    await expect(page(locale, state)).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("is a 404 without ENABLE_DEV_UI", async () => {
    vi.stubEnv("ENABLE_DEV_UI", "false");
    await expect(page("en-gb", "paid")).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
