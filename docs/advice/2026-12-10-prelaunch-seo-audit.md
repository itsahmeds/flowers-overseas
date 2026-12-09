# Pre-launch SEO audit, 2026-12-10

VERDICT: FAIL (check 2, index-state consistency: Poland is `status: live` but no shop, category or product URL can become indexable). Per `.claude/agents/seo-auditor.md`, a FAIL on check 2 blocks `/launch`.

## How it was run, and what it could not see

- **Staging was not crawlable.** `staging.flowersoverseas.com` resolves only through public DNS from this machine (pinned to 172.67.149.127). `/api/health` answers 200 with commit `99d38d2a8` = `origin/main`, `appEnv: staging`. Every other path, `/robots.txt` and `/sitemap.xml` included, answers **401** (`www-authenticate: Basic`, spec 040 AC-25) with `x-robots-tag: noindex`. No credential was provided, so no page HTML, status code or internal link on staging was fetched.
- **Fallback, as instructed: code and generators at `99d38d2a8`.** Sources: the committed sitemap fixtures (`tests/fixtures/seo/sitemap/*`, generated from the real builders on a production descriptor, i.e. "a preview of the flip"), the hreflang and schema fixtures, `pnpm seo:validate` (11 sitemap, 5 hreflang, 21 schema fixtures: all ok), `node scripts/i18n-check.ts --summary`, the indexability engine, the route metadata, the content files and the review ledger.
- **Not verified, and owed before the flip:** "every sitemap URL returns 200", the one-pass internal-link crawl, rendered HTML per page type and Lighthouse. The last full crawl (`docs/audits/qa-2026-12-08.md`, at `fa4701949`) found no broken internal link across 3,510 URLs, but 120 commits have landed since (header and footer among them). CI's `lighthouse` and `build` jobs were **skipped** on every recent `main` run, and `e2e` was red on the recent PR runs, so CI holds no current CWV or crawl evidence either. Re-run this audit against staging with the basic-auth credential, or against a local `next start` with `APP_ENV=production` and `NEXT_PUBLIC_SITE_URL=https://flowersoverseas.com` inside the build slot.
- Production was not audited (437 commits behind).

## What the flip would index today (from the generator preview)

| Locale | In sitemap | Breakdown |
|---|---|---|
| `en` | 48 | 1 destinations hub, 1 `how-orders-work`, 7 corridors (guide state), 16 category hubs, 22 occasion hubs + occasions index |
| `en-gb` | 48 | the same set |
| `de` | 0 | locale not indexable (270 URLs `noindex`) |
| `pl` | 0 | locale not indexable (270 URLs `noindex`) |

Not in the set: both locale homes, every trust page except `how-orders-work`, every legal page, every country shop, category, occasion and product page, and every blog post. hreflang in the sitemap is reciprocal, self-referencing, carries `x-default` → `/en/…`, and every alternate is itself in the sitemap (checked over all 96 rows). No `noindex` URL is in any child. Corridor copy is unique: the highest pairwise 3-shingle overlap is 8.6 % (en-gb DE/IT), each corridor has 10 or 11 FAQs, and no corridor names another country.

## Findings, most severe first

Counts: **2 critical, 4 high, 6 medium, 10 low.**

### Critical

**C1. Poland can never become `live`, so the money pages cannot be indexed.**
- URL: `/en/poland/flowers` and the other 31 `/en/poland/*` listing URLs, every `/en/poland/product/*`, the same in `en-gb`; `/en/send-flowers-to/poland`.
- Evidence: `corridorState()` is `live` only when four terms hold, one of them `liveContent: corridorContentView(iso2, content, "live") !== undefined` (`src/modules/geo/corridor.ts:196`). `content/corridors/en/` and `en-gb/` hold only `*-guide.md`; no `pl-live.md` exists. The shop and product gates read that state (`src/modules/catalog/listing.ts:1272`, `product.ts:1093`), and the Offer gate requires it too (`productSchema.ts`, `productOfferGateOpen`). `tests/fixtures/seo/sitemap/noindex.json` lists all 32 `/en/poland/*` listing URLs, and no `products-*.xml` is generated. TASK-142 ("Live corridor corpus … `pl-live.md`") is `blocked`. Even with an active florist in the production database, the flip indexes guides and hubs only, and no `Product`/`Offer` schema is emitted anywhere.
- Breaks: `plan/02` §5.1 (`live` country: page "exists, indexable, in sitemap, full shop links"), §4.1 (shop, category and product rows "yes if `live`"), §9 (Offer on live product pages); spec 007 AC-18 (live half).
- Fix: write and approve `content/corridors/en/pl-live.md` and its `en-gb` file together with PL's `operations` block (TASK-142 + TASK-124), and confirm an active partner before the flip.

