/**
 * The one indexability rule engine (spec 007 §2 "Indexability, canonical, hreflang, robots", §6
 * "Indexability", AC-9 / T-10; `plan/02` §7, §10, §12; ADR-0007; TASK-090).
 *
 * `plan/02` §10's "nothing `noindex` ever appears in a sitemap" and §8's "generated from the same
 * data as the sitemap, so they cannot disagree" are not promises three consumers are asked to
 * keep: the `<meta name="robots">`, the sitemap membership query and the hreflang cluster all call
 * **this** function, and nothing else in `src/` recomputes a directive from the terms. Specs
 * 008–011 register their page types in `PAGE_TYPE_POLICY` below instead of writing a `noindex`
 * branch of their own.
 *
 * ## The rule
 *
 * A page is `index,follow` only when **every** term of `INDEXABILITY_TERMS` holds, and
 * `noindex,follow` otherwise. `follow` never varies: a page we do not want in the index is still a
 * page whose links we want crawled (`plan/02` §7 — the facets and the demo shop pages are all
 * `noindex,follow`; `nofollow` would strand the crawl).
 *
 *  - `pageTypeIndexable` — some page types can never be indexed whatever their data says: the
 *    `/dev/components` gallery (spec 004 AC-28). `/` has no page type: it is a 308 to `/en`
 *    (spec 003 §14 A16), not a document. The
 *    policy is a table rather than a call-site `if`, so a new page type has to state its answer.
 *  - `exists` — spec 007 §6's existence rule for that page type, decided by its owner (for a
 *    corridor: `status === 'live' || guidePublished` **and** an authored content file for that
 *    locale and state; TASK-091 supplies it). A page that does not exist has no URL at all — it
 *    404s rather than rendering `noindex` — so this term is what keeps a *removed* page out of the
 *    sitemap, not a licence to render a thin one.
 *  - `reviewed` — the content record's own `reviewed` flag (`plan/02` §12): copy that no human has
 *    signed off in the target language is never indexable, even when it exists and renders.
 *  - `localeIndexable` — spec 003's `isLocaleIndexable()` (`plan/03` §6.4's ≤5 % unreviewed share
 *    **and** `isLaunch`), so an English page served at `/de/` cannot be indexed.
 *  - `indexingEnvironment` — `isIndexingEnvironment()` (§6 "The environment gate"): production on
 *    the canonical host. Until the §12 flip this term is `false` everywhere, which is why every
 *    page of this spec is built, rendered and tested `noindex` today.
 *
 * ## Shape
 *
 * `indexability(terms)` is the pure rule over the term record — that is what T-10's sixteen-case
 * table drives. `pageIndexability(page, deployment)` is the call site's entry: it *gathers* the
 * terms (locale gate, environment gate, page-type policy) and then asks the same rule, so no
 * caller can gather three of them and forget the fourth.
 */
import type { InfoPageId } from "@/config/info-pages";

import { isLocaleIndexable } from "../i18n/index.ts";

import {
  type DeploymentDescriptor,
  isIndexingEnvironment,
} from "./environment.ts";

/** The only two directives this site emits (`plan/02` §7; see the header on `follow`). */
export const INDEX_FOLLOW = "index,follow" as const;
export const NOINDEX_FOLLOW = "noindex,follow" as const;

export type RobotsDirective = typeof INDEX_FOLLOW | typeof NOINDEX_FOLLOW;

/**
 * Every page type the engine knows. A spec that adds a page type adds it here **and** to
 * `PAGE_TYPE_POLICY`, which is a type error until it does.
 */
