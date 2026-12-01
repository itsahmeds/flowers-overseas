/**
 * Translation review gate (spec 003 §2 "Messages", §5.2, §5.3, §6 "Thin/duplicate-content risk",
 * §7 "Translation review plan and `noindex` gating", AC-24; TASK-039).
 *
 * Three pure, synchronous functions over the message catalogues and the review ledger's index,
 * and one rule each:
 *
 *  - `unreviewedShare(locale)` — how much of the copy a visitor to `/{locale}` would read on a
 *    page that can be indexed is not reviewed in that language, as a fraction in `[0, 1]`.
 *  - `localeBetaTag(locale)` — `plan/03` §6's 5 % rule: above the threshold the locale is marked
 *    "beta" in the switcher, because the buyer deserves to know the page is machine-drafted.
 *  - `isLocaleIndexable(locale)` — the hard gate of `plan/03` §6.4 and `plan/02` §12: `isLaunch`
 *    **and** `shown` (§14 A-founder-2026-10-14c) **and** an unreviewed share at or below the same 5 % threshold. Spec 007 consumes it for
 *    robots meta, hreflang membership (`alternates.ts` already does) and sitemap membership, so
 *    an English page served at `/de/` — textbook duplicate thin content — cannot be indexed.
 *
 * Everything here is synchronous and side-effect-free by contract (§5.3), so `generateMetadata`,
 * `generateStaticParams` and the sitemap builder all get the same answer for the same input.
 *
 * ## What counts as reviewed (the definition AC-24 measures)
 *
 * The share is computed over the **resolved** catalogue — the keys the locale actually renders
 * after the `fallbackCode` chain is merged — because that is what a visitor reads, **counted
 * keys only** (the scope rule below). For each key,
 * the nearest locale in the chain that provides it is the one whose text the ledger is asked about,
 * and
 * the key counts as reviewed only when **both** hold:
 *
 *  1. the review ledger says the key's text in that locale is reviewed — its newest decision is
 *     `approved` for the hash of the value served now (spec 012b §2.9, AC-32; `./file-review.ts`,
 *     whose generated index the build compiles from the ledger); and
 *  2. the providing locale speaks the same language as the locale under test (same primary
 *     subtag: `en-gb` ← `en` qualifies, `de` ← `en` does not).
 *
 * Rule 2 is what makes the answers honest in both directions. `en-gb` is a thin override (§13 Q5)
 * whose 24 inherited keys are reviewed British-readable English, so its share is 0 and it is
 * indexable. A fifth locale with no catalogue at all (AC-31) renders English through the same
 * fallback, which is *not* reviewed Fifth-Language copy, so its share is 1 and it is neither
 * indexable nor unmarked — no special case, no "missing catalogue" branch, the same rule.
 *
 * A locale that is not in the registry, or whose resolved catalogue is empty, scores 1: nothing
 * about it has been reviewed, and the gate must fail closed. So does a locale with no counted key.
 *
 * ## The scope rule (spec 003 §14 A17; `review-scope.ts`)
 *
 * The share measures what a crawler can read, so a key that only a page that is never indexed
 * (checkout, order confirmation, the florist portal, admin, the demo and development pages) or no
 * page at all (an email body) renders is **not counted**: it is in neither the numerator nor the
 * denominator. `NON_INDEXABLE_SCOPE` in `review-scope.ts` is the one list of such keys, and a key
 * that no entry matches **counts**, so a forgotten entry or a typo can only push a locale toward
 * `noindex`, never unreviewed copy toward the index. Shared chrome and any key that renders on at
 * least one indexable page type is always counted; `pnpm i18n:check` check 11 holds the entries
 * to that. Not counted is not exempt: buyer-facing, price-display and legal copy still needs the
 * founder's approval (`docs/runbooks/i18n-translations.md` §5.1). The threshold, what "reviewed"
 * means, who attests and `de`/`pl` staying out of the index are unchanged.
 *
 * `en` is not special-cased either. It scores 0 because `messages/en.meta.json` says every key is
 * human-authored and reviewed; if a hand-edit ever set `reviewed: false` on an `en` key, the
 * source locale would honestly stop being indexable rather than exempting itself.
 *
 * ## Memoisation
 *
 * The share is memoised per locale for the life of the process: the manifests are immutable repo
 * data in Phase 0, and the gate is called once per page per build. `resetReviewCache()` is the
 * test hook — module-internal, **not** exported from `index.ts` (AC-3), like `withLocaleRegistry`
 * and `withMessageSource`, which it exists to cooperate with: a test that injects a fake registry
 * or a fixture manifest resets the cache inside the injected scope.
 */
import {
  fallbackChain,
  getMessageSource,
  resolveCatalogue,
} from "./messages.ts";
import { getFileReviewIndex } from "./file-review.ts";
import { getLocaleRegistry } from "./registry.ts";
import {
  type ScopeEntry,
  getReviewScope,
  scopeEntryFor,
} from "./review-scope.ts";