**C2. English indexability is four strings from collapsing site-wide.**
- URL: every URL on the site.
- Evidence: `node scripts/i18n-check.ts --summary`: `en` 37 of 822 counted keys unreviewed (4.5 %), `en-gb` 38 of 822 (4.6 %), threshold 5 % (41 keys) in `src/modules/i18n/review.ts:86`. `isLocaleIndexable()` (`review.ts:244`) fails above it. If `en` crosses, `alternatesFor()` returns `[]` for **every** page, because the x-default locale is no longer indexable (`src/modules/i18n/alternates.ts`, the `xDefault === undefined` branch). Every `en` page also turns `noindex`, and `en-gb` loses its hreflang with it. Four unapproved English strings in any feature PR would de-index the site silently. `i18n:check` does not fail on this, because it skips source-language locales in its "shown above threshold" rule (`scripts/i18n-check.ts`, `primaryLanguage === sourceLanguage → continue`).
- Breaks: `plan/03` §6.4 (the gate is meant to hold back unreviewed translations, not the source language), `plan/02` §8 (hreflang on every indexable page).
- Fix: approve the 37 and 38 pending `en`/`en-gb` strings before the flip, and make `i18n:check` (or `seo:validate`) fail when `en` or `en-gb` is within 2 percentage points of the threshold.

### High

**H1. `de` and `pl` contribute zero indexable pages.**
- URL: all `/de/*` and `/pl/*` (540 URLs in `noindex.json`); `/de/blumen-verschicken/polen` and `/pl/wyslij-kwiaty/polska` do not exist.
- Evidence: `i18n:check --summary` shows `de` and `pl` 822/822 unreviewed (100 %). `src/config/locales.data.ts:213, 249` has `shown: false` ("Hidden until a reviewed translation exists", founder ruling D1 A). The sitemap index lists only `en` and `en-gb`, and no hreflang cluster carries `de`/`pl`.
- Breaks: `plan/02` §3 recommendation ("four prefixes at launch: `en`, `en-gb`, `de`, `pl`"), §16 Phase 1 KPI "kwiaty do Polski z Anglii (pl)", §13 PL (diaspora searches in Polish).
- Fix: commission native review of the `pl` catalogue and the PL corridor first. Until then, record an ADR or decision that launch is `en`/`en-gb` only and amend the plan/02 §16 KPI.

**H2. The locale homes are `noindex,nofollow`, outside the sitemap and without hreflang.**
- URL: `/en`, `/en-gb`.
- Evidence: `src/app/[locale]/layout.tsx:109` sets `robots: "noindex,nofollow"` as the segment default. `src/app/[locale]/page.tsx:108` overrides only the canonical (no robots, no `alternates.languages`). `src/modules/seo/sitemap/statics.ts` documents that `localeHome` joins `static.xml` only at TASK-096, which is `todo`. The home's `nofollow` also stops crawl from the strongest page.
- Breaks: `plan/02` §4.1 (Home indexable), §8 (hreflang in `<head>` and sitemap on every indexable page), §11 (crawl from locale home).
- Fix: ship TASK-096's home wiring (`pageIndexability({pageType:"localeHome"})`, `alternatesFor({pageType:"home"})`, `localeHome` in the static registry) in the flip release, and assert `index,follow` on `/en`.

**H3. Help/FAQ and every trust page will stay `noindex` at the flip.**
- URL: `/en/help`, `/en/how-it-works`, `/en/guarantee`, `/en/about`, `/en/delivery`, `/en/for-florists`, and the same six in `en-gb`.
- Evidence: all twelve are in `noindex.json`. The review ledger `src/modules/i18n/file-review.generated.json` holds `info_page_file` approvals for only two files: `content/pages/en/how-orders-work.md` and `content/pages/en/business.md`. So `/en/about`, the one page besides the home that carries `Organization` ("Flowers Overseas LLC"), is never indexed, and the help page's `FAQPage` never reaches the index.
- Breaks: `plan/02` §4.1 ("How it works, about, guarantee, contact, FAQ, reviews: yes"), §9 (`Organization` on home/about).
- Fix: have the founder record approvals for the six `content/pages/en/*.md` files (en-gb extends them) after the pre-launch copy in M4 is rewritten.