export type SeoPageType =
  | "localeHome"
  | "destinationsHub"
  | "corridor"
  | "devGallery"
  // Spec 008 §2's six listing page types, registered here rather than branching there (spec 008
  // §6 "Indexability — one engine, six descriptors", AC-14; TASK-107). `catalog/listing.ts`
  // gathers their terms and calls `pageIndexability()`; no robots literal is written outside this
  // module.
  | "countryShopRoot"
  | "countryCategory"
  | "countryOccasion"
  | "categoryHub"
  | "occasionHub"
  | "occasionsIndex"
  // Spec 009 §6's product detail page, registered here rather than branching there (spec 009
  // AC-16, "no new `noindex` branch in this spec"; TASK-125). `catalog/product.ts` gathers its
  // terms — every one of them **stated**, none omitted — and calls `pageIndexability()`.
  | "product"
  // Spec 049 §6 (TASK-482): the monthly-flowers plan page, indexable by rule.
  | "plan"
  // Spec 049 §6 (TASK-483): the plan status page and the public cancel page, never indexed.
  | "planStatus"
  | "planCancel"
  // Spec 010 §14 A-founder-2026-10-22 item 12 (AC-72; TASK-349): the basket, a transactional
  // page. `"never"` below is its constant `noindex` rule; `./transactional.ts` adds the `nofollow`
  // half and the header, which a transactional page carries and an indexable one never does.
  | "basket"
  // Spec 010 §6's checkout and confirmation (TASK-204): transactional, never indexed
  // (`transactional.ts` holds their `noindex, nofollow` header and meta).
  | "checkout"
  | "checkoutDone"
  // Spec 018 §6 (AC-12; TASK-338): the buyer's tracking page and its not-working page, a
  // transactional page whose URL carries a credential. `"never"` below, as the basket.
  | "trackOrder"
  // Spec 022a §6 (TASK-373): the reviews page, which exists with one published review and may be
  // indexed with ten with visible text (its owner states that term as `exists`'s twin below, in
  // `reviewed`: see `src/app/[locale]/reviews-route.tsx`).
  | "reviewsPage"
  // Spec 041 §2's ten info pages, by page id (§11: GA4's `page_type` is the page id), registered
  // here rather than branching there (AC-17; TASK-182). A trust page is indexable iff it exists,
  // its content is reviewed, the locale is indexable and this is the indexing environment; a
  // legal page passes `reviewed && lawyerReviewed` as its `reviewed` term.
  | InfoPageId
  // Spec 044 §6's two blog page types (TASK-322), registered here rather than branching there: a
  // blog page is indexable iff it exists (a published, attested revision in the build), its
  // served revision's approval still covers its text, the locale is indexable and this is the
  // indexing environment.
  | "blogIndex"
  | "blogPost";

/**
 * Whether a page type may ever be indexed (`plan/02` §7; spec 004 AC-28; spec 007 §6).
 * `"never"` is a structural answer — no data flip can lift it — and `"byRule"` means the four
 * data terms decide.
 */
export const PAGE_TYPE_POLICY: Readonly<
  Record<SeoPageType, "never" | "byRule">
> = {
  // spec 004 AC-28: a development affordance, refused in production by the env schema.
  devGallery: "never",
  // Spec 010 §6, AC-30: a checkout is a transaction, not a page; no data can lift it.
  checkout: "never",
  checkoutDone: "never",
  localeHome: "byRule",
  destinationsHub: "byRule",
  corridor: "byRule",
  // Spec 008 §6: all six are `byRule`. In Phase 0 every one of them answers `noindex,follow`
  // because no country is operational and `isIndexingEnvironment()` is false — a data answer, not
  // a policy one, which is what lets the hubs lift at the indexing flip with no edit here.
  countryShopRoot: "byRule",
  countryCategory: "byRule",
  countryOccasion: "byRule",
  categoryHub: "byRule",
  occasionHub: "byRule",
  occasionsIndex: "byRule",
  // Spec 009 §6: `index,follow` iff the page exists **and** its destination is genuinely live
  // **and** the product is indexable there **and** the locale is **and** this is the indexing
  // environment. Every PDP answers `noindex,follow` in Phase 0 by data, not by policy.
  product: "byRule",
  plan: "byRule",
  planStatus: "never",
  planCancel: "never",
  // Spec 010 §14 A-founder-2026-10-22 item 12: `noindex, nofollow` by header and meta, never in a
  // sitemap, disallowed in `robots.txt` (AC-72). No data flip can lift it.
  basket: "never",
  // Spec 018 §6: `noindex, nofollow` by header and meta, never in a sitemap, `/*/track/` disallowed
  // in `robots.txt`, no canonical and no alternate (a token page with alternates would advertise
  // a credential in four locales; AC-12).
  trackOrder: "never",
  // Spec 041 §6: all ten are `byRule`. Every Phase 0 legal page is `noindex,follow` by data
  // (`lawyerReviewed: false`), every `de`/`pl` draft by data (`reviewed: false`), not by policy.
  "how-it-works": "byRule",
  guarantee: "byRule",
  help: "byRule",
  about: "byRule",
  delivery: "byRule",
  imprint: "byRule",
  terms: "byRule",
  privacy: "byRule",
  cookies: "byRule",
  cancellation: "byRule",
  // Spec 011 §6 (TASK-210): the florists' landing and walkthrough are `byRule` (the content file
  // reviewed, the locale indexable, the indexing environment), spec 041's rule; the application
  // and its sent page are `noindex,follow` in every combination, rendered, linked and crawlable,
  // never in a sitemap. §6 calls them `forFlorists`, `howOrdersWork`, `floristApply` and
  // `floristApplySent`; they are registered by page id, as spec 041's ten are.
  "for-florists": "byRule",
  "how-orders-work": "byRule",
  "florist-apply": "never",
  "florist-apply-sent": "never",
  // Spec 022a §6 (TASK-373): the reviews page by rule, the policy as every legal page.
  reviewsPage: "byRule",
  "review-policy": "byRule",
  // Spec 044 §6: both `byRule`; every blog page is `noindex,follow` today because this is not the
  // indexing environment, a data answer, not a policy one.
  blogIndex: "byRule",
  blogPost: "byRule",
  // Spec 048 §6 (TASK-480): the business page by spec 041's rule (a reviewed content file, an
  // indexable locale, the indexing environment); its sent page never. §6 calls them `business` and
  // `businessSent`; they are registered by page id, as spec 011's are.
  business: "byRule",
  "business-sent": "never",
  // Spec 050 §6 (TASK-487): the referral programme terms are `noindex, follow` whatever their
  // review state (thin legal text with no search demand), outside every sitemap.
  referral: "never",
  // Spec 041 §14 A-founder-2026-12-22 clause 3 (TASK-678): the link building service page is not
  // part of the flower shop: `noindex, follow` always, outside every sitemap.
  "link-building": "never",
};

