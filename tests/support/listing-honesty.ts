/**
 * **T-06 / AC-6**, written once and used by every layer (spec 008 §8, §9 L261, §10 L309;
 * TASK-108).
 *
 * AC-6 is an *absence* criterion: "No rating, star, review count, badge, delivery-timing claim,
 * strike-through, old price, countdown or add-to-basket appears on any page in any locale." An
 * absence is only worth asserting if the same assertion runs everywhere a listing renders, so the
 * patterns live here and are imported by the component tests (this task), the `/dev/components`
 * e2e scan (this task) and the six-page-type scan of TASK-117.
 *
 * Two kinds of evidence are scanned, because a claim can be made in either:
 *
 *  - **text** — the words a buyer reads, word-bounded, in every locale the listing ships in;
 *  - **markup** — the elements a claim hides in even when its words are translated: `<del>`, `<s>`,
 *    a `line-through` utility, a `<time>` counting down, an `aria-label` mentioning a basket, a
 *    `data-*` hook a later task might wire a badge to.
 *
 * The text patterns are word-bounded for the reason `tests/e2e/honesty.spec.ts` documents: "Start
 * again from the home page" contains `star`, and a substring scan would fail an honest page.
 */
import {
  CLAIM_PATTERNS,
  PRICE_LITERAL_PATTERN,
} from "../../src/config/honesty.ts";

export interface HonestyPattern {
  readonly name: string;
  readonly pattern: RegExp;
}

/**
 * **Ranking claims** — a description of the default order we cannot evidence (spec 008 §8, AC-9;
 * `plan/07` §2.1's ranking-transparency duty; Omnibus Art. 6a / UK DMCC).
 *
 * Split out of `FORBIDDEN_LISTING_TEXT` by TASK-120 so the **chrome** scan can reuse exactly this
 * half: a ranking phrase is forbidden in *every locale's messages*, unconditionally and with no
 * gate, because we have no sales, no personalisation and no paid placement to describe truthfully
 * — which is why `nav.category.bestSellers` was renamed rather than gated. The German and Polish
 * forms are here even though `de`/`pl` ship as English echoes today: the day a native reviewer
 * replaces them, the scan must already know what to look for.
 */
export const FORBIDDEN_RANKING_TEXT: readonly HonestyPattern[] = [
  {
    name: "ranking claim",
    pattern:
      /\bbest ?sellers?\b|\bbestseller|\bmost popular\b|\brecommended for you\b|\bmeistverkauft|\bbeliebteste[nrs]?\b|\bempfohlen f(?:ü|ue)r dich\b|\bnajcz(?:ę|e)(?:ś|s)ciej kupowane\b|\bnajpopularniejsz|\bpolecane dla ciebie\b/iu,
  },
];

/**
 * **Delivery-timing promises** — "same day", "next day", "delivery today", "order by HH:MM"
 * (spec 004 §14 A19; spec 008 AC-6; spec 007 AC-19's forbidden set).
 *
 * Unlike a ranking claim, one of these is not forbidden *copy*: it is copy that may only render
 * when the fact behind it is true. `anyDeliveryDatesOpen()` is the one predicate, false for every
 * destination in Phase 0, so the scans built on these patterns assert an **absence from the
 * rendered document** — and, in the catalogue, that every key carrying one is in the declared
 * gated set (`tests/unit/chrome-honesty.test.tsx`).
 *
 * The bare word "cutoff" is deliberately **not** a pattern, and "order by" counts only when a
 * time follows it: `corridor.facts.orderBy` prints the label `Order by` beside "— no cutoff,
 * because no florist has agreed to one", which is the honest row this whole sweep exists to make
 * possible. What is forbidden is the promise, not the noun.
 *
 * A monthly plan's schedule ("the same day each month", "jeden Monat am selben Tag", "co miesiąc
 * tego samego dnia"; spec 049, TASK-482 `plan.lead`) names which day recurs, not how fast an
 * order arrives, so those three phrasings are not a timing claim.
 */