**H4. Terms, privacy and imprint return 404 in every locale; the remaining legal pages are `noindex`.**
- URL: `/en/legal/terms`, `/en/legal/privacy`, the imprint, `/de/impressum` and their `en-gb`/`pl` equivalents. `/en/legal/cookies` and `/en/legal/cancellation` are `noindex`.
- Evidence: `infoPageExists()` refuses `requiresRegistration` pages unless `isTraderIdentityComplete()` (`src/config/company.ts:307`: `registered && supportEmail !== undefined`). `COMPANY` has no `supportEmail`. TASK-532's PR records "the pages stay hidden on the committed identity". Cookies and cancellation are `noindex` because `lawyerReviewed: false` (`src/modules/content/legal.ts:456`).
- Breaks: `plan/02` §4.1 (Legal indexable), §13 DE (`/de/impressum` site-wide), and CLAUDE.md priority 3 (compliance by design). A shop with no terms or privacy notice is also a trust and quality signal problem.
- Fix: the founder adds `supportEmail` to `src/config/company.ts` so the three pages route, then gets lawyer sign-off to lift `noindex`.

### Medium

**M1. Nine orphaned, duplicate-intent category hubs per English locale are in the sitemap.**
- URL: `/en/flowers/{birthday,anniversary,romantic,congratulations,new-baby,get-well,sympathy,thank-you,just-because}-flowers` and the same in `en-gb` (18 URLs, in `en-categories.xml` and `en-gb-categories.xml`).
- Evidence: `tests/support/shop-crawl-targets.ts` `EXCLUDED` waives them because they have no inbound link ("The other ten, occasion-kind category hubs, still have no inbound edge"). Each duplicates an occasion hub: `/en/flowers/birthday-flowers` "Birthday flowers delivered across Europe" vs `/en/occasions/birthday` "Birthday flower delivery across Europe" (`seed/data/copy/en/categories.json`, `occasions.json`). Sympathy has three indexable URLs (`sympathy-flowers`, `funeral-and-sympathy-flowers`, `/occasions/sympathy`).
- Breaks: `plan/02` §11 (crawl depth ≤3), §6 (the occasion hub "is the landing page for generic '{occasion} flowers' queries"), and TASK-096's carry-forward "Do not index them until … `EXCLUDED` no longer lists `categoryHub`".
- Fix: give occasion-kind category hubs `noindex,follow` and drop them from `categories.xml` (or 301 them to the occasion hub).

**M2. Core Web Vitals: script budget headroom is 372 bytes, and there is no current Lighthouse evidence.**
- URL: `/en`, `/en/send-flowers-to`, `/en/send-flowers-to/poland`, `/en/poland/flowers`.
- Evidence: TASK-566 `## Result` (local build in the slot, load 7.8 to 11.4): every one of the four measures **130,700 B** Brotli script against the 131,072 B budget. `lighthouserc.json` notes that GA4 adds about 30 to 35 KB and "does not fit". `plan/01` §7 budgets ≤120 KB gzipped and allows GA4 as the one third party. CI's `lighthouse` job was skipped on every recent `main` run.
- Breaks: `plan/01` §7, `plan/02` §14.
- Fix: run the Lighthouse job on the release SHA before the flip, and decide the GA4 budget (consent-gated lazy load after interaction) before `NEXT_PUBLIC_GA4_MEASUREMENT_ID` is set.