/**
 * The terms of the rule, in the order the header documents them.
 *
 * `operational` is spec 008 §6's sixth term (TASK-107, spec 007 §14 **A7**): "the country is
 * genuinely `live` (`corridorState(iso2) === 'live'`, i.e. an active partner exists)". It is
 * **optional** on the term record, because it is a gate only the three country-scoped listing
 * types have: a corridor guide, a locale home and a hub are honest pages before any florist has
 * signed, and forcing every descriptor to assert `operational: true` would turn a gate into a
 * ritual. A7 fixes what "optional" means: an omitted optional term is **not asserted by this page
 * type** — it leaves the conjunction — and is never *satisfied by default*, which is how an
 * omitted **required** term used to buy itself an `index` directive. A page type that has the gate
 * must state it, which is what `catalog/listing.ts` does for all three.
 */
export const INDEXABILITY_TERMS = [
  "pageTypeIndexable",
  "exists",
  "reviewed",
  "localeIndexable",
  "indexingEnvironment",
  "operational",
  "unparameterised",
  "coreStocked",
] as const;

export type IndexabilityTerm = (typeof INDEXABILITY_TERMS)[number];

/**
 * The terms that may be omitted: not every page type has an operational gate (§6), and not every
 * page type can be reached with a query string.
 *
 * `unparameterised` is spec 008 §6's "any URL carrying a sort or facet parameter is
 * `noindex,follow`, always, canonical to the base" (AC-15; TASK-114) — registered here for the
 * reason `operational` was (spec 007 §14 **A7**): it is a *term*, not a second `noindex` branch.
 * It can only remove `index`, it lives where §2 sends specs 008–011, and AC-14's "no robots
 * literal outside `modules/seo`" holds. `?page=N` is deliberately **not** part of it: a paginated
 * URL is a real page that inherits the base page's directive and is self-canonical (`plan/02` §7),
 * so the term names the parameters that make a *duplicate*, not the one that makes a page.
 *
 * `coreStocked` is spec 008 §14 A-orchestrator-2026-11-04a's rule 2 (AC-94; TASK-438): a hub
 * whose grid would hold no core product is thin, so it is `noindex,follow` until one exists. It
 * is stated only by the hubs that take rule 2 (a category hub of kind `productType` or
 * `flowerType`, and an occasion hub whose tagged products are all funeral pieces, Q-04a-2) and
 * omitted by every other page type, which leaves it out of their conjunction. Registered here for
 * the reason the two terms above were: a term is not a branch, it can only remove `index`, and no
 * robots literal is written outside `modules/seo` (AC-14).
 */
export type OptionalIndexabilityTerm =
  "operational" | "unparameterised" | "coreStocked";

export type IndexabilityTerms = Readonly<
  Record<Exclude<IndexabilityTerm, OptionalIndexabilityTerm>, boolean>
> &
  Readonly<Partial<Record<OptionalIndexabilityTerm, boolean>>>;