export const FORBIDDEN_DELIVERY_PROMISE_TEXT: readonly HonestyPattern[] = [
  {
    name: "delivery-timing claim",
    pattern:
      /\bsame[- ]day\b(?! each month)|\bnext[- ]day\b|\bdeliver(?:ed|y|s)? (?:today|tomorrow|the same day)\b|\border within\b|\btaggleiche|(?<!jeden monat )\bam selben tag\b|\bnoch heute\b|\bheute geliefert\b|(?<!co miesiąc )\btego samego dnia\b|\b(?:dostawa )?jeszcze dzi(?:ś|s)/iu,
  },
  {
    name: "order-by cutoff promise",
    pattern:
      /\border by\b[\s,]*(?:\d{1,2}[:.]\d{2}|\{(?:date|time)\})|\bbestellen sie bis\b|\bzam(?:ó|o)w do\b|\bbis \d{1,2}[:.]\d{2} uhr\b/iu,
  },
];

/**
 * **Spec 007 AC-19's review-shaped claims**, word-bounded for the reason `tests/e2e/honesty.spec.ts`
 * documents ("Start again from the home page" contains `star`): a review, rating, star,
 * testimonial, review count, out-of-five score, Trustpilot mark and florist count. Moved here from
 * that file by TASK-145 so the served-`<head>` sweep (`tests/support/head-honesty.ts`) reads the
 * very same list as the body scan, never a second one. Partner names and customer counts stay in
 * that file: "Blumen" is an ordinary word in a German title.
 */
export const FORBIDDEN_REVIEW_SHAPES: readonly HonestyPattern[] = [
  { name: "review", pattern: /\breviews?\b/iu },
  { name: "rating", pattern: /\bratings?\b|\brated\b/iu },
  { name: "star", pattern: /\bstars?\b|★|⭐/iu },
  { name: "testimonial", pattern: /\btestimonials?\b/iu },
  { name: "review count", pattern: /\d[\d\s,.]*\s*(reviews?|ratings?)\b/iu },
  {
    name: "out-of-five score",
    pattern: /\b\d(?:[.,]\d)?\s*(?:\/|out of)\s*5\b/iu,
  },
  { name: "Trustpilot mark", pattern: /trustpilot|feefo|reviews\.io/iu },
  { name: "florist count", pattern: /\d[\d\s,.]*\s*florists?\b/iu },
];

/** The source grep's pattern for `label` (`src/config/honesty.ts`), so the two layers share it. */
function claimPattern(label: string): RegExp {
  const found = CLAIM_PATTERNS.find((claim) => claim.label === label);
  if (found === undefined) throw new Error(`no claim pattern "${label}"`);
  return found.pattern;
}

/**
 * **Spec 007 AC-19, every corridor and hub page in either state** (T-20; TASK-095): the
 * review-shaped claims, a partner or competitor mark, and a delivery-photo claim. The delivery
 * photo is `corridor:check`'s own pattern, so the served page and the authored file are held to
 * one definition. Spec 022a AC-26 later lets a corridor show real reviews once three are
 * published; no review exists in any build the suites run against, so the absence still holds.
 */
export const FORBIDDEN_CORRIDOR_TEXT: readonly HonestyPattern[] = [
  ...FORBIDDEN_REVIEW_SHAPES,
  // The competitor brands of `HEAD_PARTNER_NAMES`; its `kwiaciarnia` is the ordinary Polish
  // word for a florist's shop, which the `pl` hub's chrome may print.
  {
    name: "partner name",
    pattern: /\b(?:interflora|euroflorist|fleurop)\b/iu,
  },
  { name: "delivery-photo claim", pattern: claimPattern("delivery photo") },
];

/**
 * **AC-19's guide-state half**: no price, cutoff, delivery date or same-day claim. The promise
 * patterns are the chrome sweep's; the price literal and the delivery date are the source grep's
 * (`PRICE_LITERAL_PATTERN`, `CLAIM_PATTERNS`); a clock time is the cutoff a guide page may not
 * print, since the facts row's label `Order by` is allowed beside "None yet.".
 */
export const FORBIDDEN_GUIDE_STATE_TEXT: readonly HonestyPattern[] = [
  ...FORBIDDEN_DELIVERY_PROMISE_TEXT,
  { name: "price", pattern: PRICE_LITERAL_PATTERN },
  {
    name: "clock time",
    pattern: /\b\d{1,2}:\d{2}\b|\b\d{1,2}\.\d{2}\s*(?:am|pm|uhr|h)\b/iu,
  },
  { name: "delivery date", pattern: claimPattern("delivery date") },
];

