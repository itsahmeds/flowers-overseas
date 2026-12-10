/**
 * Spec 011 AC-4 / T-04 (TASK-210): the landing's payout example and `src/config/florists.ts`.
 *
 *  - The buyer's amount equals `formatMoney` of the catalogue's **active** retail row for the
 *    configured (product, `PL`, tier), read here straight from the price rows, in each locale.
 *  - Changing that dataset row changes the rendered string, with no edit to the config.
 *  - The config's parse fails for a payout at or above the retail amount, a float, a zero, a
 *    negative and a currency mismatch.
 *
 * And the file's other contracts: the partner statuses mirror the database enum, the example's
 * recipient is the shared Polish sample, and production signs nobody in during Phase 0.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { partnerStatuses } from "../../db/schema/partners.ts";
import { englishRun } from "../../scripts/i18n-english.ts";
import { CHECKOUT_SAMPLES } from "../../src/config/checkout-samples.ts";
import {
  floristsConfig,
  FLORIST_BASE_PATH,
  FloristsConfigSchema,
  FLORIST_PARTNER_STATUSES,
  floristsConfigSchemaFor,
  signInPolicy,
} from "../../src/config/florists.ts";
import { staticPriceProvider } from "../../src/modules/catalog/static/index.ts";
import { formatMoney } from "../../src/modules/i18n/index.ts";
import { payoutExampleView } from "../../src/modules/partners/index.ts";

const LOCALES = ["en", "en-gb", "de", "pl"] as const;
const { productId, tier, countryIso2 } = floristsConfig.payoutExample;

/** The one active retail row of the configured example, from the dataset itself. */
async function activeRow() {
  const rows = await staticPriceProvider.countryPrices();
  const matches = rows.filter(
    (row) =>
      row.sku === productId &&
      row.tierKey === tier &&
      row.countryIso2 === countryIso2 &&
      row.surchargeKind === null &&
      row.activeTo === null,
  );
  expect(matches).toHaveLength(1);
  const row = matches[0];
  if (row === undefined) throw new Error("no active row");
  return row;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AC-4: the buyer's amount is resolved, never copied", () => {
  it.each(LOCALES)(
    "equals formatMoney of the active retail row in %s",
    async (locale) => {
      const row = await activeRow();
      const view = await payoutExampleView(locale);
      expect(view.retail).toEqual({
        amountMinor: row.retailMinor,
        currency: row.currency,
      });
      expect(view.retailLabel).toBe(
        formatMoney(
          { amountMinor: row.retailMinor, currency: row.currency },
          locale,
        ),
      );
      expect(view.payoutLabel).toBe(
        formatMoney({ amountMinor: 14_900, currency: "PLN" }, locale),
      );
    },
  );

  it("changes when the dataset row changes, with no edit to florists.ts", async () => {
    const row = await activeRow();
    const before = await payoutExampleView("en");
    const rows = await staticPriceProvider.countryPrices();
    vi.spyOn(staticPriceProvider, "countryPrices").mockResolvedValue(
      rows.map((candidate) =>
        candidate === row
          ? { ...candidate, retailMinor: row.retailMinor + 1000 }
          : candidate,
      ),
    );
    const after = await payoutExampleView("en");
    expect(after.retail.amountMinor).toBe(row.retailMinor + 1000);
    expect(after.retailLabel).not.toBe(before.retailLabel);
    expect(after.retailLabel).toBe(
      formatMoney(
        { amountMinor: row.retailMinor + 1000, currency: row.currency },
        "en",
      ),
    );
    // The payout is the authored figure, untouched by the price.
    expect(after.payoutLabel).toBe(before.payoutLabel);
  });

  it("refuses to render when the dataset row falls to the payout", async () => {
    const row = await activeRow();
    const rows = await staticPriceProvider.countryPrices();
    vi.spyOn(staticPriceProvider, "countryPrices").mockResolvedValue(
      rows.map((candidate) =>
        candidate === row
          ? {
              ...candidate,
              retailMinor: floristsConfig.payoutExample.payoutMinor,
            }
          : candidate,
      ),
    );
    await expect(payoutExampleView("en")).rejects.toThrow(/below the retail/u);
  });
});

