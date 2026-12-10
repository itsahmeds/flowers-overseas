/**
 * The walkthrough's example order (spec 011 §5.2 "Example fixture for the walkthrough", AC-3;
 * TASK-210).
 *
 * `exampleFloristOrderView(locale, stage)` builds a `FloristOrderView` from the catalogue dataset
 * and the shared sample recipient, typed by the same schema the inbox's read model returns, so the
 * walkthrough's four screens are the inbox's own components fed real-shaped data. No database, no
 * clock: the delivery date and answer-by instant are fixed values in `src/config/florists.ts`, so
 * the ISR page is the same for every visitor.
 *
 *  - The product, its tier and the add-on are catalogue rows (`floristsConfig.payoutExample`'s product
 *    and tier, the configured add-on), read through the catalogue's public API.
 *  - What the florist receives is the landing's payout example, the one authored figure (§13 Q7).
 *  - The recipient is the shared Polish sample (`floristsConfig.example.recipient`, equal to
 *    `src/config/checkout-samples.ts`'s row), plainly fictional, with its address formatted by
 *    `formatAddressBlock()` for Poland and its phone stored as E.164.
 *  - The card message and delivery note are the buyer's own words, in the page's language: the
 *    first `floristsConfig.example.byLocale` row on the locale's fallback chain, else the English
 *    words (spec 003 AC-54; TASK-635).
 */
import { floristsConfig } from "@/config/florists";
import type { LocaleCode } from "@/config/locales";
import { getProduct, listAddons, listTiers } from "@/modules/catalog";
import { fallbackChain, formatAddressBlock } from "@/modules/i18n";

import { payoutExampleCountry } from "../../public/payout.ts";

import {
  type FloristOrderView,
  FloristOrderViewSchema,
  type FloristRecipient,
} from "../../inbox/view.ts";

/** The example's stable id: an id, never a name, in every URL the screens draw. */
export const EXAMPLE_ASSIGNMENT_ID = "6f1c2e0a-3b7d-4c55-9a1e-2d8f0b7c4e91";

/** The stages the walkthrough shows (§2 "The walkthrough"); the inbox renders every stage. */
export type ExampleStage = "offer" | "accepted";

/** `+48 22 000 00 00` → `+48220000000`: the sample is typed with spaces, the view stores E.164. */
function e164(phone: string): string {
  return phone.replaceAll(/[^\d+]/gu, "");
}

type ExampleWords = Pick<FloristRecipient, "cardMessage" | "deliveryNote">;

/** The buyer's words for `locale`: its own row, a fallback's, or the English ones. */
function exampleWords(locale: LocaleCode): ExampleWords {
  const { byLocale, cardMessage, deliveryNote } = floristsConfig.example;
  const rows = new Map<string, ExampleWords>(Object.entries(byLocale));
  for (const code of fallbackChain(locale)) {
    const row = rows.get(code);
    if (row !== undefined) return row;
  }
  return { cardMessage, deliveryNote };
}

function exampleRecipient(locale: LocaleCode): FloristRecipient {
  const { fullName, street, postcode, city, phone } =
    floristsConfig.example.recipient;
  return {
    fullName,
    phoneE164: e164(phone),
    addressLines: formatAddressBlock(
      { street, postcode, city },
      payoutExampleCountry(),
    ),
    ...exampleWords(locale),
  };
}

/**
 * The example order at one stage. `locale` is the page's: it picks the buyer's words; the labels
 * are message keys the components resolve.
 */
export async function exampleFloristOrderView(
  locale: LocaleCode,
  stage: ExampleStage = "offer",
): Promise<FloristOrderView> {
  const { productId, tier: tierKey } = floristsConfig.payoutExample;
  const countryIso2 = payoutExampleCountry();
  const product = await getProduct(productId);
  if (product === null) {
    throw new Error(
      `the payout example's product \`${productId}\` is not in the catalogue`,
    );
  }
  const tier = (await listTiers(productId)).find(
    (candidate) => candidate.tierKey === tierKey,
  );
  if (tier === undefined) {
    throw new Error(`\`${productId}\` has no tier \`${tierKey}\``);
  }
  const addon = (await listAddons(countryIso2)).find(
    (candidate) => candidate.key === floristsConfig.example.addonKey,
  );
  if (addon === undefined) {
    throw new Error(
      `the add-on \`${floristsConfig.example.addonKey}\` is not offered in ${countryIso2}`,
    );
  }
  const sample = floristsConfig.example.recipient;
  const base = {
    assignmentId: EXAMPLE_ASSIGNMENT_ID,
    product: {
      sku: product.sku,
      name: product.name,
      tier: { labelKey: tier.labelKey, stems: tier.stems },
      addonNameKeys: [addon.nameKey],
    },
    delivery: {
      date: floristsConfig.example.deliveryDate,
      timeZone: floristsConfig.example.timeZone,
      countryIso2,
      town: sample.city,
      postcode: sample.postcode,
    },
    payout: {
      amountMinor: floristsConfig.payoutExample.payoutMinor,
      currency: floristsConfig.payoutExample.currency,
    },
  };
  return FloristOrderViewSchema.parse(
    stage === "offer"
      ? { stage, ...base, answerBy: floristsConfig.example.answerBy }
      : { stage, ...base, recipient: exampleRecipient(locale) },
  );
}
