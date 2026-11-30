/**
 * The Google feed parity check's pure half (spec 046 §5.2 "`src/jobs`", §5.1, AC-21; TASK-454):
 * what a fetched product page says (its canonical, its JSON-LD offer and the buy section's default
 * total), how one feed item and its fetched page and image disagree, and which items a run checks.
 * No data access, no clock, no network: `src/jobs/merchant-feed-verify.ts` fetches and stores.
 *
 * Every mismatch holds the item's id and public values only: a URL is cut at its query string and
 * fragment, so no row or event carries one.
 */
import { z } from "zod";

import type { LocaleCode } from "../../../config/locales.ts";
import { formatMoney, type Money, MoneySchema } from "../../i18n/index.ts";

import {
  availabilityFromSchemaOrg,
  type GoogleFeedItem,
  type GooglePrice,
} from "./schemas.ts";

/** `merchant_feed_check.mismatches[].field` (§5.1). */
export const feedMismatchFields = [
  "price",
  "currency",
  "availability",
  "canonical",
  "jsonld_price",
  "http_status",
  "image_status",
] as const;
export type FeedMismatchField = (typeof feedMismatchFields)[number];

/** One element of `merchant_feed_check.mismatches`: `null` where the page has no value. */
export const FeedMismatchSchema = z
  .object({
    itemId: z.string().min(1),
    field: z.enum(feedMismatchFields),
    feedValue: z.string(),
    pageValue: z.string().nullable(),
  })
  .strict();
export type FeedMismatch = z.infer<typeof FeedMismatchSchema>;

/** The run's outcome once every sampled item was checked. */
export type FeedCheckOutcome = "passed" | "failed";

/** What a product page states, read from its server-rendered HTML; `null` where it is absent. */
export interface ProductPageFacts {
  readonly canonical: string | null;
  readonly offer: {
    readonly price: string;
    readonly priceCurrency: string;
    readonly availability: string;
  } | null;
  /** The text of the buy section's default total (`data-fo-price-total`). */
  readonly visiblePrice: string | null;
}

/** One item's GETs: the HTTP status of its page and image (`null`: no answer) and the page body. */
export interface FetchedItem {
  readonly pageStatus: number | null;
  readonly html: string;
  readonly imageStatus: number | null;
}

const OK = 200;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** HTML text or attribute value with its character references decoded. */
function decodeHtml(text: string): string {
  return text.replaceAll(
    /&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/giu,
    (whole, name: string) => {
      if (!name.startsWith("#")) {
        return NAMED_ENTITIES[name.toLowerCase()] ?? whole;
      }
      const hex = name[1] === "x" || name[1] === "X";
      const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    },
  );
}

/** A tag's quoted attributes, names lower-cased, values decoded. */
function attributesOf(tag: string): ReadonlyMap<string, string> {
  const attributes = new Map<string, string>();
  for (const match of tag.matchAll(
    /([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu,
  )) {
    const [, name = "", double, single] = match;
    attributes.set(name.toLowerCase(), decodeHtml(double ?? single ?? ""));
  }
  return attributes;
}

/** The `href` of the first `<link rel="canonical">`. */
function canonicalOf(html: string): string | null {
  for (const [tag] of html.matchAll(/<link\b[^>]*>/giu)) {
    const attributes = attributesOf(tag);
    const rel = attributes.get("rel")?.toLowerCase().split(/\s+/u) ?? [];
    if (rel.includes("canonical")) return attributes.get("href") ?? null;
  }
  return null;
}

/** Every node of every JSON-LD block: a root, its `@graph` members, an array's elements. */
function jsonLdNodes(html: string): readonly unknown[] {
  const nodes: unknown[] = [];
  const flatten = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const element of value) flatten(element);
      return;
    }
    nodes.push(value);
    if (typeof value === "object" && value !== null && "@graph" in value) {
      flatten(value["@graph"]);
    }
  };
  for (const [, body = ""] of html.matchAll(
    /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/giu,
  )) {
    try {
      flatten(JSON.parse(body));
    } catch {
      // A block that is not JSON states nothing; the comparison reports what is then missing.
    }
  }
  return nodes;
}

const OfferSchema = z.object({
  price: z.union([z.string(), z.number().transform(String)]),
  priceCurrency: z.string(),
  availability: z.string(),
});

const ProductNodeSchema = z.object({
  "@type": z.union([z.string(), z.array(z.string())]),
  offers: z.unknown(),
});

