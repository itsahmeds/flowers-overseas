/**
 * The deferred set: every client island whose chunk waits for the LCP paint (spec 004 §14
 * A-founder-2026-10-15b clauses 1 and 2, AC-55, T-60; TASK-244).
 *
 * **The rule (clause 1).** A client chunk that is not needed to paint the LCP element is neither
 * requested nor finished before that paint. Lighthouse's simulation counts every request that
 * finished before the observed LCP as an LCP dependency, so a small island that wins the race
 * against the hero photograph can cost the page up to a second of simulated LCP (TASK-235
 * `## Result` C3). The islands below load after the paint, on idle, or at the first interaction.
 *
 * **The mechanism** (recorded in `docs/tasks/TASK-244.md` `## Result`). The server component that
 * mounts an island's loader wraps it in `<AfterPaint island="…" on="…">` (`./AfterPaint.tsx`).
 * `AfterPaint` renders nothing until `whenReady()` (`./paintSignal.ts`) fires, so until then the
 * loader's `import()` never runs and the island's chunk is not requested:
 *
 *  - `trigger: "paint"`: after the window's `load`, one animation frame and the idle period after
 *    it (the LCP element has painted), or at the first interaction anywhere. For an island that
 *    acts by itself, each with its own `React.lazy` loader and chunk: the language popup, and
 *    the motion module (TASK-194), which also carries the header and phone Menu's `Esc` (AC-47;
 *    it replaced TASK-195's `MenuEscape`). The press or focus that reaches the Menu before idle is
 *    a first interaction, so the `Esc` has loaded before it can follow (spec 004 §14
 *    A-founder-2026-10-19a clause 3 brings the module under this rule).
 *  - `trigger: "interaction"`: at the first pointer press, focus or input on the island's
 *    own control only. For an island that matters only once the visitor acts: the home
 *    sentence's possessive, in one chunk (`./lazyIslands.ts`) through `React.lazy`.
 *
 * **Why the second kind exists: the budget.** Lighthouse counts each request's headers (about
 * 380 B) on top of its Brotli body against the 131,072 B script budget (spec 004 §14 A1), so a
 * chunk fetched on every page load costs a request even when it is small. A chunk fetched only on
 * input is not part of a page load nobody
 * touches, which is what Lighthouse and `tests/e2e/client-js-budget.spec.ts` measure, so
 * `budget:client-js` leaves an interaction island's chunk out of the page load by its `marker`
 * (`ON_INPUT_CHUNK_MARKERS`) and charges every other lazy chunk a loaded chunk names (TASK-376:
 * every loader is `React.lazy`, and `next/dynamic`'s runtime is off every page).
 *
 * Every control keeps a native fallback for a tap before its island (clause 3): the Menu is a
 * `<details>`, the language links are `<a>`, the home's sentence is a plain form.
 *
 * **What is not here, and why.** See `NOT_DEFERRED` below: the consent banner (clause 2: escalate,
 * never delay, if it is ever found in the race), the framework's error boundaries (clause 1's
 * "needed"), and every other client module with its reason.
 *
 * Read by `tests/unit/deferred-set.test.tsx` (each entry by name, its loader, its mount and the
 * absence of any static import of its module) and by `tests/e2e/deferred-chunks.spec.ts` (each
 * chunk's resource-timing start against the LCP render time on every audited URL).
 *
 * **No client module may import a value from this file** (`AfterPaint` takes the types only):
 * each entry's `marker` is the string the e2e looks for to find the island's chunk, so it must
 * ship in the island's chunk and nowhere else.
 */

/** Every island id the set declares. */
export type DeferredIslandId =
  | "motions"
  | "language-popup"
  | "home-sentence"
  | "listing-sort"
  | "search-suggest"
  | "saved-offer-note";

/** When an island may load (`./paintSignal.ts`). */
export type DeferredTrigger = "paint" | "interaction";