export interface IndexabilityVerdict {
  /** `true` iff every term holds. The one answer sitemap membership is allowed to read. */
  readonly indexable: boolean;
  /** What `<meta name="robots">` and the `X-Robots-Tag` say. */
  readonly directive: RobotsDirective;
  /** The terms as gathered, so a failure names the gate rather than the page. */
  readonly terms: IndexabilityTerms;
}

/** The terms a page type may omit, as data (spec 007 §14 A7); the type above says the same. */
export const OPTIONAL_INDEXABILITY_TERMS = [
  "operational",
  "unparameterised",
  "coreStocked",
] as const satisfies readonly IndexabilityTerm[];

function isOptionalTerm(term: IndexabilityTerm): boolean {
  return (OPTIONAL_INDEXABILITY_TERMS as readonly IndexabilityTerm[]).includes(
    term,
  );
}

/**
 * The pure rule: the conjunction of every term. T-10's table drives exactly this function.
 *
 * **An absent term is not a satisfied term** (spec 007 §14 A7). An absent *optional* term is one
 * this page type does not assert, so it leaves the conjunction; an absent *required* term is a
 * gate nobody answered, and the safe answer to that is `noindex`. The earlier `terms[term] ?? true`
 * read both as satisfied — the one direction a robots rule must not fail in.
 */
export function indexability(terms: IndexabilityTerms): RobotsDirective {
  const holds = INDEXABILITY_TERMS.every((term) => {
    const asserted: boolean | undefined = terms[term];
    if (asserted === undefined) return isOptionalTerm(term);
    return asserted;
  });
  return holds ? INDEX_FOLLOW : NOINDEX_FOLLOW;
}

/** The same rule, with the terms carried so a caller can report *why* a page is `noindex`. */
export function indexabilityVerdict(
  terms: IndexabilityTerms,
): IndexabilityVerdict {
  const directive = indexability(terms);
  return {
    indexable: directive === INDEX_FOLLOW,
    directive,
    terms: { ...terms },
  };
}

/** One page, described by its owner: the page type, its locale and its two data gates. */
export interface PageDescriptor {
  readonly pageType: SeoPageType;
  /** Locale code as it appears in the URL (`en`, `en-gb`, `de`, `pl`). */
  readonly locale: string;
  /** Spec 007 §6's existence rule for this page type, decided by the page's owner. */
  readonly exists: boolean;
  /** The content record's `reviewed` flag (`plan/02` §12). */
  readonly reviewed: boolean;
  /**
   * Spec 008 §6's operational gate, for the page types that have one: the destination is
   * genuinely live (`corridorState(iso2) === 'live'` — an active partner, not a registry label).
   * Omitted where the page type has no such gate, and an omitted term reads as satisfied.
   */
  readonly operational?: boolean;
  /**
   * Spec 008 §6's parameter gate (AC-15; TASK-114): `false` when this request's URL carries a
   * **sort or facet** parameter, which makes it a duplicate of the base URL and therefore
   * `noindex,follow` with a canonical back to that base. Omitted by the page types that take no
   * parameters at all, and never set `false` for `?page=N` — a paginated URL inherits the base
   * page's directive.
   */
  readonly unparameterised?: boolean;
  /**
   * Spec 008 §14 A-orchestrator-2026-11-04a's core gate (AC-94; TASK-438): the hub's grid holds at
   * least one core product in this locale. Stated only by a hub that takes rule 2; omitted by
   * every other page, whose conjunction it then leaves.
   */
  readonly coreStocked?: boolean;
}

/**
 * Gather the terms for one page and apply the rule. This is the entry TASK-091's
 * `generateMetadata` and TASK-094's sitemap builder call — both with the *same* descriptor, which
 * is what makes "nothing `noindex` appears in a sitemap" structural.
 */
export function pageIndexability(
  page: PageDescriptor,
  deployment: DeploymentDescriptor,
): IndexabilityVerdict {
  return indexabilityVerdict({
    pageTypeIndexable: PAGE_TYPE_POLICY[page.pageType] === "byRule",
    exists: page.exists,
    reviewed: page.reviewed,
    localeIndexable: isLocaleIndexable(page.locale),
    indexingEnvironment: isIndexingEnvironment(deployment),
    ...(page.operational === undefined
      ? {}
      : { operational: page.operational }),
    ...(page.unparameterised === undefined
      ? {}
      : { unparameterised: page.unparameterised }),
    ...(page.coreStocked === undefined
      ? {}
      : { coreStocked: page.coreStocked }),
  });
}