describe("AC-4: the config's parse", () => {
  const retail = { amountMinor: 22_900, currency: "PLN" };
  const withPayout = (
    payout: Partial<typeof floristsConfig.payoutExample>,
  ) => ({
    ...floristsConfig,
    payoutExample: { ...floristsConfig.payoutExample, ...payout },
  });

  it("accepts the committed config against a retail above the payout", () => {
    expect(
      floristsConfigSchemaFor(retail).safeParse(floristsConfig).success,
    ).toBe(true);
  });

  it.each([
    ["equal to the retail amount", { payoutMinor: 22_900 }, "payoutMinor"],
    ["above the retail amount", { payoutMinor: 22_901 }, "payoutMinor"],
    ["a float", { payoutMinor: 149.5 }, "payoutMinor"],
    ["zero", { payoutMinor: 0 }, "payoutMinor"],
    ["negative", { payoutMinor: -100 }, "payoutMinor"],
    ["in another currency", { currency: "EUR" }, "currency"],
  ] as const)("fails for a payout %s", (_what, payout, field) => {
    const result = floristsConfigSchemaFor(retail).safeParse(
      withPayout(payout),
    );
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join("."))).toContain(
      `payoutExample.${field}`,
    );
  });

  it("passes one minor unit below the retail amount", () => {
    expect(
      floristsConfigSchemaFor(retail).safeParse(
        withPayout({ payoutMinor: 22_899 }),
      ).success,
    ).toBe(true);
  });

  it("is strict: an unknown key fails", () => {
    expect(
      FloristsConfigSchema.safeParse({ ...floristsConfig, vatLine: true })
        .success,
    ).toBe(false);
  });
});

describe("florists.ts's other contracts", () => {
  it("mirrors fulfillment_partner.status exactly", () => {
    expect([...FLORIST_PARTNER_STATUSES]).toEqual([...partnerStatuses]);
  });

  it("turns the form on (TASK-213, §12) and mounts the inbox at /vendor (spec 026a AC-1)", () => {
    expect(floristsConfig.applicationForm).toBe("on");
    expect(FLORIST_BASE_PATH).toBe("/vendor");
  });

  it("signs active and paused shops in on production, demo members elsewhere (spec 026a AC-3)", () => {
    expect(signInPolicy("production")).toEqual(["active", "paused"]);
    for (const environment of [
      "development",
      "test",
      "preview",
      "staging",
    ] as const) {
      expect(signInPolicy(environment)).toEqual(["demo"]);
    }
  });

  it.each(["de", "pl"] as const)(
    "drafts the buyer's words in %s: neither the English ones nor English, no dash (TASK-635)",
    (locale) => {
      const words = floristsConfig.example.byLocale[locale];
      for (const field of ["cardMessage", "deliveryNote"] as const) {
        expect(words[field], field).not.toBe(floristsConfig.example[field]);
        expect(englishRun(words[field], []), field).toBeUndefined();
        expect(words[field], field).not.toMatch(/[\u2013\u2014]/u);
      }
    },
  );

  it("refuses a byLocale without de or pl, or with an unknown language", () => {
    const { byLocale } = floristsConfig.example;
    for (const broken of [
      { de: byLocale.de },
      { pl: byLocale.pl },
      { ...byLocale, fr: byLocale.de },
      { ...byLocale, de: { cardMessage: "", deliveryNote: "x" } },
    ]) {
      expect(
        FloristsConfigSchema.safeParse({
          ...floristsConfig,
          example: { ...floristsConfig.example, byLocale: broken },
        }).success,
      ).toBe(false);
    }
  });

  it("restates the shared Polish sample recipient exactly", () => {
    const sample = CHECKOUT_SAMPLES.PL.recipient.fields;
    expect(floristsConfig.example.recipient).toEqual({
      fullName: sample.fullName,
      street: sample.street,
      postcode: sample.postcode,
      city: sample.city,
      phone: sample.phone,
    });
  });
});