export interface DeferredIsland {
  readonly id: DeferredIslandId;
  /**
   * `deferred`: built to clause 1 here. `reserved`: declared before its module exists; its task
   * adds the module, the loader and the mount when it lands (clause 4).
   */
  readonly status: "deferred" | "reserved";
  /** When it loads. `null` while reserved: its task chooses. */
  readonly trigger: DeferredTrigger | null;
  /**
   * For `trigger: "interaction"`: the selector of the control whose first interaction loads it
   * (clause 1: "the first interaction with its control"). `null` otherwise.
   */
  readonly control: string | null;
  /** What it is and which clause names it. */
  readonly what: string;
  /** The task that owns the island's module. */
  readonly task: string;
  /** The island's module, repo-relative: its chunk is the one that waits. `null` while reserved. */
  readonly module: string | null;
  /**
   * The module the loader `import()`s: the entry of the lazy chunk that carries `module`. The
   * module itself, or `./lazyIslands.ts`, the design system's one lazy chunk.
   */
  readonly chunk: string | null;
  /** The `"use client"` file holding the `import()` of `chunk`. */
  readonly loader: string | null;
  /** The server component that renders `<AfterPaint island={id}>` around the loader. */
  readonly mountedBy: string | null;
  /**
   * The element `mountedBy` renders inside `<AfterPaint>`: the loader, or the server component
   * that renders it. It is rendered nowhere else.
   */
  readonly mounts: string | null;
  /**
   * A string literal written in `module` and in no other client module under `src/`: the e2e
   * finds the island's chunk by it. The popup's is an attribute it already renders and the
   * motions' the Menu selector their `Esc` closes (no byte added to either page-load chunk); the
   * interaction islands' is their `performance.mark()` name.
   */
  readonly marker: string;
}

export const DEFERRED_ISLANDS: readonly DeferredIsland[] = [
  {
    id: "motions",
    status: "deferred",
    trigger: "paint",
    control: null,
    what: "the motions (spec 004 §14 A23 clause 11, AC-44) and, inside the same module, the header and phone Menu enhancement: Esc closes the Menu (§14 A24 clause 3, AC-47), the header basket count (spec 010 §14 A-founder-2026-10-22 D10, AC-71), the country chooser's history replace (§14 A-founder-2026-10-24a item 3, AC-79), the remembered country's price and link fill and URL rule (item 3, AC-80, AC-81; TASK-391), the header panels' hover intent, Esc and click-outside with the selector's remembered label (item 5, AC-93, AC-101; TASK-384), and the delivery countdown (item 10, AC-110; TASK-393)",
    task: "TASK-194",
    module: "src/modules/ui/motion/MotionIsland.tsx",
    chunk: "src/modules/ui/motion/MotionIsland.tsx",
    loader: "src/modules/ui/deferred/MotionLoader.tsx",
    mountedBy: "src/modules/ui/layout/SiteHeader.tsx",
    mounts: "MotionLoader",
    marker: "details[data-fo-menu][open]",
  },
  {
    id: "language-popup",
    status: "deferred",
    trigger: "paint",
    control: null,
    what: "the first-visit language popup (spec 003 §14 A14 as amended by A16)",
    task: "TASK-119",
    module: "src/modules/i18n/ui/LanguagePopupIsland.tsx",
    chunk: "src/modules/i18n/ui/LanguagePopupIsland.tsx",
    loader: "src/modules/i18n/ui/LanguagePopupLoader.tsx",
    mountedBy: "src/app/[locale]/layout.tsx",
    mounts: "LanguagePopup",
    marker: "data-fo-language-popup",
  },
  {
    id: "home-sentence",
    status: "deferred",
    trigger: "interaction",
    control: "#send",
    what: "the home sentence's possessive (spec 004 §14 A21 clause 4): off the first screen's paint path",
    task: "TASK-177",
    module: "src/modules/ui/home/SentenceIsland.tsx",
    chunk: "src/modules/ui/deferred/lazyIslands.ts",
    loader: "src/modules/ui/deferred/InteractionLoaders.tsx",
    mountedBy: "src/modules/ui/home/SentencePicker.tsx",
    mounts: "SentenceLoader",
    marker: "fo:deferred:home-sentence",
  },
  {
    id: "listing-sort",
    status: "deferred",
    trigger: "paint",
    control: null,
    what: "the country listings' sort select, applied on change with the client router (spec 043 §14 A-founder-2026-10-22 item 3, revised 2026-10-24): off the first screen's paint path, and present before a visitor reaches the select",
    task: "TASK-289",
    module: "src/modules/ui/shop/SortIsland.tsx",
    chunk: "src/modules/ui/shop/SortIsland.tsx",
    loader: "src/modules/ui/shop/SortLoader.tsx",
    mountedBy: "src/modules/ui/shop/ListingToolbar.tsx",
    mounts: "SortLoader",
    marker: "fo:deferred:listing-sort",
  },
  {
    id: "search-suggest",
    status: "deferred",
    trigger: "paint",
    control: null,
    what: "the header field's suggestions (spec 045 §14 A-founder-2026-11-08a item 3, AC-44): the APG combobox over the server's GET form, loaded after the LCP paint (on idle, first focus or first input), at most 4,096 B Brotli",
    task: "TASK-520",
    module: "src/modules/ui/search/SearchSuggest.tsx",
    chunk: "src/modules/ui/search/SearchSuggest.tsx",
    loader: "src/modules/ui/search/SearchSuggestLoader.tsx",
    mountedBy: "src/modules/ui/layout/HeaderSearch.tsx",
    mounts: "SearchSuggestLoader",
    marker: "fo:deferred:search-suggest",
  },
  {
    id: "saved-offer-note",
    status: "deferred",
    trigger: "paint",
    control: null,
    what: 'the saved-offer note (spec 050 §5.3 "Public pages", §5.4, AC-11): shown after the LCP paint while `fo_ref_n` is set, no request, fixed so it shifts nothing, at most 512 B Brotli',
    task: "TASK-486",
    module: "src/modules/referrals/ui/SavedOfferNoteIsland.tsx",
    chunk: "src/modules/referrals/ui/SavedOfferNoteIsland.tsx",
    loader: "src/modules/referrals/ui/SavedOfferNoteLoader.tsx",
    mountedBy: "src/app/[locale]/layout.tsx",
    mounts: "SavedOfferNote",
    marker: "data-fo-saved-offer-note",
  },
];

