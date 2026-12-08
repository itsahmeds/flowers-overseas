/**
 * The commerce structure's copy (spec 004 §14 A-founder-2026-10-24a "i18n and copy", **AC-112**,
 * T-118; TASK-398, the task that closes the commerce build).
 *
 * The amendment's i18n table, outside the `email` namespace (whose keys may ship unreviewed), is
 * in `messages/en.json` with a human review record on its current text: `source: "human"` in
 * `messages/en.meta.json` and a `sourceHash` equal to sha256 of the value, so a key edited after
 * its approval, or shipped as a draft, is red here (T-118's red run: one key's record set to
 * `machine`). The `en-gb` share is `pnpm i18n:check`'s, printed in the PR before and after.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../..");

/** The amendment's table, `en` text exactly as the spec gives it (non-`email` rows). */
const TABLE: Readonly<Record<string, string>> = {
  "home.picker.label": "Where should the flowers go?",
  "home.picker.search": "Search all countries",
  "home.picker.submit": "Show prices",
  "shop.choose.continue": "Continue to {country}",
  "shop.choose.remember":
    "We will remember this country on this device. Change it any time under Sending to.",
  "shop.price.choose": "Choose a country to see the price",
  "shop.cta.chooseCountry": "Choose where to send",
  "nav.sendingTo": "Sending to {country}",
  "nav.sendingToChoose": "Sending to: choose a country",
  "shop.chosen.line": "Sending to {country}",
  "product.unavailable.line":
    "{product} is not available for delivery to {country}. These are the closest we send there.",
  "product.unavailable.back": "See {product} for {country}",
  "destination.notLive.line": "We don't deliver to {country} yet.",
  "waitlist.consent":
    "Email me once when you start delivering to {country}. You can unsubscribe at any time.",
  "waitlist.submit": "Tell me",
  "waitlist.done":
    "Thank you. Please confirm with the link we just emailed you.",
  "consent.cookies.dest.purpose":
    "Remembers the country you chose to send flowers to, so we can show that country's prices.",
  "shop.seeAll": "{count, plural, one {See the one bouquet} other {See all #}}",
  "shop.price.bandWord.low": "Lower prices",
  "shop.price.bandWord.mid": "Middle prices",
  "shop.price.bandWord.high": "Higher prices",
  "shop.price.band.under": "Under {amount}",
  "shop.price.band.between": "{from} to {to}",
  "shop.price.band.over": "{amount} and over",
  "home.comingUp.more": "and {count} more",
  "shop.card.localSpecial": "Only in {country}",
  "nav.mega.flowers": "Flowers",
  "nav.mega.plantsGifts": "Plants & gifts",
  "nav.mega.byPrice": "By price",
  "nav.mega.byType": "By type",
  "nav.mega.byFlower": "By flower",
  "nav.mega.byColour": "By colour",
  "nav.mega.everyDay": "Every day",
  "nav.mega.forWhom": "For whom",
  "nav.mega.comingUp": "Coming up",
  "nav.mega.allFlowers": "All flowers",
  "nav.mega.allOccasions": "All occasions",
  "nav.mega.extras": "Extras you can add",
  "nav.mega.open": "Ordering open",
  "nav.mega.soon": "Opening soon",
  "nav.mega.allDestinations": "All destinations",
  "nav.mega.recipient.mum": "For mum",
  "nav.mega.recipient.grandparents": "For grandparents",
  "nav.mega.recipient.newParents": "For new parents",
  "nav.mega.recipient.colleague": "For a colleague",
  "delivery.countdown.tomorrow":
    "Order within {duration} for delivery tomorrow",
  "trust.promise.line":
    "Not fresh on arrival? Send us a photo within 72 hours and we'll replace them or refund you in full.",
  "trust.photo.short": "Photo at the door",
  "trust.payment.name": "Secure payment",
};

/**
 * A row whose `en` text was later changed under a reviewed record ("For your partner" became "For
 * someone you love"), so the key is held to its review record rather than to the table's wording.
 */
const REWORDED = ["nav.mega.recipient.partner"] as const;

/** Keys the amendment deletes once no renderer is left; each is absent. */
const DELETED = ["nav.send", "home.trending.basis"] as const;

type Tree = Record<string, unknown>;

const en = JSON.parse(
  readFileSync(join(ROOT, "messages", "en.json"), "utf8"),
) as Tree;
const meta = JSON.parse(
  readFileSync(join(ROOT, "messages", "en.meta.json"), "utf8"),
) as Record<string, { source?: string; sourceHash?: string } | undefined>;

function valueAt(key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        typeof node === "object" && node !== null
          ? (node as Tree)[part]
          : undefined,
      en,
    );
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

describe("AC-112: the amendment's keys ship with the founder's review", () => {
  it("every table key renders its table text", () => {
    for (const [key, text] of Object.entries(TABLE)) {
      expect(valueAt(key), key).toBe(text);
    }
  });

  it("every table key, and each reworded one, has a human review record on its current text", () => {
    for (const key of [...Object.keys(TABLE), ...REWORDED]) {
      const value = valueAt(key);
      expect(typeof value, key).toBe("string");
      expect(meta[key]?.source, key).toBe("human");
      expect(meta[key]?.sourceHash, key).toBe(sha256(String(value)));
    }
  });

  it("the deleted keys are gone", () => {
    for (const key of DELETED) expect(valueAt(key), key).toBeUndefined();
  });
});
