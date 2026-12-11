/**
 * The remembered country after the paint: the price and link fill on country-less pages and the
 * URL rule on country pages (spec 004 §14 A-founder-2026-10-24a item 3, "Rendering", AC-80,
 * AC-81; TASK-391).
 *
 * Imported by the header's motion module after the LCP paint (`../motion/MotionIsland.tsx`, the
 * deferred set's `motions` entry), and only while `fo_dest` is set (TASK-649), so it adds no
 * island and no byte to a cookieless page load: its chunk and the one request it makes come after
 * the paint, the request only with `fo_dest` set on a country-less page. The
 * server HTML is the same for everyone and is never read differently because of the cookie.
 *
 * **Which page is which** is the header's own answer: `data-fo-mega-context` holds the route's
 * country on a country page and is empty on a country-less one (TASK-381's menu model, static per
 * route).
 *
 *  - **Country-less, `fo_dest` set:** fetch `/api/prices/{locale}/{iso2}` (public, cached, reads
 *    no cookie). Each card's reserved price box (`data-fo-card-ask`) takes the country's "from"
 *    price and its inclusive wording, and its "Choose where to send" line (`data-fo-card-cta`)
 *    takes the equivalents line in the same box (a no-break space when there is none, so no box
 *    changes height). Every chooser link (`/{locale}/{chooseSegment}/{next}`) becomes that
 *    country's page from the document's map, else the path form `/{locale}/{chooseSegment}/
 *    {iso2}/{next}`. The `shop.hub.noMoney` box takes `shop.chosen.line` and the reviewed
 *    "change destination" link to the chooser, in the same reserved box (the orchestrator's design
 *    call of 2026-10-24: the no-money sentence would be untrue beside prices). The header
 *    selector's summary (`data-fo-selector-label`) takes `nav.sendingTo` for the country inside its
 *    fixed-size box (AC-93; TASK-384).
 *  - **Country page, `fo_dest` naming another country:** `fo_dest` becomes the URL's country
 *    (the URL wins, AC-81). No `fo_dest` is ever created here.
 *
 * The cookie's pattern is the boundary check (a zod parse would cost more than the budget), and
 * the attributes it writes are `destCookieHeader()`'s; `tests/unit/remembered-country.test.ts`
 * pins both to `src/config/cookies.ts` and `src/modules/catalog/chooser-choice.ts`. No
 * `"use client"`: plain functions.
 */

import { PRICES_ROUTE_PREFIX } from "@/config/commerce";
import { CHOOSER_LINK_REL } from "@/modules/seo/client";

import { DEST_COOKIE } from "./dest-cookie.ts";

export { DEST_COOKIE } from "./dest-cookie.ts";

/**
 * The `performance.mark` this module records when the motions load it: the one literal its lazy
 * chunk alone carries, by which `budget:client-js` leaves the chunk out of a cookieless page load
 * (`REMEMBERED_COUNTRY_MARKER`, TASK-649) and a browser trace can find it.
 */
export const REMEMBERED_COUNTRY_MARK = "fo:deferred:remembered-country";

/** What follows `fo_dest={iso2}` when the URL rule rewrites it: `destCookieHeader()`'s attributes. */
export const DEST_COOKIE_ATTRIBUTES =
  "; Max-Age=15552000; Path=/; SameSite=Lax; Secure";

/** The prices document, as `src/app/api/prices/[locale]/[iso2]/route.ts` serves it. */
export interface PricesDocumentBody {
  readonly iso2: string;
  readonly chooser: string;
  readonly line: string;
  /** The header selector's summary for the country, `nav.sendingTo` (AC-93; TASK-384). */
  readonly sendingTo: string;
  readonly change: string;
  readonly cards: Readonly<
    Record<
      string,
      {
        readonly price: string;
        readonly inclusive: string;
        readonly equivalents: string | null;
      }
    >
  >;
  readonly links: Readonly<Record<string, string>>;
}

/** A plain JSON object (not `null`, not an array). */
function isObject(value: unknown): value is object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Every value of `record` passes `check`. */
function allValues(
  record: unknown,
  check: (value: unknown) => boolean,
): boolean {
  return isObject(record) && Object.values(record).every(check);
}

function isCard(value: unknown): boolean {
  return (
    isObject(value) &&
    "price" in value &&
    "inclusive" in value &&
    "equivalents" in value &&
    typeof value.price === "string" &&
    typeof value.inclusive === "string" &&
    (value.equivalents === null || typeof value.equivalents === "string")
  );
}

/**
 * The fetched document, checked before a field is read (ruling
 * `docs/decisions/2026-12-08-zod-public-client.md`: no zod in this browser code, spec 004 AC-25).
 */
