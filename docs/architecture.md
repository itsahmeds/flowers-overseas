# Architecture

One deployable Next.js app, one Postgres, one object store, one queue. This document is the short,
current version of `plan/01-architecture.md`: the system as it is wired today, the module map with
its owning spec, and the decisions spec 001 deliberately deferred. The plan holds the reasoning,
the ADRs hold the decisions (`docs/adr/`), and this file holds what is true in the repository.

Spec 001 §2 "Documentation and ledger" owns this file; `plan/12` §9 makes it a deliverable of
**"spec 001, then any spec adding a module"**.

## 1. System overview

`plan/01` §1 as a diagram, with the stack of ADR-0015 and ADR-0018. Everything inside the app box
is this repository; everything outside it is an actor or a processor. Nothing here is deployed twice: previews, staging and production are
the same code with different environment variables.

```mermaid
flowchart TB
    buyer["Buyer — mobile 70%+"]
    bot["Googlebot"]
    florist["Florist partner — Phase 1 email/WhatsApp, Phase 2 portal"]
    admin_user["Founder / admin"]

    subgraph app ["Railway Amsterdam behind Cloudflare — Next.js App Router (Vercel Hobby: cold fallback only)"]
        direction TB
        edge["Edge cache: HTML for indexable pages, images"]
        pages["Public pages per locale: marketing, shop, occasion, product — SSG + ISR"]
        checkout["Checkout, account, track-order — SSR no-store"]
        adminroutes["Admin and vendor portal — SSR, auth, noindex"]
        api["API routes: health, webhooks, internal cron — signature-verified, idempotent"]
        seofiles["robots.txt, sitemap index and children, feeds"]
    end

    db[("Neon Postgres 16, Frankfurt — data, Auth.js tables, RLS, order_event")]
    storage[("Cloudflare R2, EU jurisdiction — product images, delivery photos")]
    backups[("Cloudflare R2, private — nightly dumps, 30 days")]
    queue[("pg-boss on the same Postgres — jobs, cron, outbox")]
    gha["GitHub Actions — nightly pg_dump and restore check"]
    stripe["Stripe — primary PSP"]
    mollie["Mollie — fallback PSP"]
    resend["Resend — transactional email"]
    sentry["Sentry EU — errors, no PII"]

    buyer --> edge
    bot --> edge
    admin_user --> adminroutes
    edge --> pages
    edge --> checkout
    edge --> seofiles
    pages --> db
    checkout --> db
    adminroutes --> db
    api --> db
    pages --> storage
    gha --> db
    gha --> backups
    checkout --> stripe
    checkout --> mollie
    stripe --> api
    mollie --> api
    api --> queue
    queue --> resend
    resend --> florist
    queue --> florist
    pages --> sentry
    api --> sentry
```

Rules that follow from the picture and are enforced elsewhere in the repo:

- every indexable page is server-rendered HTML at the edge (`plan/01` §3); personalisation is a
  client island, never a reason to SSR an indexable page;
- no IP-based redirect anywhere (ADR-0006, `fo/no-geo-redirect`); locale is in the URL, currency in
  a cookie;
- third-party SDKs live in one adapter per module; order status changes only through
  `orderService.transition` (ADR-0009, `fo/no-direct-order-status-write`);
- all environment access goes through `src/lib/env.ts`; all logging through `src/lib/logger.ts`.

## 2. Repository layout

The same tree `pnpm check-layout` enforces (`scripts/check-layout.ts`, spec 001 AC-3). The manifest
in that script is the machine-readable copy of this list; `tests/unit/architecture-doc.test.ts`
fails if the two disagree.