/**
 * Every other `"use client"` module under `src/`, with the reason it is not in the set. A new
 * client module must be added either to `DEFERRED_ISLANDS` or here, or
 * `tests/unit/deferred-set.test.tsx` fails: clause 2's "every other island that is not on the
 * first screen's paint path" is a list a reviewer can read, not a search.
 */
export const NOT_DEFERRED: Readonly<Record<string, string>> = {
  "src/modules/ui/deferred/AfterPaint.tsx":
    "the mechanism itself: it must run at hydration to start the wait",
  "src/modules/ui/deferred/FooterFaceRelease.tsx":
    "renders nothing and fetches nothing: its effect at hydration releases the footer sign-off's italic face, which is what keeps that face out of the first paint (TASK-429)",
  "src/app/global-error.tsx":
    "the root error boundary: the framework attaches it to every document (clause 1's runtime)",
  "src/app/[locale]/error.tsx":
    "the localised error boundary: the framework attaches it to every localised document (clause 1's runtime)",
  "src/app/[locale]/boom/BoomIsland.tsx":
    "the AC-26 test route's throw: not a page a visitor reaches",
  "src/app/(dev)/dev/components/CheckoutErrorDemo.tsx":
    "the /dev gallery: not a public page",
  "src/modules/ui/consent/ConsentGallery.tsx":
    "the /dev gallery: not a public page",
  "src/modules/ui/consent/ConsentBannerLoader.tsx":
    "the consent banner: clause 2 keeps it out of the set (escalate if it races, never delay it)",
  "src/modules/ui/consent/ConsentBannerIsland.tsx":
    "the consent banner: clause 2 keeps it out of the set",
  "src/modules/ui/consent/ConsentBannerView.tsx":
    "the consent banner's view, inside its island's chunk: clause 2",
  "src/modules/ui/consent/ConsentSettingsPanel.tsx":
    "the consent settings panel, loaded by the banner on demand: clause 2",
  "src/modules/ui/checkout/BlurValidation.tsx":
    "a checkout island: mounted on no public page yet (spec 010; only /dev); clause 4 applies when a checkout page mounts it",
  "src/modules/ui/checkout/CardCounter.tsx":
    "a checkout island: mounted on no public page yet (spec 010; only /dev); clause 4 applies when a checkout page mounts it",
  "src/modules/ui/checkout/FocusOnMount.tsx":
    "a checkout island: mounted on no public page yet (spec 010; only /dev); clause 4 applies when a checkout page mounts it",
  "src/modules/ui/checkout/PlaceOrderButton.tsx":
    "a checkout island: mounted on no public page yet (spec 010; only /dev); clause 4 applies when a checkout page mounts it",
  "src/app/[locale]/(track)/track/[token]/ShareTile.tsx":
    "the tracking page's share and copy tile (spec 018 §5.3, its one island): mounted on /{locale}/track/{token} only, a no-store page that is never indexed and is outside the audited set, and it acts only on the buyer's own press",
  "src/modules/referrals/ui/ShareActions.tsx":
    "the referral share block's Copy and Share buttons (spec 050 §5.4, TASK-486): mounted on the no-store confirmation and account pages only, never indexed and outside the audited set, and it acts only on the buyer's own press",
  "src/modules/ui/basket/BasketRefresh.tsx":
    "the basket page's focus and count refresh after a Remove (spec 010 AC-79): mounted on /{locale}/basket only, a no-store page that is never indexed and is outside the audited set, and it acts only after the buyer's own Remove",
  "src/modules/ui/admin/AdminConfirmSwitch.tsx":
    "the flags page's typed-key confirm switch (TASK-220): admin only, not a public page, no LCP budget",
  "src/modules/ui/admin/OrderQueuePoll.tsx":
    "the order queue's arrival poll (TASK-222): admin only, not a public page, no LCP budget",
  "src/modules/ui/admin/AdminActionDialog.tsx":
    "the order page's action dialogs (TASK-358): admin only, not a public page, no LCP budget",
  "src/modules/ui/admin/AdminCancelForm.tsx":
    "the order page's cancel form (TASK-358): admin only, not a public page, no LCP budget",
  "src/modules/ui/admin/AdminPendingSubmit.tsx":
    "the order page's pending submit button (TASK-358): admin only, not a public page, no LCP budget",
  "src/modules/ui/admin/AdminActionsSheet.tsx":
    "the order page's phone Actions bar and sheet (TASK-361): admin only, not a public page, no LCP budget",
  "src/app/admin/(signed-in)/orders/[id]/refund-form.tsx":
    "the order page's refund dialog form (TASK-361): admin only, not a public page, no LCP budget",
  // Listed by TASK-522: client modules merged without a row here.
  "src/app/admin/(signed-in)/discounts/discount-form.tsx":
    "the discount form's live cost preview (TASK-445): admin only, not a public page, no LCP budget",
  "src/modules/ui/admin/AdminSelectionSummary.tsx":
    "the payout pages' selection total (TASK-367): admin only, not a public page, no LCP budget",
  "src/modules/ui/admin/RiskDecisionForm.tsx":
    "the risk review queue's decision form (TASK-494): admin only, not a public page, no LCP budget",
  "src/modules/ui/admin/MediaUploadForm.tsx":
    "the photo upload's progress island (TASK-299): admin only, not a public page, no LCP budget",
  "src/app/[locale]/(account)/account/details/DetailsForm.tsx":
    "the account details form (TASK-352): an unindexed, no-store account page, on no audited URL",
  "src/modules/partners/ui/apply/ApplyForm.tsx":
    "the florist application form (TASK-213): an unindexed page, on no audited URL",
  "src/modules/partners/ui/inbox/InboxRefresh.tsx":
    "the florist inbox's refresh (TASK-214): under FLORIST_BASE_PATH, not a public page, no LCP budget",
  "src/modules/ui/checkout/payment/PaymentPanel.tsx":
    "the pay step's card panel (TASK-262): an unindexed, no-store checkout step, on no audited URL",
  "src/modules/ui/checkout/payment/PaymentErrorNotice.tsx":
    "the pay step's decline notice (TASK-262): an unindexed, no-store checkout step, on no audited URL",
  // Listed by TASK-522 (part 5): client modules merged without a row here.
  "src/app/admin/(signed-in)/blog/editor-form.tsx":
    "the blog editor form (TASK-322): admin only, not a public page, no LCP budget",
  "src/modules/ui/admin/AdminRefresh.tsx":
    "the alerts pages' refresh (TASK-490): admin only, not a public page, no LCP budget",
  "src/modules/ui/admin/CopyField.tsx":
    "the feeds pages' copy field (TASK-455): admin only, not a public page, no LCP budget",
  "src/modules/ui/admin/ImportPhotoDrop.tsx":
    "the bulk upload's photo drop (TASK-320): admin only, not a public page, no LCP budget",
  "src/modules/partners/ui/portal/DayEditForm.tsx":
    "the florist's day edit form (TASK-498): under FLORIST_BASE_PATH, not a public page, no LCP budget",
  "src/modules/ui/checkout/payment/ExpressCheckoutPanel.tsx":
    "the pay step's express wallets (TASK-422): an unindexed, no-store checkout step, on no audited URL",
  "src/modules/ui/checkout/payment/HostedPaymentPanel.tsx":
    "the pay step's hosted payment panel (TASK-502): an unindexed, no-store checkout step, on no audited URL",
  "src/modules/business/ui/BusinessForm.tsx":
    "the business enquiry form (TASK-479): on no audited URL (tests/fixtures/seo/lighthouse-urls.json); clause 4's new row is the orchestrator's when the page joins the set",
  "src/modules/catalog/ui/PlanBuyForm.tsx":
    "the plan page's buy form (TASK-482): on no audited URL (tests/fixtures/seo/lighthouse-urls.json); clause 4's new row is the orchestrator's when the page joins the set",
  "src/modules/ui/product/CardMessageField.tsx":
    "the product page's card field: on no audited URL, and its buy section belongs to PR 239 (TASK-228); clause 4's new row is the orchestrator's",
};
