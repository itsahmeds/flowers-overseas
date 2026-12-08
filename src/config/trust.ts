/**
 * The trust points' claims (spec 004 §14 A-founder-2026-10-24a item 11, option 2, founder "2";
 * AC-111, AC-114 to AC-116; TASK-394).
 *
 * `TRUST_CLAIMS` is the item's table as data: each claim's message keys and the predicate that must
 * hold on the day it shows. A page evaluates the predicates at render (build or revalidation) over
 * `TrustFacts`, and renders only the claims whose predicate is true; a false one leaves no gap,
 * because it is simply not in the list.
 *
 *  1. The fresh-flower promise: always. Its name links to the guarantee page where that page
 *     exists (the route's `infoPageExists()` answer), and is plain text where it does not.
 *  2. The delivery photo: while no order can close without one, `deliveryPhotoRequired()` over the
 *     committed order transition table (spec 002 §14 A6.11 ruling D6), never a constant.
 *  3. Secure payment: only with real payments live (`payments.stripe` on and the environment's
 *     Stripe mode live), decided by `src/lib/trust-facts.ts`, which reads the flag and the key.
 *
 * No review, star, count, logo, florist or partner word: the keys below are the only text the
 * points render. No database here (`pnpm check:no-db`).
 */
import type { TransitionRow } from "./order-machine.ts";

/** What the predicates read: the order transition table and whether real payments are live. */
export interface TrustFacts {
  readonly transitions: readonly TransitionRow[];
  readonly livePayments: boolean;
}

/** One claim: its id, its product-page name and sentence, its home name, and its predicate. */
export interface TrustClaim {
  readonly id: "promise" | "photo" | "payment";
  /** The bold name on the product page. */
  readonly nameKey: string;
  /** The one sentence under the name on the product page. */
  readonly sentenceKey: string;
  /** The name in the home's hero-card row (names only). */
  readonly shortKey: string;
  readonly shows: (facts: TrustFacts) => boolean;
}

export type TrustClaimId = TrustClaim["id"];

/**
 * The cache tag of every page carrying the points (the locale homes and the product pages). A
 * toggle of `payments.stripe` purges it (`dirtiedTags()`), and `src/lib/cache.ts` resolves it to
 * those pages' URLs, so a cached page never keeps "Secure payment" past the switch (AC-116 (c)).
 */
export const TRUST_CACHE_TAG = "trust";

/** The order status a delivered order sits in before its photo, and the one it closes into. */
const DELIVERED = "delivered";
const CLOSED = "closed";
const PHOTO_EVENT = "order.photo_uploaded";

/**
 * Can no order close without a delivery photo? True when the table has the photo step out of
 * `delivered` and no arrow from `delivered` straight to `closed` (ruling D6: the only way from a
 * delivery to a closed order passes the photo).
 */
export function deliveryPhotoRequired(
  transitions: readonly TransitionRow[],
): boolean {
  const photoStep = transitions.some(
    (row) => row.from === DELIVERED && row.event === PHOTO_EVENT,
  );
  const closesWithoutPhoto = transitions.some(
    (row) => row.from === DELIVERED && row.to === CLOSED,
  );
  return photoStep && !closesWithoutPhoto;
}

/** Item 11's three claims, in the order they render. */
export const TRUST_CLAIMS: readonly TrustClaim[] = [
  {
    id: "promise",
    nameKey: "nav.utility.guarantee",
    sentenceKey: "trust.promise.line",
    shortKey: "nav.utility.guarantee",
    shows: () => true,
  },
  {
    id: "photo",
    nameKey: "home.proof.photo.title",
    sentenceKey: "home.proof.photo.body",
    shortKey: "trust.photo.short",
    shows: (facts) => deliveryPhotoRequired(facts.transitions),
  },
  {
    id: "payment",
    nameKey: "trust.payment.name",
    sentenceKey: "footer.payment.processor",
    shortKey: "trust.payment.name",
    shows: (facts) => facts.livePayments,
  },
];

/** The claims whose predicate holds today, in item 11's order. */
export function trueTrustClaims(facts: TrustFacts): readonly TrustClaim[] {
  return TRUST_CLAIMS.filter((claim) => claim.shows(facts));
}