**M3. The `en` corridor titles miss the head query and the title pattern.**
- URL: `/en/send-flowers-to/{germany,spain,france,italy,netherlands,romania}`.
- Evidence: `content/corridors/en/de-guide.md` `seoTitle: "Flowers in Germany: customs, dates and honest limits"`. Similar for ES "Flowers in Spain: Sant Jordi, saints days and heat", FR, IT, NL and RO. Titles are used verbatim, with no brand (`src/app/[locale]/[segment]/[child]/page.tsx:184`). The `en-gb` titles ("Sending flowers to Germany from the UK: a guide") are closer.
- Breaks: `plan/02` §5.3 (title pattern `Send flowers to Poland · Same-day local florist | Flowers Overseas`, ≤60 chars).
- Fix: retitle the six `en` guides "Send flowers to {Country}: …" within 60 characters before the flip (TASK-096's "head copy before the flip" carry-forward).

**M4. Copy on to-be-indexed pages says the shop is closed.**
- URL: `/en/send-flowers-to/poland` and `/en-gb/…/poland` (FAQ, inside `FAQPage` JSON-LD), `/en/help`, `/en/about`, `/en/delivery`.
- Evidence: `content/corridors/en/pl-guide.md:38` "Not yet. Ordering for Poland is not open." `content/pages/en/help.md:10` "Can I order now? Not yet." `about.md:15` "We are not taking orders yet." `delivery.md:16` "We are not taking payments yet."
- Breaks: `plan/02` §9 / §15 (structured data and snippets must match the page and the truth).
- Fix: rewrite these lines in the release that opens Poland (the corridor half is C1's `pl-live.md`).

**M5. The Product/Offer builder lacks fields that plan/02 §9 and Google merchant listings ask for.**
- URL: every live PDP once C1 is fixed, e.g. `/en/poland/product/amber-hour`.
- Evidence: `src/modules/seo/schema/productOffer.ts` emits no `description` or `brand`, no `shippingDetails.shippingDestination` (`DefinedRegion`), no `handlingTime`/`transitTime`, and no `MerchantReturnPolicy.applicableCountry` or `merchantReturnLink`. `cutoffTime` is `"14:00"` with no UTC offset (`tests/fixtures/seo/schema/pdp-live.json`). Price equality itself is sound: the Offer is withheld when it differs from the buy-box price.
- Breaks: `plan/02` §9 Product row.
- Fix: extend `productOffer()` with those fields from the same `ProductView`, and add a fixture.

**M6. An indexable page is missing from every sitemap.**
- URL: `/en/corporate-flowers`, `/en-gb/corporate-flowers`.
- Evidence: `content/pages/en/business.md` is approved in the review ledger (2026-12-08). `business` is `byRule` (`src/modules/seo/indexability.ts`) and uses the info-page metadata (`business-route.tsx:52`), but `STATIC_SITEMAP_ENTRY_BUILDERS` in `statics.ts` has no `business` entry, and the URL is in neither the sitemap nor `noindex.json`. `reviewsPage` and `review-policy` have the same registry gap.
- Breaks: `plan/02` §10 (sitemap carries every indexable URL), §8 (hreflang in the sitemap).
- Fix: add `business: infoPageEntry("business")` (and the reviews pair) to the static registry.

### Low

**L1. The category hub breadcrumb has a non-final crumb with no URL.** `tests/fixtures/seo/schema/listing-category-hub.json`: position 2 "Flowers" has no `item`. `breadcrumbList.ts:86` drops `item` whenever `href` is undefined. Google requires `item` on every crumb except the last. Breaks `plan/02` §9 "BreadcrumbList". Fix: link the crumb to a real page or leave it out of the JSON-LD.

**L2. The indexable hubs' product links lead only to robots-blocked chooser URLs.** The same fixture's `ItemList` URLs are `/en/choose-country/product/*`. `/{locale}/choose-country` is in `DISALLOWED_PATHS` (`src/modules/seo/robots.ts`), and the card links are `rel="nofollow"` (`link-rel.ts`). The 39 English hubs per locale pass no crawl to products. Breaks `plan/02` §11. Fix: once PL is live, link hub cards to the live country's PDP, or omit `url` in `ItemList`.

**L3. The noindex header still keys on `APP_ENV`.** `src/lib/robots-headers.ts` keys on the environment, not `isIndexingEnvironment()`: TASK-096 carry-forward (2) is unapplied. Production on the public `…up.railway.app` domain (runbook step 4) would serve `index` pages with no header. The apex canonical mitigates this. Fix: key the header on `isIndexingEnvironment()`, and remove the Railway public domain or 301 it by host.

**L4. Three robots patterns miss or overreach.** `/*/account/` and `/*/track/` do not match `/en/account` or `/en/track` (no trailing slash), and `/*?*sort=` also matches `?resort=`. The pages are `noindex` anyway. Breaks `plan/02` §7 ("noindex header + robots disallow"). Fix: `/*/account`, `/*/track`, `/*?sort=` plus `/*&sort=`.

**L5. The `en-gb` hubs inherit `en` copy verbatim.** `seed/data/copy/en-gb/categories.json` and `occasions.json` hold one row each, so 22 of 23 category and 31 of 32 occasion descriptions are the `en` text. Each pair differs by currency only, so Google may fold `en-gb` into `en` despite hreflang. Fix: add UK-specific intro lines on the top hubs (Mothering Sunday, Valentine's, birthday).

**L6. `Organization` and `WebSite` differ from plan/02 §9.** `Organization` has no `contactPoint`, although the phone is public in `company.ts` (the builder header forbids it), and `WebSite` has no `SearchAction`. `name` "Flowers Overseas" and `legalName` "Flowers Overseas LLC" are correct. Fix: add `contactPoint` (telephone, `contactType: customer support`), and amend plan/02 §9 to drop `SearchAction`, which Google retired in 2024.

**L7. Unearned claims in indexable copy.** `content/corridors/en/de-guide.md` intro: "Germany is the destination our English-speaking customers ask us about more than any other". The `en` birthday occasion hub: "Birthdays are the occasion we are asked for most". No order has been placed yet. This is an E-E-A-T and honesty problem (CLAUDE.md honesty gates). Fix: rewrite both as statements of fact.

**L8. The plan page emits no hreflang.** `src/app/[locale]/plan-route.tsx` emits a canonical but no `alternates.languages`. It is hard-coded `reviewed: false` today, so this is latent. Breaks `plan/02` §8. Fix: pass `alternatesFor()` when the page becomes indexable.

**L9. Uppercase URL variants return 404, not 301.** Spec 007 AC-5 chose 404. Trailing slash correctly 308s (`tests/e2e/corridor.spec.ts:123`). This differs from `plan/02` §7 ("301 at the edge to canonical form"). Fix: record the deviation in plan/02 §7, or add a lowercase 301 at Cloudflare.

**L10. `<lastmod>` is uninformative.** 94 of 96 sitemap rows carry `2026-12-09`, the newest catalogue approval, while the corridor files say `updatedAt: 2026-10-14`. Any string approval bumps every row. This follows spec 007's rule but trains Google to ignore `lastmod`. Breaks the intent of `plan/02` §10. Fix: count only the message keys the page renders, or drop the catalogue term for corridors and hubs.

## Checks that passed (code and generators)

- robots: `Disallow: /` everywhere except production on the apex. At the flip, `Allow: /` plus the disallow list and one `Sitemap:` line for `/sitemap.xml`. Facets are not blocked, so their `noindex` is seen.
- Canonicals: one builder, lowercase, no trailing slash, parameters stripped, `?page=N` self-canonical, cross-locale refused (`src/modules/seo/canonical.ts`). Facets are `noindex,follow` through the `unparameterised` term.
- hreflang: one generator for `<head>` and sitemap. Reciprocal and complete by construction, `x-default` → `/en`. `en-150` is withheld on purpose (UN M.49 is unsupported). Hidden locales emit nothing.
- Product schema price: the Offer is emitted only when it equals the buy-box price (`productSchema.ts`), and shipping is 0 in the same currency.
- No `LocalBusiness`, no geo or IP redirect (`fo/no-geo-redirect` lint), demo-country shop pages `noindex,follow` and outside the sitemap.
- Corridors: unique copy, 10 or 11 FAQs, titles ≤60, no other country named.

## Diff against the previous audit (`docs/audits/qa-2026-12-08.md`)

- Fixed: QA-18 and QA-19 (per-country PDP titles and distinct descriptions, `src/app/[locale]/product-route.tsx:126-165`, TASK-536), QA-20 (TASK-536), QA-07 hub overflow (TASK-533), QA-08 (TASK-532).
- Still open: QA-06 (terms, privacy and imprint 404, now H4: by data, waiting on `supportEmail`). QA-11 to QA-15 (English on `de`/`pl`, TASK-535 `blocked`) are invisible to search only because `de`/`pl` are hidden (H1).
- New in this audit: C1, C2, H2, H3, M1 to M6, L1 to L10.

## Top 5 actions by ranking impact

1. Land `pl-live.md` (en, en-gb) with PL operations and an active partner, so the Poland shop, categories and PDPs become indexable with Offer schema (C1).
2. Approve the pending English strings and gate `en`/`en-gb` well below the 5 % line, so one PR cannot de-index the site (C2).
3. Ship TASK-096's home wiring: `/en` and `/en-gb` `index,follow`, in `static.xml`, with hreflang (H2).
4. Approve the six trust pages (help/FAQ, how it works, guarantee, about, delivery, for florists) after removing the "not open yet" lines (H3, M4).
5. Decide `de`/`pl`: native review of `pl` first (diaspora KPI), or a recorded en/en-gb-only launch with the plan's KPIs amended (H1).
