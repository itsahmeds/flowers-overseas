/**
 * The commerce structure's numbers (spec 004 §14 A-founder-2026-10-24a items 1, 3, 4 and 12, "Data
 * model"; TASK-381).
 *
 * Countries are data and the core range is data (founder, 2026-10-24: "don't just build the shop
 * around Poland"); what is left for config is the handful of sizes the pages and the gates agree
 * on. Nothing here names a country, a product or a currency, and no database is read here
 * (`pnpm check:no-db`).
 */

/**
 * How many products the core range holds: at least `min`, at most `max` (item 1, the founder's
 * "a fixed curated list of 8 to 12 bouquets"). `pnpm seed:check` refuses a list outside it, naming
 * the count (AC-72), and spec 012b's admin refuses a save that would leave it.
 */
export const CORE_RANGE_SIZE = { min: 8, max: 12 } as const;

/**
 * Florists per core product and shop country below which the coverage matrix and the go-live
 * preflight warn (item 12, AC-113). A cell at 0 hides the product from every country-less page.
 */
export const CORE_MIN_FLORISTS = 2;

/**
 * The picker's and the chooser's country buttons: the first this many shop countries by
 * `sortWeight`, then by name in the reader's collation; every other country is in the searchable
 * field (item 3, item 4.2, Q-24b). Eight, not the spec's six (QA-24, TASK-533): with Spain live
 * there are seven shop countries, and a live shop reachable only by typing reads as missing; the
 * row wraps from `md` and scrolls sideways on a phone, so the extra buttons cost no width.
 */
export const PICKER_CHIPS = 8;

/**
 * The three price bands' keys (spec 008 §14 A-founder-2026-10-24a "Price bands"): the chooser's
 * `price/{band}` next and the shop root's band facet (`?price=`, `QUERY_KEY.price` in
 * `src/config/url-keys.ts`). The thresholds are computed per country by
 * `priceBands()`; no amount is configured for any currency.
 */
export const PRICE_BAND_KEYS = ["low", "mid", "high"] as const;
export type PriceBandKey = (typeof PRICE_BAND_KEYS)[number];

/**
 * The `next` shapes of the chooser that are not a locale's path segment (item 3): a price band and
 * the search results. The other shapes (a category hub, an occasion hub, a product) use the
 * locale's own `pathSegments`, so another locale's segment is an unknown shape.
 */
export const CHOOSER_NEXT_WORDS = { price: "price", search: "search" } as const;

/** At most this many characters of `next` (item 3's validation); a longer one falls back. */
export const CHOOSER_NEXT_MAX_CHARS = 256;

/**
 * At most this many characters of the chooser's typed country (`to`), spec 004 §14
 * A-founder-2026-10-24a item 3: no country name in any launch locale comes close, and a longer
 * value is a no match without being compared (TASK-385).
 */
export const CHOOSER_INPUT_MAX_CHARS = 64;

/**
 * The country chooser's choice route (spec 004 §14 A-founder-2026-10-24a item 3; TASK-385):
 * `/api/choose/{locale}/{next}` takes the form's GET (`to`) and, by `src/proxy.ts`'s rewrite, the
 * path form `/{locale}/{chooseSegment}/{iso2}/{next}`, and answers every one with a `303`: to the
 * chosen country's page with one `Set-Cookie: fo_dest`, or back to the chooser page with what was
 * typed. Under `/api/`, which `robots.txt` disallows.
 */
export const CHOICE_ROUTE_PREFIX = "/api/choose";

/**
 * The waitlist for a country not live yet (spec 004 §14 A-founder-2026-10-24a item 3, AC-86;
 * TASK-395). `perMinute`: submits per connecting address per minute, the shape of spec 045 §2.8's
 * limit (the eleventh is refused). `confirmLinkDays`: how long the confirmation link opens, the
 * same 7 days after which an unconfirmed row is swept. `stateKey`: the chooser page's query key
 * for the form's outcome (never the address). `routePrefix`: the confirm and stop links' route,
 * under `/api/`, which `robots.txt` disallows.
 */
export const WAITLIST = {
  perMinute: 10,
  confirmLinkDays: 7,
  stateKey: "waitlist",
  routePrefix: "/api/waitlist",
} as const;

/**
 * The remembered country's prices document (spec 004 §14 A-founder-2026-10-24a item 3 "With a
 * remembered country", AC-80; TASK-391): `/api/prices/{locale}/{iso2}`, ISR, public, read by the
 * deferred island after the paint when `fo_dest` names a shop country. Under `/api/`, which
 * `robots.txt` disallows.
 */
export const PRICES_ROUTE_PREFIX = "/api/prices";

/**
 * The home's occasion tabs (spec 004 §14 A-founder-2026-10-24a item 4.4): catalogue occasion keys,
 * in the order the tabs are drawn. A tab renders only where at least `HOME_SECTION_MIN_PRODUCTS`
 * core products carry the occasion, so a key here is a candidate, never a promise; every key names
 * an occasion row of the catalogue (`tests/unit/catalog-home.test.ts`).
 */
export const HOME_OCCASION_TABS = [
  "birthday",
  "sympathy",
  "thank_you",
  "anniversary",
  "get_well",
  "new_baby",
] as const;

/**
 * The fewest core products an occasion tab or a "Coming up" occasion needs before the home draws
 * it (item 4.4 and 4.6: "at least 2 core products carry the occasion").
 */
export const HOME_SECTION_MIN_PRODUCTS = 2;

/** Cards in one occasion tab's panel (item 4.4: "up to 4 core cards"). */
export const HOME_TAB_CARDS = 4;

/** "Coming up": how many dated occasions, and cards under each (item 4.6). */
export const HOME_COMING_UP = { occasions: 3, cards: 3, names: 2 } as const;

/**
 * How far ahead "Coming up" looks for a dated occasion, in months: a year, so every annual
 * occasion is found once whatever the day the page is rendered.
 */
export const HOME_COMING_UP_MONTHS = 12;

/**
 * Cards per page on a country-less hub (spec 008 §14 A-founder-2026-10-24a "Hubs": "every one,
 * paginated at 24"; spec 004 §14 A-founder-2026-10-24a item 8; TASK-388). A hub shows only core
 * products, at most `CORE_RANGE_SIZE.max`, so today every hub is one page.
 */
export const HUB_PAGE_SIZE = 24;

/**
 * The equivalents line's display bound, in calendar days from the rate's `as_of` (spec 004 §14
 * A-founder-2026-10-24a item 7 (d), AC-106; TASK-389): `displayRateFor()` returns a rate through
 * the end of day `as_of + 14` (UTC) and `null` after. It never governs a charged amount:
 * `fxRateFor()` and `MAX_FX_AGE_HOURS` do (spec 005 AC-35).
 */
export const EQUIVALENTS_MAX_AGE_DAYS = 14;

/**
 * How many closest core products the not-available page suggests (item 3, AC-83, AC-84): at most
 * this many, fewer only when fewer core products are sold in the chosen country.
 */
export const CLOSEST_MATCHES_MAX = 3;
