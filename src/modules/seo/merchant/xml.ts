/**
 * `googleFeedXml()`: one Merchant feed as RSS 2.0 with the `g:` namespace (spec 046 §5.2, AC-1,
 * AC-13, AC-25; TASK-453). UTF-8, every text node escaped by the sitemap's `escapeXml()`, no CDATA.
 * No `gtin`, `mpn` or `sale_price` element exists to be written (AC-13).
 */
import { escapeXml } from "../sitemap/xml.ts";

import {
  GOOGLE_NAMESPACE,
  type GoogleFeed,
  type GoogleFeedItem,
  type GooglePrice,
} from "./schemas.ts";

/** `<g:{name}>{escaped text}</g:{name}>`. */
function element(name: string, text: string): string {
  return `<g:${name}>${escapeXml(text)}</g:${name}>`;
}

/** Google's price text: `229.00 PLN`, period as the decimal separator. */
function priceText(price: GooglePrice): string {
  return `${price.value} ${price.currency}`;
}

function itemXml(item: GoogleFeedItem): string {
  const { shipping } = item;
  return [
    "<item>",
    element("id", item.id),
    element("title", item.title),
    element("description", item.description),
    element("link", item.link),
    element("image_link", item.imageLink),
    ...item.additionalImageLinks.map((url) =>
      element("additional_image_link", url),
    ),
    element("availability", item.availability),
    element("price", priceText(item.price)),
    element("brand", item.brand),
    element("condition", item.condition),
    element("identifier_exists", item.identifierExists),
    element("google_product_category", String(item.googleProductCategory)),
    element("product_type", item.productType),
    [
      "<g:shipping>",
      element("country", shipping.country),
      element("price", priceText(shipping.price)),
      element("min_handling_time", String(shipping.minHandlingTime)),
      element("max_handling_time", String(shipping.maxHandlingTime)),
      element("min_transit_time", String(shipping.minTransitTime)),
      element("max_transit_time", String(shipping.maxTransitTime)),
      "</g:shipping>",
    ].join(""),
    ...(item.handlingCutoff === undefined
      ? []
      : [
          [
            "<g:handling_cutoff_time>",
            element("cutoff_time", item.handlingCutoff.time),
            element("cutoff_timezone", item.handlingCutoff.timeZone),
            "</g:handling_cutoff_time>",
          ].join(""),
        ]),
    element("ships_from_country", item.shipsFromCountry),
    "</item>",
  ].join("\n");
}

/** The feed document, byte-stable for the same input. */
export function googleFeedXml(feed: GoogleFeed): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<rss version="2.0" xmlns:g="${GOOGLE_NAMESPACE}">`,
    "<channel>",
    `<title>${escapeXml(feed.title)}</title>`,
    `<link>${escapeXml(feed.link)}</link>`,
    `<description>${escapeXml(feed.description)}</description>`,
    ...feed.items.map(itemXml),
    "</channel>",
    "</rss>",
    "",
  ].join("\n");
}