export function isPricesDocument(value: unknown): value is PricesDocumentBody {
  return (
    isObject(value) &&
    "iso2" in value &&
    "chooser" in value &&
    "line" in value &&
    "sendingTo" in value &&
    "change" in value &&
    "cards" in value &&
    "links" in value &&
    typeof value.iso2 === "string" &&
    /^[a-z]{2}$/.test(value.iso2) &&
    typeof value.chooser === "string" &&
    typeof value.line === "string" &&
    typeof value.sendingTo === "string" &&
    typeof value.change === "string" &&
    allValues(value.cards, isCard) &&
    allValues(value.links, (link) => typeof link === "string")
  );
}

/** The route's country, or `""` on a country-less page; `null` when the header is absent. */
function urlCountry(d: Document): string | null {
  return (
    d
      .querySelector("[data-fo-mega-context]")
      ?.getAttribute("data-fo-mega-context")
      ?.toLowerCase() ?? null
  );
}

/** The URL wins (AC-81): an existing `fo_dest` follows the country page being looked at. */
export function followUrlCountry(d: Document): void {
  const remembered = DEST_COOKIE.exec(d.cookie)?.[1];
  const here = urlCountry(d);
  if (remembered && here && /^[a-z]{2}$/.test(here) && here !== remembered) {
    d.cookie = `fo_dest=${here}${DEST_COOKIE_ATTRIBUTES}`;
  }
}

/** Applies a fetched document to a country-less page. Exported for the unit test. */
export function applyPrices(d: Document, body: PricesDocumentBody): void {
  for (const card of d.querySelectorAll<HTMLElement>(
    "[data-fo-product-card]",
  )) {
    const entry = body.cards[card.getAttribute("data-fo-product-card") ?? ""];
    const ask = card.querySelector("[data-fo-card-ask]");
    if (!entry || !ask) continue;
    const strong = d.createElement("strong");
    strong.className = "text-ink";
    strong.textContent = entry.price;
    ask.replaceChildren(strong, ` ${entry.inclusive}`);
    const line = card.querySelector("[data-fo-card-cta]");
    if (line) {
      line.className = "text-ink-muted m-0 mt-[6px] text-xs";
      line.textContent = entry.equivalents ?? " ";
    }
    card.setAttribute("data-fo-product-card-money", "filled");
  }

  const prefix = body.chooser;
  for (const link of d.querySelectorAll<HTMLAnchorElement>(
    `a[href^="${prefix}"]:not([data-fo-change])`,
  )) {
    const href = link.getAttribute("href") ?? "";
    if (href !== prefix && !href.startsWith(`${prefix}/`)) continue;
    const next = href.slice(prefix.length + 1);
    // Already the path form (no `next` shape starts with a two-letter word).
    if (/^[a-z]{2}(\/|$)/.test(next)) continue;
    link.setAttribute(
      "href",
      body.links[next] ?? `${prefix}/${body.iso2}${next ? `/${next}` : ""}`,
    );
  }

  const change =
    d.querySelector("form[data-fo-choose]")?.getAttribute("action") ?? prefix;
  for (const box of d.querySelectorAll(
    "[data-fo-no-money],[data-fo-hub-no-money]",
  )) {
    const link = d.createElement("a");
    link.href = change;
    link.rel = CHOOSER_LINK_REL;
    link.className =
      "text-link ms-[8px] font-bold underline underline-offset-4";
    link.setAttribute("data-fo-change", "");
    link.textContent = body.change;
    box.replaceChildren(body.line, link);
    box.setAttribute("data-fo-chosen", body.iso2);
  }

  // The header selector's summary names the remembered country, inside its fixed box (AC-93).
  for (const label of d.querySelectorAll("[data-fo-selector-label]")) {
    label.textContent = body.sendingTo;
  }
}

/**
 * What the motions run once they have imported this module, which they do only while `fo_dest`
 * is set (`../motion/MotionIsland.tsx`; TASK-649): the URL rule first, then the fill, as they
 * did when both were called in place.
 */
export async function rememberCountry(
  d: Document,
  load: (url: string) => Promise<Response> = fetch,
): Promise<void> {
  performance.mark(REMEMBERED_COUNTRY_MARK);
  followUrlCountry(d);
  await fillRememberedCountry(d, load);
}

/** The fill (AC-80): one request after the paint, only with `fo_dest` on a country-less page. */
export async function fillRememberedCountry(
  d: Document,
  load: (url: string) => Promise<Response> = fetch,
): Promise<void> {
  const iso2 = DEST_COOKIE.exec(d.cookie)?.[1];
  if (!iso2 || urlCountry(d) !== "") return;
  const locale = location.pathname.split("/")[1];
  try {
    const response = await load(`${PRICES_ROUTE_PREFIX}/${locale}/${iso2}`);
    if (!response.ok) return;
    const body: unknown = await response.json();
    if (isPricesDocument(body)) applyPrices(d, body);
  } catch {
    // Offline or a failed document: the page stays exactly as served.
  }
}