```
src/app/                  routes only, thin: a pass-through root layout plus one document per
                          leaf — [locale]/ owns every localised URL, not-found.tsx owns the
                          404 (see below) — plus api/; `/` is one 308 to `/en` in
                          next.config.ts (src/lib/root-redirect.ts), with no document
src/modules/<module>/     one directory per module below, public barrel in index.ts
src/lib/                  env (zod), logger, health, sentry, cache adapter; db client from spec 002
src/jobs/                 pg-boss job definitions and cron schedule
src/emails/               React Email templates, localised
src/config/               locales.ts, locales.data.ts, currencies.ts, address-formats.ts,
                          cookies.ts, countries.ts, site-links.ts, occasions.ts, mega-menu.ts,
                          company.ts, payment-methods.ts
                          (spec 003/004; zod-validated at module load, no database — `pnpm
                          check:no-db`. `locales.data.ts` is the authored locale rows as plain
                          constants and imports nothing, so the 500 document can read a locale
                          without pulling zod into every page's client chunk — TASK-046;
                          `cookies.ts` is the cookie register, and
                          `docs/compliance/cookie-register.md` derives its table from it via
                          `pnpm cookies:check` — TASK-050; countries.ts, site-links.ts,
                          company.ts are the Phase 0 data registries of spec 004 §2/§5.1 —
                          TASK-047: the seven destinations with `toCountryRow()`, the
                          header/footer link registry behind `isPublished()`, and the company
                          identity behind `registered: false`; mega-menu.ts is the header menu's
                          shape (which taxonomy keys each panel reads, its label keys), spec 004
                          §14 A-founder-2026-10-24a item 5 — TASK-383, replacing the category
                          row's categories.ts;
                          payment-methods.ts is the colophon's method list, every row
                          `available: false` until 013/014 configures a processor, which is how
                          spec 004 §8's third-party-trademark rule is enforced as data —
                          TASK-049);
                          occasions.ts is the homepage occasion registry of spec 004 §13's
                          resolution note — TASK-053: the six tiles with their per-locale slugs
                          behind `published: false` (spec 008 publishes the occasion pages) and
                          the destination's dated occasions with the order-by cutoffs the
                          "Coming up in Poland" strip prints, each cutoff an authored instant and
                          none of them computed; payment-methods-by-country.ts and
                          feature-flags.ts follow in 002/004
src/config/catalogue/     the authored catalogue dataset (spec 005 §2, §13 Q9, ADR-0017 —
                          TASK-061): catalogue/schemas.ts (the closed facet enums of
                          `plan/10` §1.1), catalogue/projections.ts (`toProductRow()` and the
                          eight other projections onto spec 002 §5.1's row shapes, each pinned
                          by a unit test), catalogue/products.data.ts (the 84 SKUs of
                          `plan/10` §2.1), catalogue/tiers.data.ts, catalogue/categories.data.ts,
                          catalogue/occasions.data.ts, catalogue/addons.data.ts. Zod-parsed at
                          module load, no database (`pnpm check:no-db`), server-only — nothing
                          under it is reachable from a client entry point. It is the *single*
                          authored source of catalogue rows: spec 002's seed and spec 006's
                          `seed/data/*.json` are generated projections of it, never a second
                          hand-authored copy. catalogue/prices.data.ts (TASK-062) holds one
                          authored record per destination — currency, the VAT rate on flowers and
                          the standard rate its add-ons carry, the `plan/10` §2.3 bands with
                          their authored tier ladders, the dated Sunday and peak-day surcharge
                          amounts and the six add-on prices — expanded into `country_price` and
                          `addon_country_price` rows in integer minor units, VAT and delivery
                          included, with `active_from`/`active_to` so a price is superseded and
                          never updated; catalogue/fx.data.ts holds one dated ECB euro-reference
                          snapshot with integer `ratePpm`, `FX_BUFFER_BP` and
                          `MAX_FX_AGE_HOURS`. `pnpm catalogue:check` is the gate over the whole
                          dataset and runs as its own CI job
tests/unit/               Vitest, node env
tests/integration/        Vitest against DATABASE_URL (live from spec 002)
tests/contract/           adapter-against-recorded-fixture tests (from Phase 1)
tests/e2e/                Playwright, chromium mobile + desktop
tests/visual/             Playwright screenshots, 0.1% threshold
tests/fixtures/           shared fixtures: occasion dates, currencies, addresses, lint, seo, env
tests/a11y/, tests/dev-os/, tests/msw/   axe run, hook checks, request mocks
db/migrations/            versioned SQL, each with a hand-written `NNNN_name.down.sql` beside it
                          (spec 002 §5.1, §13 Q2 option A — TASK-014). `0001` creates the two
                          roles (`app_owner` owns every object; `app_web` is the runtime role,
                          NOSUPERUSER, no BYPASSRLS, DML only), their grants and the shared
                          `set_updated_at()` trigger function. Every later migration opens with
                          `SET LOCAL ROLE app_owner;`, which `pnpm db:check` enforces along with
                          rollback pairing and the version sequence. The runner is
                          `scripts/db-migrate.ts` (`pnpm db:migrate` / `pnpm db:rollback --to
                          NNNN`) over `DATABASE_URL_UNPOOLED`; `db/migrations/README.md` is the
                          procedure. **`plan/01` §5 says `supabase/migrations/`: that line is
                          superseded by ADR-0015** (Supabase is not in the stack; the database is
                          portable Postgres on Neon), and this document carries the current
                          truth. The plan is not edited
db/schema/                the Drizzle table definitions `pnpm db:generate` generates migrations
                          from and `pnpm db:check` compares against (table-level drift). Empty
                          until spec 002's TASK-015 writes migration `0002`
seed/                     idempotent seed scripts, keyed by natural keys. Owned by spec 006
                          (the dataset, its gate, the differ, the imagery ladder); the tables
                          and `pnpm db:seed`'s upsert plumbing are spec 002's
seed/schema/              the seed dataset's zod schemas and its projections onto spec 002 §5.1's
                          row shapes (spec 006 §2.2, §5.1 — TASK-072): header.ts (the
                          `version`/`source`/`origin` header every data file carries),
                          catalogue.ts (the `Seed*Schema` names over spec 005's authored schemas,
                          the `plan/03` §9 occasion-calendar union, and spec 005's `to*Row()`
                          projections re-exported for one import site), copy.ts (`SeedCopySchema`
                          and the `product_translation` projection), media.ts
                          (`MediaAssetManifestSchema`, `MediaVariantManifestSchema`,
                          `AltManifestSchema` and the four media projections), files.ts (one
                          schema per file in `seed/data/`). No database (`pnpm check:no-db`),
                          server-only, unreachable from any client entry point
seed/data/                the versioned, zod-validated dataset spec 002's importer reads (spec
                          002 §14 A1 (d), spec 006 §13 Q10): taxonomy.json, categories.json (23),
                          occasions.json, products.json (84), product-tiers.json, addons.json —
                          all **generated projections** of `src/config/catalogue/` written by
                          `pnpm seed:project` and asserted byte-equal by
                          `tests/unit/seed-dataset.test.ts`, never hand-edited (ADR-0017) — plus
                          the authored occasion-country.json (the per-destination calendar spec
                          005 does not own), the projected prices/ and addon-prices/ per priced
                          destination (TASK-074), media.json (the asset manifest, TASK-077) and
                          media-variants.json (the derived ladder with a checksum per file,
                          written only by `pnpm media:variants` from the pinned encoder in
                          seed/schema/variants.ts — TASK-078), copy/{locale}/ (TASK-073) and
                          alt/{locale}.json (per-locale alt text keyed by asset id, the
                          `product_media_alt` source; committed with **no rows** until the
                          founder's imagery lands, which is why every asset renders the captioned
                          placeholder today — TASK-079/TASK-080)
seed/media-variants.ts    the deterministic sharp ladder (spec 006 §2.4): EXIF/GPS stripped, the
                          slot's aspect ratio, AVIF+WebP at seven widths plus one OG/email JPEG,
                          one thread pinned so libaom's output cannot vary by machine; `--check`
                          is the CI mode and needs no originals. sharp is a devDependency of this
                          one file and reaches no bundle and no request path
seed/diff.ts              `pnpm seed:diff` — the per-table diff of the dataset against a
                          `SeedTarget` (spec 006 §2.1, AC-11): inserts / updates / unchanged /
                          skipped-real / orphans / conflicts per spec 002 §5.1 table, over rows
                          projected through the same `to*Row()` functions the importer uses
                          (ADR-0017) and keyed on the natural key. seed/target.ts holds the
                          `SeedTarget` interface and `snapshotTarget`; `dbTarget` arrives with
                          the importer (TASK-083) and `pnpm db:seed` prints this same report.
                          Pure, offline, no clock — the report is byte-stable across runs
seed/snapshot/            the committed Phase-0 target: one JSON file per diffed table, written
                          by `pnpm seed:diff --write` and asserted byte-equal by
                          `tests/unit/seed-diff.test.ts`. Deliberately **not** under `seed/data/`:
                          it is what the dataset is compared against, not dataset
seed/check.ts             `pnpm seed:check` — the dataset gate: the nine rule families of spec
                          006 §2.3 and the §11 catalogue-health report (`--report`). Pure over a
                          `SeedTree` value read once; composes `staleProjections()`,
                          `checkCatalogue()` and `seed/copy.ts`'s rules rather than restating
                          them. seed/budgets.ts holds the committed-imagery byte caps (the seed
                          slot vocabulary; `src/modules/ui/media/slots.ts` owns `sizes` and the
                          aspect ratio and carries no byte number) and seed/check-cases.ts the
                          fixture-overlay format the one-per-family cases use. No database, no
                          clock, no network (`pnpm check:no-db`)
messages/                 next-intl catalogues + review manifests (spec 003)
content/i18n/             glossary and style guide per locale, the authority a native reviewer
                          reads (`plan/03` §6.6, spec 003); prose, never imported by code
content/corridors/        the corridor guides (spec 007 §2, TASK-087/088): one human-authored
                          markdown file per {locale}/{iso2}-{state}.md, YAML frontmatter (seo
                          title and description, H1, intro, 8-12 FAQ items, flowers, taboos,
                          relatedIso2, reviewed) over a >= 600-word body. Parsed by
                          `CountryLocaleContentSchema`, gated by `pnpm corridor:check`, read at
                          render only through `src/modules/geo/content/corpus.generated.ts`
                          (`pnpm corridor:index`), so no page bundle carries `node:fs`.
                          `docs/runbooks/corridor-content.md`
content/imagery/          the locked imagery style guide and its review checklist
                          (style-guide.md), one prompt record per asset (prompts/{SKU}.json,
                          hashed into `seed/data/media.json`'s promptHash), and the intake
                          sheets (spec 006 §2.4); read by the seed scripts, never at render
public/media/             the one slot still served from the site's own origin: the home hero's
                          derived variants, 10 files, 315 662 B (spec 006 §14, TASK-138); every
                          other variant is an object in the media bucket. Written by `pnpm
                          media:variants`, tied to its manifest row by `--check`
.local/                   git-ignored working tree (spec 006 §13 Q6): imagery/originals/ (the
                          founder's originals, never committed; the store of record is the
                          founder's Drive), imagery/rejected/, media/ (derived variants before
                          `pnpm media:upload`)
scripts/                  repo tooling: check-layout, env-check, seo validators, dev-os checks
```

**Document shape (spec 003 §5.3, TASK-034).** `src/app/layout.tsx` is a **pass-through root**:
it renders no document — no `<html>`, no `<body>`, it returns its children — and carries the
`noindex,nofollow` metadata default so that every document below it inherits it, the 404 included
(spec 001 §6). The document itself is rendered by whichever leaf knows the language, which is why
no file in the repository contains a locale literal any more. There are three such documents (the
third exists only where `ENABLE_DEV_UI` is on), and `/` is none of them:

- `/` has **no document** (spec 003 §14 A16, TASK-119; founder, 2026-10-04). It answers one
  unconditional permanent 308 to the x-default locale home, `/en`: one `redirects()` rule in
  `next.config.ts`, built by `src/lib/root-redirect.ts` from the registry through `localePath()`,
  with no `has` and no `missing`, so it is the same for every request (ADR-0006 stands: it reads
  nothing about the visitor). The `(chooser)` route group that served a locale list there until
  TASK-119 is deleted; the language popup on every localised page is the only language chooser.
- `src/app/[locale]/layout.tsx` — every localised URL, with the `plan/01` §5 route groups
  (`(marketing)`, `(shop)`, `(checkout)`, `(account)`) created empty-but-real beneath it so specs
  004–011 add pages without touching routing. `<html lang dir>` come from the segment's `bcp47`
  and `dir` in the registry; `generateStaticParams` emits the launch locales only, and any other
  first segment (`/fr`, `/xx`, `/EN`, `/nope`) renders the 404 rather than a redirect (ADR-0006).
  The locale reaches next-intl through `setRequestLocale()`, never through a request header, so no
  response varies by header and none carries `Vary`.
- `src/app/[locale]/[segment]/[child]/page.tsx` — **one route file for one URL depth** (spec 008 §14
  A5, spec 007 §14 A8; TASK-109). Next.js allows exactly one dynamic slug *name* per (depth,
  position) across `app/`, route groups included, so `/{locale}/{destinations}/{country}` (the
  corridor page, spec 007, TASK-091), `/{locale}/{country}/{shopCategory}` (the country shop
  root, spec 008, TASK-109), `/{locale}/{shopCategory}/{category}` (the **category hub**) and
  `/{locale}/{occasions}/{occasion}` (the **occasion hub**, both spec 008 §2 rows 10 and 13,
  TASK-112) share this file. The four are disjoint by their **first** segment — a page-type segment
  or a country slug — which spec 008 AC-4's collision matrix and `seed:check` guarantee in the data,
  so the resolver's branches are a list and not a cascade. It calls **one** resolver,
  `resolveLocalePath()` in `src/modules/catalog/routes.ts`, which returns a discriminated union
  built from `corridorPageExists()` and `listingExists()` and no third rule, and it mounts the
  matching module page component (`CorridorPage`, `CountryShopRootPage`, `CategoryHubPage`,
  `OccasionHubPage`) — `app/` stays thin. A hub shows **no money at all** (§2, §8, §14 A3): it
  reads `hubItems` off the one view model, an array whose card type has no price field, and
  `ListingViewSchema` refuses a view that carries both arrays.
  **ISR, `revalidate` 3 600 s** (A8 lowers the corridor's 86 400: a segment export cannot vary per
  param), the
  §5.4 tags named by `corridorCacheTags()` in `src/lib/cache.ts`, `generateStaticParams()` over the
  union of both existence sets and `dynamicParams = false` on the segment itself, so every other
  slug, every other locale's segment and every casing variant is a 404 the router answers — while a
  trailing slash is a 308 to the bare URL (spec 008 §14 A7). It mounts no
  island: the FAQ is text, the calendar a table, the breadcrumb a list, and `budget:client-js` measures
  the same Brotli total as the locale home. Title, description, robots and canonical come from
  `modules/seo` (`pageIndexability` → `pageMetadata`, `canonicalFor`) and the hreflang cluster from one
  `alternatesFor()` call; the page computes none of them itself.
- `src/app/[locale]/[segment]/page.tsx` — the depth-2 shared file: the **all-destinations
  hub** (spec 007, TASK-092) and the **occasions index** (`OccasionsIndexPage`, spec 008 §2 row 14,
  TASK-113), told apart by `resolveLocalePath()` as at depth 3. The hub is the parent of every
  corridor page and the reason crawl depth from a locale home to a destination is two. Same
  rendering contract as the depth-3 file — ISR `revalidate` 3 600 s, the
  tags of `hubCacheTags()` in `src/lib/cache.ts`, `generateStaticParams()` over the routable locales
  and `dynamicParams = false` — and it exists in **every** locale, including the two with no authored
  guide, where it lists the same seven destinations as text with one state line. Which destinations
  are links is `src/modules/geo`'s `corridorLinkHref()`: the country registry's flag, the
  `site-links.ts` corridor id and the per-locale existence rule, which is the one predicate the
  finder, the destinations grid, the footer column and the corridor breadcrumb also ask.
- `src/app/robots.ts`, `src/app/sitemap.xml/` and `src/app/sitemaps/` — `robots.txt`, the sitemap
  index and its per-locale indexes and children (spec 007 §2, TASK-094). Each is one call into
  `modules/seo` (`robotsMetadataRoute()`, `sitemapChildDocument()` and its siblings) and computes
  nothing itself: outside an indexing environment `robots.txt` is `Disallow: /` and the index is a
  valid empty `<sitemapindex>`, so the indexing flip (TASK-096) is configuration, not a deploy.
- `src/app/[locale]/[segment]/[child]/[grandchild]/page.tsx` — the depth-4 shared file (spec 008
  §14 A5 one level down; TASK-110, TASK-111): the **country category**
  `/{locale}/{country}/{shopCategory}/{category}` and the **country occasion**
  `/{locale}/{country}/{occasions}/{occasion}` (`CountryCategoryPage`, `CountryOccasionPage`).
  Same contract as depth 3: one `resolveLocalePath()` call, `generateStaticParams()` over
  `listingPages()` (`localeGrandchildParams()`), ISR 3 600 s; its own `dynamicParams = true` is
  inert under the `[locale]` layout's `dynamicParams = false`, so an unlisted path is still the
  router's 404. The product page has the same depth and is rewritten to its own route
  (`src/lib/product-rewrites.ts`), so this file never imports it. The three country listings
  mount their head and body through `src/app/[locale]/country-shop-root.tsx` and
  `src/app/[locale]/country-listing.tsx`, written once for the prebuilt route and the parameter
  route, and their JSON-LD through `listing-json-ld.tsx` (`BreadcrumbList` and `ItemList` from the
  same `listingView()` the page renders; no `Product` or `Offer` on a listing).
- `src/app/[locale]/%5Fquery/[segment]/[child]/page.tsx` and
  `%5Fquery/[segment]/[child]/[grandchild]/page.tsx` — the **parameter routes** (spec 008 §14 A13,
  A15 (a); TASK-170, TASK-187): the only route files that read the query string. A listing request
  carrying `?page=`, `?sort=` or a facet name is rewritten here by `src/lib/listing-rewrites.ts`
  (a `beforeFiles` rewrite keyed on parameter names only), so the prebuilt routes stay static and
  keep the router's 404 for every unknown path. Nobody links to `/_query/`; the visitor's address
  does not change. Sorted and filtered views are `noindex,follow` with a canonical to the bare URL.
  The `@header` and `@switcher` parallel slots mirror these paths for the header and the language
  links (spec 043, spec 003).
- `src/app/[locale]/-product/[segment]/[child]/[grandchild]/page.tsx` and
  `src/app/[locale]/%5Fquery/-product/[segment]/[child]/[grandchild]/page.tsx` — the **product
  page** `/{locale}/{country}/{product}/{slug}` (spec 009; TASK-127, TASK-128). A product
  address is rewritten to its own route by `src/lib/product-rewrites.ts`, so the depth-4 listing
  file never imports it: the bare URL to the prebuilt route (ISR `revalidate` 3 600 s,
  `generateStaticParams()` from `localeProductParams()` over `productPrebuildPages()`), and an address carrying `?tier=` or
  `?date=` to the parameter route, the only product file that reads the query string
  (`noindex,follow`, canonical to the bare URL). Both mount `src/app/[locale]/product-route.tsx`,
  the head and body written once, which reads `productView()` and renders `ProductPage`. The
  `@header` and `@switcher` slots mirror both paths.
- `src/app/not-found.tsx` — the 404 document, in the **x-default** locale from the registry
  (AC-8). Every 404 renders here: an unknown first segment and any unmatched path below a real
  locale alike, always status 404 and never a fabricated locale page.
- `src/app/(dev)/layout.tsx` + `(dev)/dev/components/page.tsx` — the component gallery (spec 004
  §2 "Component gallery", §13 Q10; TASK-045). A fourth document, in the x-default locale, present
  only when `ENABLE_DEV_UI=true`: it renders every token ramp and every component state, so one
  screenshot and one axe run cover states no Phase-0 page reaches (empty, error, disabled). It is
  `noindex`, it answers **404** when the flag is off, and the zod env schema fails the build when
  the flag is true in a production-like environment — `APP_ENV=production` **and** `APP_ENV=staging`
  are both refused (TASK-097) — the pattern spec 003 established for `ENABLE_PSEUDO_LOCALES`. It is deliberately not Storybook: a second build, a second styling
  entry point and ~100 MB of devDependencies for a solo founder, in exchange for controls this
  project does not need.
- `src/app/global-error.tsx` — the last-resort 500 document (TASK-035, spec 003 §5.3), replacing
  Next's untranslated, `lang`-less built-in shell. It is an x-default document with `lang`, `dir`
  and a localised `<title>`, and it answers when a document layout itself throws; every localised URL still has the nearer
  per-locale boundary of `src/app/[locale]/error.tsx`.

**The failure documents share one skin (TASK-055).**
The 404, `src/app/[locale]/error.tsx` and `src/app/global-error.tsx` render the same *notice
shell*: a centred `--measure` column, the masthead's own lockup at the masthead's own metrics, the
`.label` voice for the document's metadata (the HTTP status, which is digits and therefore not
copy) and the `.display` voice for its one `<h1>`. They cannot share a *component* — the two 500
boundaries are Client Components whose chunk Next attaches to every document — so the shell is `src/modules/ui/layout/noticeShell.ts`, a module of Tailwind
class strings that imports **nothing**; the document that may use a component renders it
through `layout/NoticeDocument.tsx`. `tests/unit/ui-notice-shell.test.ts` pins the two action skins
against `Button`'s own class list and asserts each document reads the shell, so the three cannot
drift into looking like four different sites. The wordmark reaches the failure pages through
`src/config/company.data.ts` and the way home through `errorHomePath()` in
`src/modules/i18n/error-document.ts` — both import-free, both proved equal to `COMPANY.tradingName`
and `localePath(locale, "home")` by `tests/unit/error-document.test.ts`, because a page that renders
because something else threw may not depend on zod or on the registry.

**Live announcements use one pattern: a permanently mounted `role="status"` region** (spec 003's
`/review 23` note, closed by TASK-055). A live region inserted into the DOM together with its
content is announced by some assistive technologies and ignored by others; a region that is already
mounted, and empty, when the content arrives is announced by all of them. The design system exports
it as `LiveRegion` (`src/modules/ui/primitives/a11y.tsx`) — `role="status"`, `aria-live="polite"`,
`aria-atomic="true"`, no focus move, no reserved space. (The language-suggestion strip that was its
first user was replaced by the language popup of spec 003 §14 A16, a modal `<dialog>` that takes
focus and is therefore not a live region.) Every later element whose content changes after paint — the price, the delivery date, the cutoff — uses
the same component.

Every document has a non-empty localised `<title>` (WCAG 2.4.2): pages and `not-found.tsx` export
`generateMetadata`, the `[locale]` layout carries a segment default for the 500 boundary — a Client
Component cannot export metadata — and `global-error.tsx` renders the `<title>` element itself.
That is why `tests/a11y/shell.spec.ts` has no exception list any more.

**The `[locale]` layout's metadata default is the *error* title.** `generateMetadata` on the
segment returns `noindex,nofollow` plus `meta.error.title`/`.description`, and every page
overrides both halves with its own pair. That default is not a generic site title: the only
document that ever reaches it is the 500 boundary, because `error.tsx` is a Client Component and a
Client Component cannot export metadata — so the segment default is the *only* place a localised
`<title>` can come from on the failure path (AC-25, WCAG 2.4.2). A future page that forgets its own
`generateMetadata` will be titled as an error page, which is a visible bug rather than a silent
one, and that is the intended trade.

**`dynamicParams = false` is exported once, by `src/app/[locale]/layout.tsx`** — the central gate
TASK-035 moved up from the page, closing the carry-forward that TASK-034's review recorded. A
segment config option set on a layout governs the whole subtree, so every page below `[locale]`,
present and future, inherits the refusal and no author can forget it: a page added at `/de/about`
does not make `/fr/about` renderable. That matters because the layout deliberately resolves an
unknown segment to the x-default locale instead of throwing, so that a mis-routed request can
never produce a document with no language at all — without the routing-layer refusal, `/fr/about`
would render on demand in the x-default locale, a fabricated duplicate of the English URL that
spec 003 §6 forbids. Making the layout call `notFound()` instead was rejected for the reason
measured on Next 16.3.4 and recorded below: a `notFound()` from a matching route renders inside
the framework's own `<html id="__next_error__">` with no `lang`, whereas the routing-layer refusal
reaches `src/app/not-found.tsx` as a real x-default document.

**The rejected shape.** Spec 003 §5.3 recommends *two root layouts* — one for `/` and `[locale]`,
with no `src/app/layout.tsx` at all — and that arrangement was implemented and then measured on
Next 16.3.4: with two root layouts `src/app/not-found.tsx` is reached, but the framework wraps it
in a bare `<html>` of its own, so the effective document has nested `html`/`body` elements and no
`lang` attribute at all. AC-8's "a document whose `lang` is the x-default locale" and WCAG 3.1.1
Language of Page therefore both fail. (A nested `[locale]/not-found.tsx` is rendered when a
matching route calls `notFound()`, but inside the framework's `<html id="__next_error__">`, again
with no `lang`.) §5.3 anticipates this ("if Next 16 rejects that arrangement for the
unmatched-path 404") and the pass-through root above is its accepted alternative in the cheapest
form: one root, one document per leaf, no `headers()` read — which would opt every localised page
out of static rendering and defeat §5.4 — and no locale literal anywhere.

**Tripwire for spec 004: `dynamicParams` does not exist when Cache Components is enabled.** Next
16's `cacheComponents` (formerly `dynamicIO`) removes the `dynamicParams` segment option, and the
gate above is the routing layer's only refusal of an unknown locale segment. Whoever turns that
flag on has to replace it in the same PR — the layout deliberately resolves an unknown segment to
the x-default locale rather than throwing, so without a refusal at the routing layer `/fr/about`
would render on demand as a fabricated duplicate of the English URL (spec 003 §6).
`tests/e2e/locale-routing.spec.ts` is what fails if it is forgotten; do not "fix" that test.

`app/` imports from `modules/`, never the reverse. A module imports another module only through its
public `index.ts` — never a deep path. Both rules are ESLint errors
(`import/no-restricted-paths`, spec 001 AC-9).

**One measured exception, in one file: `src/app/global-error.tsx` imports a deep module path**
(`@/modules/i18n/error-document`) rather than the barrel. It is a Client Component attached to the
*root* error boundary, so everything it can reach is compiled into a client chunk that lands in
**every** document's initial script set, `/` included. The narrowing happened in three steps and
every number below is measured with a browser against `pnpm build && pnpm start`, summing Brotli
(quality 11) over every `.js` the page requests — lazily fetched chunks included, which is the
part `/review 26` had to add:

1. TASK-043 replaced the `@/modules/i18n` barrel with `messages.ts` + `registry.ts`. Through the
   barrel the chunk was the whole i18n module — formatters, collator, address formats, alternates
   builder, review gate, switcher — none of which a 500 page renders; that took 3.5 KB gzipped out
   of every document (`/review 23` raised it). It did **not** remove the 85.3 KB gz / 70.1 KB br of
   zod behind `messages.ts` → `schemas.ts` and `registry.ts` → `src/config/locales.ts`, which was
   the open item of spec 003 §14 A12.
2. TASK-046 took that zod out of the *initial* script set. `src/modules/i18n/error-document.ts`
   imports the x-default locale row from `src/config/locales.data.ts` (plain constants, no imports;
   since step 5 the import-free mirror `src/config/locales-client.data.ts`)
   and the four strings from `messages/en.json` (superseded by step 4, which measured what that
   JSON import really cost), and nothing else, so the failure document reaches
   no schema, no provider and no message source — which is also the right shape for a document
   reached because something else already threw. `/` went from 190 706 B Brotli (226 575 gz) to
   **116 393 B (136 067 gz)**, and it is the whole 6 487 B under the 122 880 B budget it has.
3. The same PR, after `/review 26`, took it off the locale documents too. Step 2 left zod one hop
   away on a *lazy* chunk: `LocaleSuggestionBannerIsland.tsx` → `hints.ts` → `schemas.ts` → zod,
   and `src/app/[locale]/layout.tsx` renders that island unconditionally through
   `next/dynamic({ ssr: false })`, so every visitor of `/en`, `/de`, `/en-gb` and `/pl` fetched a
   70.8 KB Brotli validator immediately after hydration to decide an optional courtesy link.
   `hints.ts` now imports no validator at all — a regular expression and a launch-code list from
   `src/config/locales.data.ts` carry the two rules, `schemas.ts` is built from the same constants
   and stays the server-side boundary parser — and the island's chunk is 2 173 B. `/en` and `/de`
   went from 203 197 B Brotli (240 633 gz) to **129 638 B (150 992 gz)**, which is 6 758 B (5.5%)
   over the budget; that overage is `NextIntlClientProvider` and the framework floor, and it is
   the founder decision spec 004 §13 Q13 option (b) records (escalated, not loosened).

   Three tests keep the graph closed, because "nothing imports it" is a claim about a graph nobody
   can hold in their head: `tests/unit/error-document.test.ts` walks the imports of the 500
   document, `tests/unit/i18n-hints-zod-free.test.ts` walks them from the island and its loader
   (and proves the zod-free predicates and the schemas accept and reject the same values), and
   `scripts/client-js-budget.ts` asserts it from the build output over the document's scripts
   **and** the route's `next/dynamic` chunks — the manifest it ignored in step 2, which is why
   step 3 was needed at all.
4. TASK-085 took the **message catalogue and the client provider** out (spec 004 §14 A1 addendum,
   Q13 option (b)). Two findings drove it. First, step 2's `messages/en.json` import was not four
   strings: Turbopack tree-shakes a JSON import only below a size threshold, and once the
   catalogue crossed it the **whole** 12.5 KB file shipped in the chunk Next attaches to the root
   error boundary — i.e. to every document, `/` included — so `home.*`, `catalog.*` and `media.*`
   were in the initial script set of pages that never render them, at 4 751 B Brotli, and every
   copy task paid 0 B or ~3.4 KB depending on which side of the threshold the file landed that day
   (TASK-052, TASK-073). Second, `NextIntlClientProvider` plus its `localeDocument` payload was
   10 705 B Brotli on every locale document to translate two Client Components. Both are gone:
   `src/modules/i18n/error-copy.data.ts` holds the four error strings as plain constants per launch
   locale (an import-free data module, like `src/config/locales.data.ts`, with a per-locale parity
   test against `loadMessages()`), the suggestion banner is handed ICU-resolved strings by
   `suggestionCopy()` on the server, `src/app/[locale]/error.tsx` reads the data module keyed by
   `useParams()`, and no `NextIntlClientProvider` is mounted anywhere in the application.
   Measured on the branch's base (`3e44783`) and on its head, cold `pnpm build`, Brotli q11 over
   every `.js` a browser fetches: `/` went from 135 357 B (157 646 gz) to **116 778 B
   (136 128 gz)** and `/en`, `/en-gb`, `/de` and `/pl` from 136 363 B (158 834 gz) to
   **122 360 B (142 573 gz)** — 14 294 B and 8 712 B inside the 131 072 B budget of §14 A1. Every
   URL of AC-24's set is within budget for the first time. Of `/`'s 18 579 B, 15 241 B was the
   mis-attribution below and 3 338 B the catalogue leaving the root error boundary's chunk (that
   chunk itself: 15 304 B raw / 4 751 B Brotli → 4 207 B / **1 091 B**); the locale documents lost
   14 003 B of provider, payload and catalogue with nothing added.

   The same task fixed the measurement. `pnpm budget:client-js` charged every route the whole
   app's `next/dynamic` chunk groups, because Turbopack writes the same ids into every route's
   `react-loadable-manifest.json`: `/` was billed 14.9 KB Brotli for islands the chooser never
   mounts (`/review 36`: 131 672 B charged against 116 429 B fetched; on this branch's base the
   same bug charged `/` 135 357 B where a browser fetched 120 116 B). It now reads the client
   references out of the document's own flight payload, follows only the dynamic chunks reachable
   from the components the document actually mounts, and prints those component names per URL.
   `tests/e2e/client-js-budget.spec.ts` records every script Chromium fetches for the five URLs
   and asserts the sets are equal, so the model is checked rather than trusted, and
   `tests/unit/client-message-graph.test.ts` walks the imports of every `"use client"` module and
   fails on `next-intl`, on `messages.ts`, on the i18n barrel or on a `messages/*.json` import.
5. TASK-182 took the **locale rows** out (spec 003 §14 A-founder-2026-10-19f, AC-52). Steps 2 and 3
   had both client paths import `src/config/locales.data.ts`, and a bundler keeps the whole row
   array when one field of one row is read, so every locale's names, currencies, aliases and path
   segments rode in the root error chunk and the popup island's chunk. Spec 041's six trust-page
   segments made that 468 B Brotli over the budget on every audited URL (131 207 B, CI run
   39211395643). `error-document.ts` and `hints.ts` now read `src/config/locales-client.data.ts`,
   an import-free mirror of the x-default row's `code`, `bcp47` and `dir` and the launch codes,
   pinned to `locales.data.ts` by `tests/unit/locales-data.test.ts`;
   `tests/unit/client-message-graph.test.ts` forbids `locales.data.ts` in every client graph, and
   `pnpm budget:client-js` fails when a German or Polish path segment appears in a fetched chunk.
6. TASK-376 took **`next/dynamic`'s runtime** out (spec 004 §14 A-founder-2026-10-23). Next 16.4.2
   put every audited URL at 131 428 B of Lighthouse script transfer, 356 B over 131 072 B, so the
   budget was raised 1 KiB for the bump only. Split by module, the layout's loader chunk was 2 331 B
   Brotli, 1 272 B of it `next/dynamic`'s own modules (app-dynamic, loadable, PreloadChunks, the
   client-side-rendering bailout and the async-storage shims) used by nothing but the four island
   loaders. They now use `React.lazy`: the motion and language-popup loaders already render inside
   `AfterPaint`, the consent loader renders behind `useHydrated()` and the settings panel inside a
   `Suspense`. Lighthouse measured **130 060 B** on all 16 URLs (CI run 40014204409, 1 012 B
   inside the restored 131 072 B), and `tests/unit/deferred-set.test.tsx` fails on any import of
   `next/dynamic` under `src/`. `pnpm budget:client-js` now reads its lazy candidates from the
   Turbopack loader stubs, less the on-input chunks of `ON_INPUT_CHUNK_MARKERS`, because only
   `next/dynamic` writes `react-loadable-manifest.json`; `tests/e2e/client-js-budget.spec.ts`
   confirmed the new model against Chromium on every URL in the same run.

The boundary rule that matters is preserved (`app/` → `modules/` is the permitted direction, and no
module reaches into another module's internals), and the barrel stays the import path for every
other file. A barrel export is a bundle liability in exactly this one position, which is worth
knowing before spec 004 adds a `ui` module with the same shape.

## 3. Modules

Responsibilities are `plan/01` §5 verbatim. "Owned by spec" is the same string as the module's
public barrel comment, and the test above compares them character by character: whoever changes one
changes the other. **When a spec adds a module it updates three places in the same PR: this table,
the `MODULES` manifest in `scripts/check-layout.ts`, and the new barrel's owning-spec comment.**

`plan/01` §5 names eleven modules and they are all domain-shaped; `ui` is one addition, made by
spec 004 §2 / §13 Q9 (TASK-045), because a design system has no home among them and `app/` must
stay "routes only; thin" while the header and footer are rendered by every route group. It obeys
every rule the others do: one public barrel, no deep imports, `app/` imports from it and never the
reverse. `checkout` is the second, made by spec 010 §5.2 (TASK-200): the checkout orchestrates
`catalog`, `geo`, `customers` and `orders` and belongs to none of them, and it is where the one
decision of whether a checkout may take money lives. `search` is a third, made by spec 045 §5.2 (TASK-400): `plan/01` §2 names
site search as a component but §5 gives it no module, and its index reads `catalog`, `geo` and
`i18n` through their barrels while belonging to none of them.

**The data layer is spec 002's**, and sits outside the table because every module shares it:
`src/lib/db.ts` (the one pool, `withDbContext` and its `SET LOCAL` RLS context), `src/lib/storage.ts`
(the object-storage interface, with `src/lib/storage-r2.ts` behind it), `db/schema/` and
`db/migrations/`, the pg-boss registry in `src/jobs/`, `neon.usage_probe`, and the nightly backup
with its restore check (`.github/workflows/db-backup.yml`, `scripts/db-backup.ts`). How to run it
is `docs/runbooks/database.md`.

| Module | Responsibility (`plan/01` §5) | Owned by spec | Status |
|---|---|---|---|
| `catalog` | products, categories, occasions, pricing, translations | spec 005 | **money vocabulary and the no-database provider seam (TASK-060)**: `types.ts` + `schemas.ts` carry `PricePoint`/`Surcharge` and `PricePointSchema` — all-in gross in integer minor units, `deliveryIncluded: true` and `netAmountMinor + vatAmountMinor === amountMinor` refined so a price without VAT or delivery cannot be constructed (spec 005 AC-8) — reusing spec 003's `MoneySchema` and `formatMoney` rather than defining a second money type or formatter. `providers.ts` declares `CatalogueProvider`/`PriceProvider`/`FxRateProvider` and the composition root, `static/` reads the authored dataset in `src/config/catalogue/` — products, tiers, categories, occasions and add-ons (TASK-061) plus the `country_price`, `addon_country_price` and `fx_rate` rows (TASK-062) — and `db/` replaces them behind the same interfaces when spec 002 unparks (TASK-070); neither is exported from the barrel, so no caller touches a provider. A provider hands over the whole price **history** (superseded rows included, which is what makes the Omnibus 30-day-lowest figure derivable) and resolves nothing: choosing the active row, the VAT split, FX and rounding are `pricing/*`'s (TASK-065…TASK-067). `pnpm catalogue:check` gates the dataset in CI. Pricing lives inside this module as `pricing/*` (`plan/01` §5 assigns pricing here; there is no `pricing` module). No database (`pnpm check:no-db`) and zero client JavaScript. The read API (`getProduct`, `resolvePrice`, `priceProjection`, `availability`, `quote`, `cacheTagsFor`) and the dataset in `src/config/catalogue/` arrive with TASK-061…TASK-069 |
| `geo` | corridor content, countries, cities, postcodes, holidays, cutoffs, occasion calendar | spec 007 (corridor content), spec 002 (data), spec 009 (cutoffs) | corridor content model, provider seam and projections (TASK-087); **the occasion calendar (TASK-089)**: `occasions/evaluate.ts` is `occasionDate(rule, year)` for the six `plan/03` §9 rule types — `fixed`, `nth_weekday`, `last_weekday`, `easter_offset` (Gregorian Easter by the Meeus algorithm), `lent_sunday` (UK Mothering Sunday = Easter − 21) and `none`, which is never given a date — with a `never`-exhaustive `switch` so `plan/13` B15's seventh rule type is a compile error in spec 009 until it is handled. `occasions/calendar.ts` reads `seed/data/occasion-country.json` as a build-time JSON import (no query, no fetch, no zod in the render path — the `src/modules/ui/media/manifest.ts` pattern) and exposes `upcomingOccasions(iso2, from, months = 12)` for the corridor calendar (spec 007 AC-22, consumed by TASK-091), `nextOccasions(iso2, from, n)` and `observedUndatedOccasions(iso2)` for the "also observed here" line. Dates are ISO `YYYY-MM-DD` strings built with `Date.UTC`, never `Date` objects and never local-time arithmetic. `vitest.coverage.json` gates the directory at **100 % branches** (`plan/12` §4) against the 2026–2030 fixture in `tests/fixtures/occasions.ts`; `pnpm check:no-db` covers it. **The corridor page (TASK-091)**: `corridor.ts` is the existence rule (`status === 'live'` **or** `guidePublished`, **and** an authored content file for the locale), the four-term state rule (`corridorStateFrom`) and `corridorView()` — the one view model the page, TASK-093's JSON-LD and TASK-094's sitemap row all read; `partners.ts` is the `ActivePartnersProvider` seam that answers `false` everywhere in Phase 0 (§13 Q3), so a registry label cannot print a cutoff; `ui/` holds the six blocks the artboards draw, all Server Components with no island; and `content/corpus.generated.ts` (written by `pnpm corridor:index`, pinned by `tests/unit/corridor-corpus-index.test.ts`) replaced the `node:fs` read on the render path, so no page bundle carries `node:fs`. The rest of the module — cities, postcodes, holidays, cutoffs — is spec 002/009's |
| `orders` | state machine, order service, assignment/routing rules | spec 015 (+ spec 016 routing) | empty barrel |
| `payments` | PaymentProvider interface; stripe/, mollie/ adapters; webhooks | spec 013 (+ spec 014 Mollie) | **provider half (TASK-255)**: `PaymentProvider` and its contract cases, `FakePaymentProvider`, the Stripe adapter (no SDK), the method table and `declineMessageKey`; the barrel exports `declineMessageKey` only; the lifecycle, webhooks, refunds and disputes follow (TASK-257 onwards) |
| `partners` | fulfilment partners, coverage, payouts | spec 011 (application), spec 026/027 (portal), spec 030b (CRM) | **florist relationship record (TASK-441)**: `partners/crm` holds the notes, contact log, follow-ups and contact person (`partner_note`, `partner_contact_log`, `fulfillment_partner.contact_name`), staff-only RLS, text masked in `audit_log`, free text refusing emails and phone numbers (`textHasContactDetails`). Not re-exported by the `partners` barrel; imported only by `src/app/admin` |
| `customers` | customers, recipients, consent | spec 019 | empty barrel |
| `notifications` | email + WhatsApp senders, templates, outbox consumer | spec 017 | empty barrel |
| `seo` | hreflang, canonical, JSON-LD builders, sitemap generators, robots | spec 007 | **the one indexability rule (TASK-090)**: `environment.ts` is `isIndexingEnvironment()` (production on the canonical host only), `indexability.ts` is `pageIndexability()` over a `PageDescriptor`, the one decision the robots meta, the header, the sitemap membership and the alternates all read (spec 007 AC-9; specs 008 to 011 register page types in `PAGE_TYPE_POLICY` instead of writing a `noindex` branch); `canonical.ts` (`canonicalFor`, `absoluteUrl`), `metadata.ts` and `transactional.ts` build the head. **Robots and sitemaps (TASK-094)**: `robots.ts` (`robotsTxt`, the `plan/02` §7 disallow list, one `Sitemap:` line) and `sitemap/` (the index, the per-locale index and the `static`, `corridors`, listing, product and editorial children, each ≤ 10 000 URLs, with real `<lastmod>`), whose `xhtml:link` set is byte-identical to the `<head>` cluster. **JSON-LD (TASK-093)**: `schema/` builds `BreadcrumbList`, `FAQPage`, `Organization`, `WebSite` (no `SearchAction`) and the later page types' nodes, rendered by `JsonLd.tsx`; no `LocalBusiness`, `FloristShop` or rating node on a corridor or hub (AC-16). DB-free, covered by `pnpm check:no-db`; the merchant feed (`merchant/`) is spec 046's |
| `i18n` | locale config, message loading, formatters, address formatting, the locale switcher | spec 003 | **complete for spec 003**: `registry`/`routing`/`messages`/`request` (four launch locales, authored path segments, fallback-chain merge, per-route namespace subsets), `format`/`collate`/`address` (all `Intl`; `fo/no-adhoc-intl` allows nowhere else), `schemas`, `review`/`alternates` (the 5 %-unreviewed indexability gate and the hreflang set), `pseudo` (`en-XA`/`ar-XB`), `hints`, `ui/LocaleSwitcher` and `ui/LocaleSuggestionBanner*` (restyled from the tokens and wrapped in the `LiveRegion` pattern by spec 004's TASK-055 — behaviour, ARIA and the AC-28 matrix unchanged), and the import-free `error-copy.data`/`error-document` seam the two 500 boundaries read their copy, their wordmark and their way home through. Gated by `pnpm i18n:check`; no database (`pnpm check:no-db`) — the provider seam is what spec 002/012 hydrate |
| `analytics` | Consent Mode v2 + the gated GA4 tag; GA4 event schema, consent state, server-side events | spec 004 (loader), spec 023 (events) | `AnalyticsScripts` (the inline default-denied bootstrap and the env-gated tag) |
| `admin` | admin queries and actions | spec 012, spec 030b (finance) | **finance read model (spec 030b, TASK-439 to TASK-441)**: the **balance-fact flow** is webhook inbox, then `payments.balance_fetch` asking Stripe for the balance transactions of a charge, refund or dispute, then immutable `payment_balance_txn` rows (fee, settled amount, FX), swept hourly. `admin/finance` reads them with the order facts (`finance_order_facts`) and the owed position (`finance_partner_position`) and computes every figure in tested TypeScript (`orderMargin`, `rollUp`, `partnerMoney`); nothing is stored. Admin only (`finance.view`) |
| `ui` | design tokens, layout primitives, icons, chrome, the image wrapper | spec 004 | **tokens, fonts and primitives (TASK-045)**: the `@theme` token set and `@layer base` reset live in `src/app/globals.css`, the contrast manifest in `tokens/contrast.ts` (unit-tested against the tokens themselves), the two self-hosted families in `fonts/` (Newsreader 500 + IBM Plex Sans 400/600, 40 844 B total), the icon set and the brand `Mark` in `icons/`, and `Container`/`Stack`/`Row`/`Cluster`/`Grid`/`VisuallyHidden`/`SkipLink`/`Display`/`Text`/`Label`/`Button`/`Chip`/`Photo`/`Placeholder` in `primitives/` (no form control and no price block — spec 004 §3/§8 defer those to 010/013 and 005/008/009). Rendered in every state by `/dev/components`. **`media/` and the locale home's above-the-fold band (TASK-052)**: `media/slots.ts` fixes the `sizes` string and the reserved ratio per named slot (`hero`/`band`/`grid`/`tile`/`thumb`/`trending`; `trending` since TASK-168 states the home row's own card width, and the `productHero` variant ladder is 384/480/640/828 so that card has an honest rung — spec 006 §14 A11, `seed/schema/variants.ts` `PHASE0_SLOT_WIDTHS`), `media/loader.ts` is ADR-0015's R2 loader seam with a `placeholderLoader` that refuses to invent a URL, and `media/Media.tsx` renders the token-gradient box with a **required** `alt` and no `<img>` while Phase 0 has no imagery (`plan/10` §3); `home/` holds `HomeHero`, `FinderCard`, its one 499 B island `FinderTypeahead` and `home/finder-model.ts`, where the destination collation, the `corridorPagePublished` branch and `finderTarget()` live so `src/app/` holds no such decision. **The two data-gated sections (TASK-054)**: `ReviewsSection` and `DestinationsGrid` (which replaced TASK-052's `DestinationList` stand-in at the same `destinations` id) each read a provider in the same directory — `reviews-provider.ts` (a **constant empty list**, so no data can put a review on a page — AC-15, the founder's real-only ruling) and `destination-status-provider.ts` (`src/config/countries.ts` through `isCorridorPagePublished`) — so spec 002/008/016 replaces a provider inside the module with **zero call-site change**, and a section that has nothing to show renders nothing at all. The `with*Provider()` injection hooks are module-internal (spec 003's registry rule); `/dev/components` reaches the populated branches through each section's `provider` prop. `layout/` (header TASK-048, footer TASK-049, and TASK-055's `noticeShell.ts` + `NoticeDocument.tsx` — the one skin the chooser, the 404 and the two 500 documents share) and `consent/` (TASK-051) are here too; `primitives/a11y.tsx` additionally exports `LiveRegion`, the permanently mounted `role="status"` pattern every later live announcement uses (§2); the trust strip, the occasion tiles, the explainer and the gated rows arrive with TASK-053/TASK-054. **The asset path (TASK-079, spec 006 §2.5)**: `media/manifest.ts` is a build-time JSON import of `seed/data/media.json`, `media-variants.json` and `alt/{locale}.json` with pure lookups (no query, no fetch, no `sharp` — `pnpm check:no-db` now scans `src/modules/ui/media`), `media/slots.ts` additionally pins the **seed↔UI slot mapping** (`hero`/`occasionTile`/`productHero`/`productDetail`/`productThumb`/`context`/`og` → `hero`/`tile`/`grid`/`grid`/`thumb`/`hero`/none), `media/loader.ts` gains `VariantLoader` + `staticVariantLoader` + `resolveLoader()` (the R2 flip is one file, AC-2), `media/resolve.ts` is the honesty gate (an `<img>` only when approved **and** with variants **and** with alt for the resolved locale, AC-18), `media/preload.ts` builds the single LCP `<link rel=preload>` from the same lookup as the `srcset` (AC-19) and `MediaAsset` emits it through React's `preload()`, which hoists it into `<head>` (a `<link>` rendered in the body would be discovered no earlier than the `<img>` itself), `media/MediaAsset.tsx` renders an AVIF-first `<picture>` with a WebP fallback — **not** `next/image`, because the variants are already derived and the optimiser is bypassed either way, so `next/image` would add client JavaScript and could not express the two-format fallback — and `media/MediaProvenanceNote.tsx` renders the AI honesty label with no suppression prop (AC-17). `/media/*` is served `public, max-age=31536000, immutable` from `src/lib/media-headers.ts`; when spec 007 lifts `Disallow: /`, `/media/*` **must stay crawlable** (`docs/runbooks/imagery.md`, TASK-081) **`media/` is spec 006's** (§2.5; spec 004 owns the rest of the module): `MediaAsset` renders only an approved asset with alt text in the page locale and otherwise the captioned placeholder (AC-18), `MediaProvenanceNote` is the honesty label every page showing an `ai` asset renders (AC-17), `manifest.ts` reads `seed/data/media.json`, `media-variants.json` and `alt/` as typed build-time imports, `resolve.ts` picks the variants, and `loader.ts` routes each variant by slot: the `hero` slot to the site origin (`staticVariantLoader`, `public/media/`) and every other slot to the media bucket (`r2VariantLoader`, TASK-138). Covered by `pnpm check:no-db`. |
| `discounts` | admin-made discount codes: normalising, evaluation against a purchase, the allocation over lines, issuing (`issueCode`, the one insert path), counting uses under a row lock (`lockAndCount`, a use is a purchase), the founder's read models (`codeStats`, `discountFinanceRows`) and the admin cost preview row | spec 047 | **core and admin (TASK-445, TASK-446)**: migration `0037_discount_codes` (codes, currencies with the 50 % ceiling, scope, `order_discount`, `order_line.discount_minor`, the draft columns, flag `checkout.discount_codes`, staff-only RLS, audit triggers, guarded rollback); pure `normaliseCode`, `emailKey`, `discountAmount`, `allocateDiscount`, `evaluateCode` (no buyer country, IP, locale or user agent, ADR-0006); `/admin/discounts` pages through `modules/admin`. Server only. The florist's pay never reads it: nothing under `modules/partners`, routing or payouts imports it (source scan). The checkout control and placement step are TASK-447's |
| `checkout` | the checkout: its mode, steps, schemas, address forms and phone parsing, the basket draft, placement and the confirmation; orchestrates catalog, geo, customers and orders through their barrels | spec 010 | `checkoutMode()` and `legalReadiness()` (the only place that decides whether a checkout is closed, a demo, a test or live; `checkoutEntryFor()`, the product page's database-free entry, lives in `geo` so an indexable page imports nothing from here), the step zod schemas and runners, the draft (`fo_checkout`, hashed at rest), `checkoutScreen()`, `placeBasket()` (one transaction, `orderService.placePurchase` then the registered `CheckoutPaymentStep`), `confirmationFor()`, the refused-post echo (`fo_checkout_echo`). The pages are `src/app/[locale]/(checkout)/`; retention of drafts and demo orders is `src/jobs/retention.ts` (TASK-207) |
| `content` | the trust and legal pages: content files, existence predicate, view model, page components | spec 041 | **trust pages (TASK-182)**: `schemas.ts` (`InfoPageContentSchema`, `LegalDocumentSchema`, `HonestyAllowSchema`), `parse.ts`, `provider.ts` (`staticInfoContentProvider` over `corpus.generated.ts`, written by `pnpm pages:index`; no `node:fs` on the render path), `pages.ts` (`infoPageExists`, the one existence predicate; `listInfoPages`; `infoPageView`), `components/InfoPage.tsx` (a Server Component, no island). Gated by `pnpm pages:check`. A recorded `plan/01` §5 deviation (spec 041 §13 Q7). The legal document view and the cookie register are TASK-183's. **The blog (spec 044 slice A; TASK-321 to TASK-325)**: `blog/` holds the rules, the markdown subset, the link targets, the provider seam, the source (`source.ts`: the catalogue's `cmsSourceFor()` rule, gated on the existence manifest), the view models and the Server Component templates; `blog/db/` is the one database path of the module (`pnpm check:no-db` allows it and nothing else): the commands (every write one audited admin transaction) and the admin reads. The admin pages are `src/app/admin/(signed-in)/blog/`; runbook `docs/runbooks/blog.md` |
| `search` | site search: normaliser, tokeniser, stemmers, typo distance, query parser, in-process index, ranking key, "Did you mean", engine | spec 045 | **text core and engine (TASK-400, TASK-401)**: `text.ts` (`normaliseForSearch`, `tokenise`, `stem`, `damerauLevenshtein`, word lists from `src/config/search.ts`), `query.ts` (`parseQuery`, destination words consumed), `build.ts` (`buildIndex`, one document per product and locale with the alt field), `match.ts` (tiers 1 to 5, relevance bands, Pages links), `rank.ts` (§2.5's seven-step key), `did-you-mean.ts`, `engine.ts` (`memoryEngine`: lazy build, stale on `catalog:*`/`product:*`/`country:*` invalidation through `onInvalidate` in `src/lib/cache.ts`, rebuilt after 300 s), `source.ts` (the catalogue, geo and i18n reads the index is built from) and `default-engine.ts` (the process's one engine and `/api/health`'s two numbers). No database (`pnpm check:no-db`), no country named in code (spec 004 AC-73). The results page is TASK-402's |
| `reviews` | review invitations, the review form's commands, moderation, the florist rating | spec 022a | **review data (TASK-368)**: `events.ts` registers `ReviewCreatedV1` (`review.created`, status-preserving, actor `buyer`); the constants are `src/config/reviews.ts`; migration `0029_reviews_close` holds the moderation columns, `review_invite`, the `public_review` view (the public's only read of reviews) and the two flags. The invitation (TASK-370), the form (TASK-371) and moderation and the rating (TASK-372) join it |
| `ops` | founder alerts: the alert registry, `raiseAlert`, push and email dispatch, quiet hours, storm control, escalation, the monitors, the daily summary | spec 025 | **alert core (TASK-488)**: `registry.ts` (`ALERT_REGISTRY`, every alert name with its severity, scope, resolve mode, act-by rule and runbook), `schemas.ts` (the closed `AlertContextSchema`), `raise.ts` (`raiseAlert`, dedup on the partial unique index of migration `0038_ops_alerts`, reopen within 30 minutes, `raiseLegacyAlert` for the call sites that used `captureAlert`), `dispatch.ts` (`alerts.dispatch`), `pushover.ts` (the `PushChannel` adapter), `messages.ts`, `quiet-hours.ts`, `log.ts` (§8's field allowlist). **Escalation, monitors and summary (TASK-489)**: `escalate.ts`, `monitor/`, `summary.ts`, `heartbeat.ts`. `captureAlert` is called from this module only (AC-1). |
| `risk` | fraud pre-checks before money moves, the risk score, the gate before routing, the review queue, the chargeback evidence pack | spec 021 | **risk core and pay-step checks (TASK-493)**: `normalise.ts` (`normaliseEmail`, `normaliseAddress`, `identityHash` under `RISK_HASH_KEY`), `score.ts` (`scoreOrder`, `RiskInputV1`, `RiskSignalsV1`), `signals.ts` (`cardMessageMatches`), `deadline.ts` (`reviewDeadline`), `disposable.ts` (`isDisposableEmail`), `copy-guard.ts` (`ACCUSATION_PATTERNS`), `prepay.ts` (`prePayCheck`), `monitor.ts` (the card-testing detector); the numbers are `src/config/risk.ts`; migration `0043_risk_021` holds the five tables. The gate and the queue (TASK-494) join it |
| `invoices` | invoice and credit-note issuing, numbering, VAT per rate, the snapshot, the PDF, its storage and delivery | spec 018 (TASK-341 issuing, TASK-342 the PDF, its storage and delivery) | **issuing and the PDF (TASK-341, TASK-342)**: `issue.ts` (`issueInvoice`), `credit.ts` (`issueCreditNote`), `snapshot.ts` (`InvoiceSnapshotV1`, `CreditNoteSnapshotV1`), `vat.ts` and `vat-rate.ts`, `nbp.ts`, `outbox.ts` (`invoicesOutboxHandler`), `pdf/`, `download.ts`, `delivery.ts`; the jobs `invoice.render`, `invoice.render_sweep` and `invoice.email`. Server only |
| `subscriptions` | monthly flowers: prepaid plans of 3, 6 or 12 deliveries, each delivery materialised as an ordinary order, plan cancellation and refunds | spec 049 | **the core (TASK-481)**: `schemas.ts`, `service.ts` (`subscriptionService.create`, `transition`, `appendEvent`), `materialise.ts` (`materialiseOne`, `materialiseDue`), `cancel.ts` (`cancelPlan`, `cancelDelivery`, `refundableNow`), `lifecycle.ts` (`planPaid`, `completePlans`, `expireUnpaidPlans`), `calendar.ts`; the numbers are `src/config/plans.ts`; migration `0052_subscriptions`. Server only |
| `business` | business gifting: the enquiry form, its schema and write, the founder alert, the admin reads and status moves, the business page components | spec 048 | **enquiries and the business page (TASK-479, TASK-480)**: `schemas.ts`, `submit.ts`, `sink.ts`, `state.ts`, `alert.ts`, `flag.ts` (`businessFormOpen`), `admin.ts`, `view.ts`, `ui/` (`BusinessPage`, `BusinessForm`, `BusinessSentPage`). Registered by TASK-528 |
| `referrals` | the referral programme: codes, the store credit ledger, the friend's offer and credit at checkout, the outbox consumer | spec 050 | **referral data, store credit and checkout reductions (TASK-484, TASK-485)**: `referrals.ts`, `rules.ts`, `ledger.ts`, `store.ts`, `settings.ts`, `sources.ts`, `landing.ts`, `surfaces.ts`, `terms.ts`, `admin.ts`, `ui/`. Sends nothing to anyone and changes no order (ADR-0009). Registered by TASK-528 |

Implemented outside the modules today (spec 001, all in `src/lib/`): `env` (+ `env.schema`,
`env.server`, `env.client`, `env.assert`), `logger`, `health`, `request-id` (the `x-request-id`
header name and its UUID v4 validation, shared by the proxy and `health`), `sentry`,
`robots-headers`, `cache` (the `invalidate` seam of `plan/01` §3, a noop until spec 007/008 wires
the Vercel adapter, plus the reserved `home:{locale}` tag name from TASK-034), and `src/proxy.ts` (request id only — the Next 16 `proxy` file convention,
renamed from `middleware.ts` in TASK-032).

Sentry is initialised from the repository root, and from **two** entrypoints rather than three:
`instrumentation.ts` loads `sentry.server.config.ts` (node) and `sentry.edge.config.ts` (edge).
There is no `instrumentation-client.ts` and no `sentry.client.config.ts` — see §4.

### The catalogue as data (spec 012b slice A)

Since spec 012b slice A (TASK-292 to TASK-301) the **database is the master copy** of bouquets,
sizes, product text, prices, photos and countries; the repository files that authored them
(`src/config/catalogue/*.data.ts`, `seed/data/**`, `src/config/countries.ts`) fill fresh
databases and the tests, and nothing in production reads them. UI strings, guides and legal pages
stay in the repository. The proposed ADR-0021 and ADR-0022 of spec 012b's appendices are not yet
written: ADR-0021 and ADR-0022 went to other decisions (2026-10-24 and later), so they are written through `/adr` with
the next free numbers once the founder accepts them (spec 012b §12 founder action 2).

- **Composition roots.** `src/modules/catalog` and `src/modules/geo` choose the database or the
  repository providers by environment and by whether the deployment carries `DATABASE_BUILD_URL`
  (TASK-294); no call site outside the two modules knows which.
- **The build reads the database** through `DATABASE_BUILD_URL`, a login of the read-only
  `app_build` role, in `src/lib/db.ts` only while `next build` runs. It is the env contract's one
  build credential (`BUILD_CREDENTIAL_ENV_KEYS` in `src/lib/env.schema.ts`): a `Dockerfile` `ARG`
  of the build stage, never an `ENV`, never inlined, never read at runtime.
- **Existence is database AND manifest.** The build writes `.next/existence-manifest.json`;
  `/api/health` reports its hash as `existenceHash`. A bouquet made active after the build has no
  page and no link until a **publish**: `/admin/publish` asks the environment's publish target
  (`src/lib/publish.ts`: `railway`, `fake`, `none`, chosen by `PUBLISH_TARGET`; the Railway
  project token is `RAILWAY_PUBLISH_TOKEN`) to rebuild the tracked branch head, and the new
  deployment verifies itself at boot (TASK-295, TASK-296). Content changes reach the edge through
  `invalidate()` within 60 seconds, with no build.
- **Review is a ledger.** `attest()` in `src/modules/i18n` is the only writer of
  `review_attestation` and of the reviewed columns, enforced by `review_write_guard()` in
  Postgres (TASK-293).
- **Admin.** `/admin/catalogue/products`, `/admin/media`, `/admin/countries` and `/admin/publish`
  (TASK-297 to TASK-300), each action guarded first by the §5.2 permission rows
  (`tests/unit/catalogue-cms-permissions.test.ts`). In production these four sections show the
  backup warning while no backup has been verified in 48 hours (`src/modules/admin/backup.ts`).
- **Operations** are in `docs/runbooks/catalogue.md`; the two personal-data flows are rows 25
  and 26 of `docs/compliance/ropa.md`.

### The listing pages (spec 008)

Six page types, one view model (spec 008 §2, §5.2; TASK-105 to TASK-118). Operations are in
`docs/runbooks/shop-pages.md`.

- **`catalog`.** `listing.ts`: `listingExists()` and `listingPages()` (the existence set, read by
  `generateStaticParams`, the sitemaps, every link renderer and the crawl), `listingView()` (the
  only input to the page, its JSON-LD and its sitemap row), `PRODUCT_COUNT_FLOOR` (6, applied to
  existence) and `LISTING_PAGE_SIZE` (24), and `writeExistenceSummary()` (the per-locale counts
  the depth-3 route's `generateStaticParams` prints to the CI step summary). `slugs.ts`:
  `slugFor()`, `resolveSlug()`, `hasSlug()` over category, occasion and product slugs (the spec
  005 §14 A8 amendment). `routes.ts`: `resolveLocalePath()`, the one resolver the shared route
  files call, and their static params. `params.ts`: `listingRequest()`, the parameter policy
  (redirect, canonical, robots term) for `?page=`, `?sort=` and facet names. `listingSchema.ts`:
  `listingJsonLd()` (`BreadcrumbList` and `ItemList`, nothing priced). `ui/`: the six page
  components (`CountryShopRootPage`, `CountryCategoryPage`, `CountryOccasionPage`,
  `CategoryHubPage`, `OccasionHubPage`, `OccasionsIndexPage`) and their shared parts
  (`ListingBreadcrumb`, `ListingChrome`, `HubProductsFirst`).
- **`ui`.** `shop/`: `ProductCard`, `ListingGrid`, `ListingToolbar`, `Pagination`,
  `ListingEmpty`, `FromPriceChip`, `CategoryChipRow`, and `viewModel.ts`'s
  `ProductCardViewSchema`, which has no field for a rating, a badge, an old price or a basket.
  A hub card is `HubCardViewSchema`, which has no price field at all.
- **`seo`.** The six page types are registered in `PAGE_TYPE_POLICY` and decided by
  `pageIndexability()`; spec 008 writes no `noindex` branch. `sitemap/categories.ts`,
  `sitemap/occasions.ts` and `sitemap/listings.ts` build the listing sitemap children from
  `listingPages()`.
- **Data.** Category and occasion slugs and hub intros are committed copy
  (`seed/data/copy/{locale}/{categories,occasions}.json`, checked by `pnpm seed:check`);
  products, prices and countries are the database's (above). No table and no migration belongs
  to spec 008.

### The product page (spec 009)

One page type, one view model, and the delivery calendar it carries (spec 009 §2, §5.2;
TASK-121 to TASK-133). Operations are in `docs/runbooks/delivery-calendar.md`.

- **`catalog`.** `product.ts`: `productPageExists()` and `listProductPages()` (the existence
  set, read by the routes, the sitemap, the card links and the crawl), `productPrebuildPages()`,
  `productView()` (the only input to the page, its JSON-LD and its sitemap row),
  `productPageIndexability()`, `productSearchParams()` (the strict `?tier=` / `?date=` parser)
  and `writeProductExistenceSummary()` (the per-locale counts in the CI step summary).
  `productSchema.ts`: `productJsonLd()` (`BreadcrumbList`; the `Product` and `Offer` node only
  behind `productOfferGateOpen()`). `slugs.ts` carries `kind: "product"` (spec 005 §14 A6).
- **`geo`.** `delivery/`: `calendar.ts` (`deliveryWindow()`, `deliveryCalendar`, spec 005's
  `CutoffEvaluator` implemented), `state.ts` (`pickerState()`, the one answer to `unavailable` /
  `preview` / `live`), `zone.ts` (calendar arithmetic in the destination's zone),
  `holidays.ts` (the holiday seam over `seed/data/holidays.json`), `slots.ts`
  (`nextDeliverySlots()`, the countdown's facts), `schemas.ts` (`DeliveryDateSchema`,
  `DeliveryWindowSchema`). `occasions/` gains the seventh rule type, `orthodox_easter_offset`.
- **`ui`.** `product/`: `ProductPage` and its parts `Gallery`, `TierSelector`,
  `DeliveryDatePicker`, `DateChip`, `AddonPriceList` and `PriceSummary`, and the page's one
  island, `DateAndTierEnhancer` (no network, no timer, its bytes budgeted by spec 009 §14
  A-founder-2026-10-18a). There is no delivery-facts block on the product page (spec 009 §14
  A-founder-2026-10-14d).
- **`seo`.** The product page is registered in `PAGE_TYPE_POLICY`; spec 009 writes no `noindex`
  branch. `sitemap/products.ts` builds `products.xml` from `listProductPages()`.
- **Data.** No table and no migration belongs to spec 009. A country's `operations` block and
  its holiday rows are data (the country row and `country_holiday` where the database serves the
  catalogue; `src/config/countries.ts` and `seed/data/holidays.json` otherwise).

### The sign-in core and its surfaces (spec 012)

One sign-in system for every surface (spec 012 §2.2, §5.2; ruling R2; TASK-217). It lives in
`src/lib/auth/`, and it is the only place in the repository that configures Auth.js (spec 012
AC-8's scan). Operations are in `docs/runbooks/admin.md`.

- **The factory.** `surface.ts`: `createAuthSurface(AuthSurfaceSchema)` builds one instance per
  surface from its base path, cookie prefix and path, session length, pages and allow predicate,
  so a surface is added without editing the core. The flow is the same for every surface: the
  email form's `POST` (`requestSignIn`) answers the same page whatever the address; the link
  `{confirm}?t={token}` carries no address; its `GET` renders one "Continue" button and uses
  nothing up; the `POST` consumes the token in process and resolves the address from its hash.
- **One adapter** (`adapter.ts`): every method one `withSystemContext('auth', …)` transaction
  over spec 002's `users`, `accounts`, `sessions` and `verification_tokens`; `src/lib/db.ts`
  still exports no raw client. **One send limit** (`send-limit.ts`): 5 links per address per
  hour in `auth_email_send`, keyed by a SHA-256 of the address; no IP is read. **One mailer**
  (`src/modules/notifications/mailer.ts`): `resendMailer` where `MAILER=resend` (staging and
  production), `capturingMailer` everywhere else. **One set of environment names**:
  `AUTH_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `MAILER` (`.env.example`,
  `src/lib/env.schema.ts`, and through it the Railway variable contract `pnpm railway:check`
  compares; `config/railway.json` is Railway's own config-as-code file, which has no variables
  block, spec 040 §14).
- **The surfaces.** A session of one surface authenticates nothing on another; no cookie has a
  `__Host-` name.

| Surface | Instance | `basePath` | Cookies (`Secure`, `HttpOnly`, `SameSite=Lax`) | Session | Who may receive a link |
|---|---|---|---|---|---|
| admin (spec 012) | `admin.ts` | `/admin/api/auth` | `__Secure-fo-admin.*`, `Path=/admin` | 12 hours, never extended | an active `admin_profile` with at least one `user_role` |
| florist (spec 011, 026a) | `florist.ts` | `{FLORIST_BASE_PATH}/api/auth` (`/vendor`) | `__Secure-fo-florist.*`, `Path=/vendor` | 30 days, rolling | a `partner_member` of a partner `signInPolicy` allows |
| buyer (spec 018) | `buyer.ts` | `/api/auth/buyer` | `__Secure-fo-buyer.*`, `Path=/` | 30 days, rolling | any address (open sign-up), under a global hourly ceiling |

  The buyer surface alone also signs in with Google and Apple, through `oauth.ts` and
  `providers/` (spec 018 §14 A-founder-2026-10-25a); admin and florist never reach that file.

**Who owns the write commands of admin v0** (`plan/01` §5: `app/` is thin; each module exposes
its commands; an admin server action's first statement is `requirePermission(…)`, then the
command runs inside `withAdminContext({ userId, requestId, action })`, whose action the
database's audit trigger records on every row the command writes):

| Module | Commands | Used by |
|---|---|---|
| `admin` | `requirePermission`, `ADMIN_PERMISSIONS`; `grantRole`, `revokeRole`, `deactivateUser` (`users.ts`, also `pnpm admin:grant`); `toggleFlag` (`flags.ts`); `logAdminRead` and the audit queries (`audit.ts`) | `/admin/users`, `/admin/flags`, `/admin/audit`, every detail page that shows personal data |
| `partners` | `createPartner`, `updatePartner`, `recordTerms`, `saveCoverage`, `saveBlackout`, `saveMapping`, `partnerStatusPreflight`, `setPartnerStatus` (`admin/commands.ts`); `convertApplication`, `rejectApplication` (`admin/applications.ts`); spec 011's `listFloristApplications` and `setFloristApplicationStatus` (`application/admin.ts`) | `/admin/partners/**`, `/admin/applications/**` |
| `orders` | none in v0: `listOrdersForAdmin`, `orderQueueHead`, `orderDetail` are reads (`queries.ts`); every order write is spec 010's `orderService.transition` | `/admin/orders/**` |

The database enforces two of these rules itself: an admin-context write without an action raises
`AUDIT_ACTION_MISSING`, and a change of `country.status` or `fulfillment_partner.status` outside
admin context raises `STATUS_FLIP_OUTSIDE_ADMIN` (migration `0016_audit_trail`).

## 4. Deferred decisions recorded here

Spec 001 ships the gates, not the product, and it deliberately left three things undone; spec 003
removed two rows of its own from this table — the hard-coded English `lang` attribute (TASK-034) and
`middleware.ts` → `proxy.ts` (TASK-032) — and added one. Spec 004 removed the **CSP** row
(TASK-046), and spec 040 the **`deploymentEnvironment()` Railway caveat** (TASK-097). Each row is recorded here rather than in a comment nobody greps, with the spec that
lifts it. A later spec that touches one of these rows removes it.

**The CSP row is discharged, not deferred.** A `Content-Security-Policy-Report-Only` header is sent
on every path from `next.config.ts` (`src/lib/csp.ts`), together with `X-Content-Type-Options`,
`Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` and — in
production only — HSTS. `plan/01` §9's "CSP with nonces" sentence is **superseded, not edited**:
a nonce cannot exist in a cached SSG/ISR response without rendering every indexable page per
request, so cached routes get a static per-environment allowlist plus a build-time `'sha256-'` hash
for the one inline consent bootstrap, and the per-request nonce with `'strict-dynamic'` is reserved
for the `no-store` routes (checkout, account, admin, vendor) and belongs to the spec that ships the
first one. The decision, the alternatives and the accepted trade-off are
[ADR-0016](adr/ADR-0016-csp-allowlist-hash-on-cached-html.md). Two consequences recorded with it:
`https://vercel.live` — the platform's preview-feedback script — appears in the **preview** policy
only and is absent from production (spec 001's second deferred row, `/review 8`), and the enforce
flip is one env-store edit (`CSP_REPORT_ONLY=false`) once `/api/csp-report` has been quiet, not a
deploy.

**Spec 003's two deferred design notes are discharged, not deferred** (`/review 23`, closed by
TASK-055). The language-suggestion overlay's *"needs a background token"* is resolved to the real
semantic tokens — `bg-surface`, `border-border-strong`, `text-ink`, the three the consent sheet's
panel already used — so no Tailwind palette name (`bg-white`, `border-neutral-500`) is left in the
overlay, and its z-order is the named scale (`layer-banner` under the sheet's `layer-overlay`,
spec 004 AC-13) rather than a raw `z-index`. The *"a permanently mounted `role="status"` region is
the reliable live-announcement pattern"* note is answered by `LiveRegion` in the design system and
by the banner mounting its region whatever it decides (§2). Neither is a row below, because neither
is waiting on a later spec.

**The `deploymentEnvironment()` Railway caveat is discharged, not deferred** (2026-09-16, TASK-097,
spec 040 §5.2). The environment is no longer keyed on a platform signal: `appEnvironment(source)` in
`src/lib/env.schema.ts` is the one reader, over `development | test | preview | staging |
production`, resolving an explicit **`APP_ENV`** first, then the platform variable for `preview` and
`production` only, then `NODE_ENV === "test"`, then `development` — and throwing
`EnvValidationError` naming `APP_ENV`, printing no value, when the key is present and unparseable.
So the ADR-0012 Railway + Cloudflare fallback host no longer looks like `development`: it declares
itself, `X-Robots-Tag: noindex` is sent for every value except `production` (fail-closed), and
`hostPlatform()` — `vercel` / `railway` / `local` — carries the only genuinely host-shaped
decisions left (Vercel's preview-feedback origin in the CSP). The abstraction is a check rather than
a claim: `pnpm check:no-vercel-env` (`scripts/check-no-vercel-env.ts`, a `lint` step beside
`check:no-db`) fails on any read of `VERCEL_ENV`, `NEXT_PUBLIC_VERCEL_ENV` or
`VERCEL_GIT_COMMIT_SHA` under `src/`, `scripts/` or `tests/` outside the two modules spec 040
exempts, `src/lib/env.schema.ts` and `src/lib/sentry.ts`, which is what keeps the eventual unlink a
two-file diff. `docs/runbooks/host-failover.md` and the ADR-0012 cutover belong to spec 040's own
tasks, not to this row.

| Decision | Deferred to | What lifts it |
|---|---|---|
| **No browser Sentry SDK on public routes** — `instrumentation-client.ts` and `sentry.client.config.ts` were deleted (TASK-043). Server and edge Sentry, `sentryOptions()` and the `beforeSend` PII scrubber are untouched, and `NEXT_PUBLIC_SENTRY_DSN` stays in the schema because `next.config.ts` reads it to decide whether to run the source-map plugin. The cost is real: a JavaScript error on a marketing page is invisible until someone reports it. The reason is measured: the browser SDK plus the zod it dragged in was ~230 KB gzipped against a 120 KB budget — ~72 KB gzipped of the 297 KB `/` used to ship (spec 004 §13 Q8, accepted 2026-09-08; the full
measurement is spec 003 §14 A12). | spec 013 | The checkout spec re-adds a client SDK **scoped to the checkout routes**, where a client-side error costs money, and records the consent/PII position for browser events. `docs/compliance/ropa.md` row 1 is updated in the same PR. |
| **The database runs inside Neon's Free plan**: 100 CU-hours of compute and 1 GB of storage a project a month (neon.com/pricing, read 2026-12-08). Past the compute cap the database is suspended until the month ends, past the storage cap writes stop, so either ends the shop for the month. `neon.usage_probe` writes one `db_usage_sample` row a day and warns at 70 % and 90 %; the ops monitor raises `db.usage_high` from it | ADR-0015 / spec 002 AC-24 (TASK-029) | At 90 %, the founder's choice (ADR-0015): idle preview branches, a paid Neon plan, or the move to a self-run Postgres by dump and restore (`docs/runbooks/database.md`). The row goes when the database leaves the Free plan. |
| **Derived image bytes are committed to the repository**, now for one slot only. Accepted 2026-09-18 (TASK-080) when `public/media/` held 118 AVIF/WebP files, 3 012 746 B (47.9 % of the 6 MB cap spec 006 §13 Q4 set), because there was no object store and the demo needed pictures. Since TASK-138 every slot but the home `hero` is an object in the media bucket (`flowersoverseas-media`, uploaded by `pnpm media:upload`), and `public/media/` holds the hero's 10 files, 315 662 B (5.0 % of the cap; 2026-10-25), kept on the site origin because the hero on the bucket measured over the 2 000 ms LCP budget (`docs/runbooks/imagery.md` §2). The cap is still enforced before the bytes are served (`pnpm seed:check` family 9), and the manifest is the only source of widths, bytes and checksums (`pnpm media:variants --check`) | spec 006 §2.6 / TASK-083 | The R2 flip: `r2VariantLoader` replaces `staticVariantLoader` inside `src/modules/ui/media/`, the `media.derive_variants` job produces the full ladder once, and **`public/media/` and `staticVariantLoader` are deleted in the same PR** so there is never more than one image origin (spec 006 AC-27). |

## 5. Where the rest lives

| Question | Document |
|---|---|
| Rendering, caching and invalidation per page type | `plan/01` §3, §4 |
| URL, canonical, hreflang and sitemap rules | `plan/02` |
| Locale set, message catalogues, formatting | `plan/03`, and `docs/runbooks/i18n-translations.md` for the procedure |
| Brand terms, tone, per-locale register | `content/i18n/glossary.en.md` and the per-locale files beside it |
| Cookies and client storage | `docs/compliance/cookie-register.md` |
| Data model, RLS, migrations | `plan/04`, then `db/migrations/` (+ its README) from spec 002 — `supabase/migrations/` in `plan/01` §5 is superseded by ADR-0015 |
| Hosting, regions, protection, log drains | `plan/08`, `docs/runbooks/vercel-setup.md` |
| Compliance, RoPA, data residency | `plan/07`, `docs/compliance/` |
| Toolchain, CI gates, coverage policy | `plan/12`, `README.md` |
| Decisions and their history | `docs/adr/`, `docs/decisions-log.md` |