/**
 * `plan/03` §6's threshold: at or below 5 % unreviewed a locale is indexable and unmarked, above
 * it the locale is "beta" and `noindex`. One constant, so the two functions cannot disagree.
 */
export const UNREVIEWED_SHARE_THRESHOLD = 0.05;

/** Primary language subtag of a locale code, by string: `en-gb` -> `en`. No `Intl` needed. */
function primaryLanguage(code: string): string {
  return (code.split("-")[0] ?? code).toLowerCase();
}

/** Leaf keys of a merged catalogue, flattened to the dot paths the manifests are keyed by. */
function flattenKeys(tree: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      keys.push(...flattenKeys(value as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys;
}

/** The string `catalogue` defines at this dot path itself, if any. */
function valueAt(
  catalogue: Readonly<Record<string, unknown>> | undefined,
  key: string,
): string | undefined {
  let value: unknown = catalogue;
  for (const segment of key.split(".")) {
    if (typeof value !== "object" || value === null) return undefined;
    value = (value as Record<string, unknown>)[segment];
  }
  return typeof value === "string" ? value : undefined;
}

/** Does `catalogue` define this dot path itself? */
function provides(
  catalogue: Readonly<Record<string, unknown>> | undefined,
  key: string,
): boolean {
  return valueAt(catalogue, key) !== undefined;
}

/** Is `key` reviewed as `code`'s catalogue defines it, by the ledger (rule 1 above)? */
function reviewedIn(
  code: string,
  catalogue: Readonly<Record<string, unknown>> | undefined,
  key: string,
): boolean {
  return getFileReviewIndex().reviewed(
    "message",
    key,
    code,
    valueAt(catalogue, key),
  );
}

/**
 * How a locale's resolved catalogue splits under the scope registry (A17): the keys that count,
 * the keys that do not, and how many counted keys are not reviewed in the locale's language.
 */
export interface ReviewBreakdown {
  readonly counted: number;
  readonly notCounted: number;
  readonly unreviewedCounted: number;
}

const FAIL_CLOSED: ReviewBreakdown = {
  counted: 0,
  notCounted: 0,
  unreviewedCounted: 0,
};

function computeBreakdown(locale: string): ReviewBreakdown {
  const chain = fallbackChain(locale);
  if (chain.length === 0) return FAIL_CLOSED;

  const keys = flattenKeys(resolveCatalogue(locale));
  const language = primaryLanguage(locale);
  const source = getMessageSource();
  // Read each provider's catalogue once: the loop below asks about every key in the catalogue.
  const chainData = chain.map((code) => ({
    code,
    catalogue: source.catalogue(code),
  }));
  const scope = getReviewScope();
  let counted = 0;
  let notCounted = 0;
  let unreviewedCounted = 0;

  for (const key of keys) {
    // A key no entry matches counts: the default fails toward `noindex`.
    if (scopeEntryFor(key, scope) !== undefined) {
      notCounted += 1;
      continue;
    }
    counted += 1;
    // The nearest locale in the chain that defines the key is the one that renders it.
    const provider = chainData.find((entry) => provides(entry.catalogue, key));
    const reviewed =
      provider !== undefined &&
      primaryLanguage(provider.code) === language &&
      reviewedIn(provider.code, provider.catalogue, key);
    if (!reviewed) unreviewedCounted += 1;
  }

  return { counted, notCounted, unreviewedCounted };
}

let cache = new Map<string, ReviewBreakdown>();
let cacheScope: readonly ScopeEntry[] | undefined;
let cacheIndex: ReturnType<typeof getFileReviewIndex> | undefined;

/**
 * The split behind `unreviewedShare()`, for the `i18n:check` summary (AC-43), which prints these
 * counts beside the share and must not compute a second number. Module-internal: not in the
 * barrel (AC-3). Memoised per locale, and per registry in force, so a `withReviewScope` swap
 * never reads a stale answer.
 */
export function reviewBreakdown(locale: string): ReviewBreakdown {
  const inForce = getReviewScope();
  const index = getFileReviewIndex();
  if (cacheScope !== inForce || cacheIndex !== index) {
    cache = new Map();
    cacheScope = inForce;
    cacheIndex = index;
  }
  const cached = cache.get(locale);
  if (cached !== undefined) return cached;
  const breakdown = computeBreakdown(locale);
  cache.set(locale, breakdown);
  return breakdown;
}

/**
 * The share of the locale's counted keys that are not reviewed in its language, in `[0, 1]`
 * (see the header for the definition and the scope rule). Memoised; pure; synchronous.
 */
export function unreviewedShare(locale: string): number {
  const { counted, unreviewedCounted } = reviewBreakdown(locale);
  return counted === 0 ? 1 : unreviewedCounted / counted;
}

/**
 * `plan/03` §6: mark the locale "beta" in the switcher when more than 5 % of what it renders is
 * unreviewed. Deliberately independent of `isLaunch`: a locale that is not live has no switcher
 * entry to mark, and answering "yes, unreviewed" for it is the truthful answer.
 */
export function localeBetaTag(locale: string): boolean {
  return unreviewedShare(locale) > UNREVIEWED_SHARE_THRESHOLD;
}

/**
 * The `noindex` gate (spec 003 §2, §6): a live, **shown** locale whose copy is reviewed —
 * `isLaunch ∧ shown ∧ share ≤ 5 %` (§14 A-founder-2026-10-14c clause 3, AC-47). A hidden locale is
 * `noindex`, out of hreflang and out of the sitemaps whatever its share, until its `shown` flag is
 * flipped. Pseudo-locales are structurally incapable of passing it — they are never `isLaunch` nor
 * `shown` (§2 "Pseudo-locales", AC-29) — so there is no pseudo-locale list to keep in step here.
 */
export function isLocaleIndexable(locale: string): boolean {
  const config = getLocaleRegistry().get(locale);
  if (config?.isLaunch !== true || !config.shown) return false;
  return unreviewedShare(locale) <= UNREVIEWED_SHARE_THRESHOLD;
}

/**
 * Drop the memoised shares. Module-internal test hook (see the header): a test that swaps the
 * registry or the message source calls it inside the injected scope, and again after it.
 */
export function resetReviewCache(): void {
  cache = new Map();
  cacheScope = undefined;
  cacheIndex = undefined;
}

/**
 * The newest review date in the locale's own catalogue, as a `YYYY-MM-DD` day, or `undefined`
 * when no approval of a string it renders is recorded (spec 007 §2 "Sitemaps", AC-13; TASK-094).
 *
 * Spec 007 fixes a sitemap `<lastmod>` as "the real maximum `updatedAt` across the content file,
 * the country registry entry and the **message catalogue** — never `now`". The catalogue's own
 * dated fact is the day a human last signed off a string the page renders: since spec 012b slice
 * B, the newest `approved` ledger row of a message in the locale (the recorded day, verbatim, for
 * an imported approval). It lives here rather than in `modules/seo` for the reason the header
 * gives for every other function in this file — `messages/` never leaves the i18n module, so the
 * sitemap builder asks a question instead of reading a path — and it is a *function over the
 * manifests*, not a data export, so AC-3's ban on exported configuration is untouched.
 *
 * The **chain** is read, not just the locale's own file, because a locale renders what it
 * inherits: `en-gb` overrides 24 keys and shows English for the rest, so the day its page last
 * changed is the newer of the two manifests. Manifests are not merged for `unreviewedShare()`
 * (that question is about the locale's own file); this one is about the document a crawler sees.
 *
 * The answer is a **day**, not a timestamp: `<lastmod>` accepts either W3C form, the corridor
 * files carry `updatedAt` as a date, and comparing a date with a date is the only way the maximum
 * of the three sources is a total order rather than a timezone argument.
 */
export function catalogueUpdatedAt(locale: string): string | undefined {
  return getFileReviewIndex().newestApprovedDay(
    "message",
    fallbackChain(locale),
  );
}

/**
 * Is every message under `prefix` reviewed **for a reader of `locale`** (spec 034 §5.2, §7, AC-7;
 * TASK-449)? For each such key of the resolved catalogue, the nearest locale in the fallback chain
 * that provides it must be reviewed in the ledger and speak the same language (the rule above): `en-gb`
 * inherits reviewed English, `de` never does. Used to gate consent text, which must never collect
 * a consent in an unreviewed sentence. No key under the prefix answers `false` (fail closed).
 */
export function messagesReviewedFor(locale: string, prefix: string): boolean {
  const chain = fallbackChain(locale);
  if (chain.length === 0) return false;
  const language = primaryLanguage(locale);
  const source = getMessageSource();
  const keys = flattenKeys(resolveCatalogue(locale)).filter((key) =>
    key.startsWith(`${prefix}.`),
  );
  if (keys.length === 0) return false;
  return keys.every((key) => {
    const provider = chain.find((code) =>
      provides(source.catalogue(code), key),
    );
    if (provider === undefined) return false;
    if (primaryLanguage(provider) !== language) return false;
    return reviewedIn(provider, source.catalogue(provider), key);
  });
}

/**
 * The `sourceHash` of `key` as the locale's reader gets it: the record of the nearest locale in the
 * chain that provides the key (spec 034 §5.2 `recordBasketReminderConsent`, `wording_hash`), so a
 * consent row names the exact sentence shown. `undefined` when no locale provides it.
 */
export function messageSourceHash(
  locale: string,
  key: string,
): string | undefined {
  const source = getMessageSource();
  const provider = fallbackChain(locale).find((code) =>
    provides(source.catalogue(code), key),
  );
  return provider === undefined
    ? undefined
    : source.meta(provider)?.[key]?.sourceHash;
}
