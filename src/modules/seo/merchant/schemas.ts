/**
 * The Google Merchant feed's vocabulary (spec 046 §5.2 "`src/modules/seo/merchant/`", AC-1, AC-7,
 * AC-11, AC-13; TASK-453): the feed key, one item with Google's limits, one exclusion with its
 * reason code, and the two constants an item carries. Pure: no data access, no clock, no
 * environment. `catalog/merchantFeed.ts` fills these from the product page's own view.
 */
import { z } from "zod";

/** "Arts & Entertainment > Party & Celebration > Gift Giving > Fresh Cut Flowers" (§2 item 5). */
export const GOOGLE_PRODUCT_CATEGORY_FRESH_CUT_FLOWERS = 2899;

/** The `g:` namespace an RSS 2.0 Merchant feed declares (AC-1). */
export const GOOGLE_NAMESPACE = "http://base.google.com/ns/1.0";

/** Google's own limits (§5.2). */
export const GOOGLE_FEED_LIMITS = {
  id: 50,
  title: 150,
  description: 5000,
  brand: 70,
  productType: 750,
  url: 2000,
  additionalImages: 10,
} as const;

/**
 * `{iso2}-{locale}` in lower case (`pl-pl`, `de-en`, `gb-en-gb`), parsed into its two halves.
 * Whether the pair is eligible is data (`eligibleFeedKeys()`), not this schema's question.
 */
export const GoogleFeedKeySchema = z
  .string()
  .regex(/^[a-z]{2}-[a-z]{2}(?:-[a-z]{2})?$/u)
  .transform((key) => ({
    key,
    iso2: key.slice(0, 2).toUpperCase(),
    locale: key.slice(3),
  }));
export type GoogleFeedKey = z.infer<typeof GoogleFeedKeySchema>;

/** The feed key of a (destination, page locale) pair: the one spelling the route parses. */
export function googleFeedKey(iso2: string, locale: string): string {
  return `${iso2}-${locale}`.toLowerCase();
}

/** The feed's public path, the URL the founder pastes into Merchant Center. */
export function googleFeedPath(feedKey: string): string {
  return `/feeds/google/${feedKey}.xml`;
}

/**
 * The whole-feed gates (predicate terms 1 to 3) and the per-product terms 4 to 11, in §5.2's
 * order; the first failing term is the reason.
 */
export const feedGateReasons = [
  "flag_off",
  "not_indexing_environment",
  "checkout_not_real",
] as const;
export type FeedGateReason = (typeof feedGateReasons)[number];

export const feedExclusionReasons = [
  "page_not_published",
  "not_indexable",
  "no_offer",
  "not_native_price",
  "availability_unsupported",
  "no_real_photo",
  "image_too_small",
  "copy_rejected",
  "id_too_long",
] as const;
export type FeedExclusionReason = (typeof feedExclusionReasons)[number];

export const FeedExclusionSchema = z
  .object({ sku: z.string().min(1), reason: z.enum(feedExclusionReasons) })
  .strict();
export type FeedExclusion = z.infer<typeof FeedExclusionSchema>;

export const googleAvailabilities = ["in_stock", "out_of_stock"] as const;
export type GoogleAvailability = (typeof googleAvailabilities)[number];

/**
 * The feed value of a schema.org availability (`https://schema.org/InStock` or `InStock`), or
 * `undefined` for any other value, which excludes the item (AC-11).
 */
export function availabilityFromSchemaOrg(
  availability: string,
): GoogleAvailability | undefined {
  const name = availability.replace(/^https?:\/\/schema\.org\//u, "");
  if (name === "InStock") return "in_stock";
  if (name === "OutOfStock") return "out_of_stock";
  return undefined;
}

const HttpsUrlSchema = z
  .url({ protocol: /^https$/u })
  .max(GOOGLE_FEED_LIMITS.url)
  .refine((url) => !url.includes("#"), "no fragment");

/** A Merchant price: the decimal `moneyDecimalString()` printed and its ISO currency. */
const GooglePriceSchema = z
  .object({
    value: z.string().regex(/^\d+(?:\.\d+)?$/u),
    currency: z.string().regex(/^[A-Z]{3}$/u),
  })
  .strict();
export type GooglePrice = z.infer<typeof GooglePriceSchema>;

const Iso2Schema = z.string().regex(/^[A-Z]{2}$/u);

/** Every attribute of §5.2's mapping, with Google's limits (AC-1, AC-7 to AC-14). */
export const GoogleFeedItemSchema = z
  .object({
    id: z.string().min(1).max(GOOGLE_FEED_LIMITS.id),
    title: z.string().min(1).max(GOOGLE_FEED_LIMITS.title),
    description: z.string().min(1).max(GOOGLE_FEED_LIMITS.description),
    link: HttpsUrlSchema.refine((url) => !url.includes("?"), "no query"),
    imageLink: HttpsUrlSchema,
    additionalImageLinks: z
      .array(HttpsUrlSchema)
      .max(GOOGLE_FEED_LIMITS.additionalImages)
      .readonly(),
    availability: z.enum(googleAvailabilities),
    price: GooglePriceSchema,
    brand: z.string().min(1).max(GOOGLE_FEED_LIMITS.brand),
    condition: z.literal("new"),
    identifierExists: z.literal("no"),
    googleProductCategory: z.literal(GOOGLE_PRODUCT_CATEGORY_FRESH_CUT_FLOWERS),
    productType: z.string().min(1).max(GOOGLE_FEED_LIMITS.productType),
    shipping: z
      .object({
        country: Iso2Schema,
        price: GooglePriceSchema,
        minHandlingTime: z.literal(0),
        maxHandlingTime: z.literal(0),
        minTransitTime: z.int().nonnegative(),
        maxTransitTime: z.int().nonnegative(),
      })
      .strict(),
    handlingCutoff: z
      .object({
        time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u),
        timeZone: z.string().min(3),
      })
      .strict()
      .optional(),
    shipsFromCountry: Iso2Schema,
  })
  .strict()
  .superRefine((item, ctx) => {
    // Delivery is included in the price, so shipping is zero in the item's own currency (AC-12).
    if (
      item.shipping.price.currency !== item.price.currency ||
      Number(item.shipping.price.value) !== 0
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["shipping", "price"],
        message:
          "shipping is 0 in the item's own currency: delivery is included",
      });
    }
    if (item.shipping.maxTransitTime < item.shipping.minTransitTime) {
      ctx.addIssue({
        code: "custom",
        path: ["shipping", "maxTransitTime"],
        message: "max transit time is below min transit time",
      });
    }
  });
export type GoogleFeedItem = z.infer<typeof GoogleFeedItemSchema>;

/** One feed document: the channel's three RSS 2.0 elements and its items. */
export interface GoogleFeed {
  readonly title: string;
  readonly link: string;
  readonly description: string;
  readonly items: readonly GoogleFeedItem[];
}