/**
 * Every AC-19 offence in one served corridor or hub text, by name. `guide` adds the guide-state
 * list; a `live` page may print its price, its cutoff and its same-day row.
 */
export function corridorHonestyOffences(
  text: string,
  state: "guide" | "live",
): readonly string[] {
  const patterns =
    state === "guide"
      ? [...FORBIDDEN_CORRIDOR_TEXT, ...FORBIDDEN_GUIDE_STATE_TEXT]
      : FORBIDDEN_CORRIDOR_TEXT;
  return patterns
    .filter(({ pattern }) => pattern.test(text))
    .map(({ name }) => name);
}

/** Claims in words. Run against rendered **text**, per locale. */
export const FORBIDDEN_LISTING_TEXT: readonly HonestyPattern[] = [
  { name: "rating", pattern: /\bratings?\b|\brated\b|\bbewertung/iu },
  { name: "star", pattern: /\bstars?\b|\bsterne\b|★|⭐/iu },
  { name: "review", pattern: /\breviews?\b|\brezension|\bopinie\b/iu },
  {
    name: "out-of-five score",
    pattern: /\b\d(?:[.,]\d)?\s*(?:\/|out of)\s*5\b/iu,
  },
  ...FORBIDDEN_RANKING_TEXT,
  ...FORBIDDEN_DELIVERY_PROMISE_TEXT,
  {
    name: "countdown",
    pattern: /\bcountdown\b|\bends in\b|\bhurry\b|\b\d+\s*h\s*\d+\s*m\b/iu,
  },
  {
    name: "old price",
    pattern: /\bwas\s*[€£$]|\brrp\b|\bsave\s*\d+%|\b\d+%\s*off\b/iu,
  },
  {
    name: "add to basket",
    pattern:
      /\badd to (?:basket|cart|bag)\b|\bbuy now\b|\bin den warenkorb\b/iu,
  },
  { name: "wishlist", pattern: /\bwish ?list\b|\bquick view\b/iu },
];

/** Claims in markup. Run against rendered **HTML**. */
export const FORBIDDEN_LISTING_MARKUP: readonly HonestyPattern[] = [
  { name: "<del>/<s> strike-through", pattern: /<\/?(?:del|s)[\s>]/iu },
  { name: "line-through styling", pattern: /line-through/iu },
  {
    name: "rating markup",
    pattern: /aria-label="[^"]*\b(?:rating|stars?|review)/iu,
  },
  {
    name: "basket control",
    pattern: /data-fo-(?:basket|cart|add-to-basket)|name="add-to-basket"/iu,
  },
  {
    name: "badge hook",
    pattern: /data-fo-(?:badge|rating|countdown|old-price)/iu,
  },
  {
    name: "itemprop rating",
    pattern: /itemprop="(?:aggregateRating|ratingValue|reviewCount)"/iu,
  },
];

export interface HonestyViolation {
  readonly kind: "text" | "markup";
  readonly name: string;
  readonly match: string;
}

/**
 * Every AC-6 violation in one rendered card, grid or page. Returns the matches rather than
 * throwing, so each caller can name the locale, the URL or the state in its own failure message.
 */
export function listingHonestyViolations(rendered: {
  readonly text: string;
  readonly html: string;
}): readonly HonestyViolation[] {
  const found: HonestyViolation[] = [];
  for (const { name, pattern } of FORBIDDEN_LISTING_TEXT) {
    const hit = pattern.exec(rendered.text);
    if (hit) found.push({ kind: "text", name, match: hit[0] });
  }
  for (const { name, pattern } of FORBIDDEN_LISTING_MARKUP) {
    const hit = pattern.exec(rendered.html);
    if (hit) found.push({ kind: "markup", name, match: hit[0] });
  }
  return found;
}

/** The rendered text of an HTML string, for a layer that has no browser (the component tests). */
export function textOf(html: string): string {
  return html
    .replaceAll(/<[^>]+>/gu, " ")
    .replaceAll(/&[a-z]+;|&#\d+;/giu, " ")
    .replaceAll(/\s+/gu, " ")
    .trim();
}