/** The first `Product` node's (first) offer. */
function productOfferOf(html: string): ProductPageFacts["offer"] {
  for (const node of jsonLdNodes(html)) {
    const product = ProductNodeSchema.safeParse(node);
    if (!product.success) continue;
    const types = [product.data["@type"]].flat();
    if (!types.includes("Product")) continue;
    const offer = OfferSchema.safeParse(
      [product.data.offers].flat()[0] ?? null,
    );
    return offer.success ? offer.data : null;
  }
  return null;
}

/** The text of the element carrying `data-fo-price-total`, trimmed. */
function visiblePriceOf(html: string): string | null {
  const match =
    /<([a-z][a-z0-9]*)\b[^>]*\bdata-fo-price-total\b[^>]*>([^<]*)<\/\1>/iu.exec(
      html,
    );
  return match?.[2] === undefined ? null : decodeHtml(match[2]).trim();
}

/** The parity facts of one server-rendered product page. */
export function productPageFacts(html: string): ProductPageFacts {
  return {
    canonical: canonicalOf(html),
    offer: productOfferOf(html),
    visiblePrice: visiblePriceOf(html),
  };
}

/**
 * The feed price as integer minor units. `moneyDecimalString()` printed it with exactly the
 * currency's number of fraction digits, so its digits without the point are the minor amount, read
 * as a `bigint` (no float). A currency the application does not price in throws.
 */
export function feedPriceMoney(price: GooglePrice): Money {
  return MoneySchema.parse({
    amountMinor: BigInt(price.value.replace(".", "")),
    currency: price.currency,
  });
}

/** A page value as a mismatch may hold it: cut at its query string or fragment. */
function publicValue(value: string | null): string | null {
  return value === null ? null : value.replace(/[?#][\s\S]*$/u, "");
}

/**
 * How one item and its fetched page and image disagree (§5.2): the image answers 200; the page
 * answers 200, its canonical is `link`, its JSON-LD offer has the feed's price, currency and
 * availability, and its default total is the feed price as `formatMoney` renders it in `locale`.
 * A page that does not answer 200 is reported once, as `http_status`.
 */
export function itemMismatches(
  item: GoogleFeedItem,
  locale: LocaleCode,
  fetched: FetchedItem,
): readonly FeedMismatch[] {
  const mismatches: FeedMismatch[] = [];
  const differs = (
    field: FeedMismatchField,
    feedValue: string,
    pageValue: string | null,
  ): void => {
    if (pageValue === feedValue) return;
    mismatches.push({
      itemId: item.id,
      field,
      feedValue,
      pageValue: publicValue(pageValue),
    });
  };
  const statusText = (status: number | null): string | null =>
    status === null ? null : String(status);

  differs("image_status", String(OK), statusText(fetched.imageStatus));
  if (fetched.pageStatus !== OK) {
    differs("http_status", String(OK), statusText(fetched.pageStatus));
    return mismatches;
  }
  const page = productPageFacts(fetched.html);
  differs("canonical", item.link, page.canonical);
  differs("jsonld_price", item.price.value, page.offer?.price ?? null);
  differs("currency", item.price.currency, page.offer?.priceCurrency ?? null);
  const availability =
    page.offer === null
      ? null
      : (availabilityFromSchemaOrg(page.offer.availability) ??
        page.offer.availability);
  differs("availability", item.availability, availability);
  differs(
    "price",
    formatMoney(feedPriceMoney(item.price), locale),
    page.visiblePrice,
  );
  return mismatches;
}

/** `passed` when nothing differs, else `failed`. */
export function feedCheckOutcome(
  mismatches: readonly FeedMismatch[],
): FeedCheckOutcome {
  return mismatches.length === 0 ? "passed" : "failed";
}

const DAY_MS = 86_400_000;

/**
 * The items a run on `localDate` checks: all of them up to `size`; beyond that `size` consecutive
 * items in id order, starting `size` further along each day and wrapping round, so the same date
 * picks the same items and successive days cover the whole feed.
 */
export function verificationSample<Item extends { readonly id: string }>(
  items: readonly Item[],
  localDate: string,
  size: number,
): readonly Item[] {
  if (items.length <= size) return items;
  const ordered = [...items].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  const day = Date.parse(`${localDate}T00:00:00.000Z`) / DAY_MS;
  const start = (day * size) % ordered.length;
  return [...ordered.slice(start), ...ordered.slice(0, start)].slice(0, size);
}
