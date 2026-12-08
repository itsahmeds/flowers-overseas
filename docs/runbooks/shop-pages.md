# Runbook: the shop pages (country shop, category, occasion, hubs, occasions index)

Spec 008 and its amendments. Six page types, one template, one view model, and one rule that
decides which URLs exist. Read `docs/runbooks/catalogue.md` for the admin side (bouquets, prices,
countries, publishing); this file is about what those changes do to the shop pages.

| # | Page type | Example (`en`) | Code |
|---|---|---|---|
| 6 | Country shop root | `/en/poland/flowers` | `CountryShopRootPage`, depth-3 route |
| 7 | Country category | `/en/poland/flowers/roses` | `CountryCategoryPage`, depth-4 route |
| 8 | Country occasion | `/en/poland/occasions/mothers-day` | `CountryOccasionPage`, depth-4 route |
| 10 | Category hub (no destination) | `/en/flowers/roses` | `CategoryHubPage`, depth-3 route |
| 13 | Occasion hub (no destination) | `/en/occasions/mothers-day` | `OccasionHubPage`, depth-3 route |
| 14 | Occasions index | `/en/occasions` | `OccasionsIndexPage`, depth-2 route |

The page components live in `src/modules/catalog/ui/`; the route files under
`src/app/[locale]/[segment]/…` only resolve and mount (`docs/architecture.md` §2). Every page
reads `listingView()` in `src/modules/catalog/listing.ts`, and the JSON-LD and the sitemap rows
read the same view.

## 1. How a category becomes a page

A URL exists only when the existence rule says so. A page that fails it is not built and answers
404; it is never a thin `noindex` page (spec 008 §2).

- **Country category** (`/en/poland/flowers/roses`): the country's shop root exists, the category
  has an authored slug in that locale, and at least **6** products of that category can be bought
  in that country (`PRODUCT_COUNT_FLOOR` in `listing.ts`, one constant read by one predicate).
- **Country occasion** (`/en/poland/occasions/mothers-day`): the shop root exists, the occasion
  is kept in that country (or is an everyday occasion, spec 008 §14 A1), it has an authored slug,
  and at least 6 products for it can be bought there.
- **Category hub and occasion hub**: an authored slug and an authored intro in that locale, and at
  least one product in at least one published country (for a dated occasion: kept in at least one
  published country). A hub shows the core range only and **no money**.
- **Occasions index**: at least one occasion hub exists in that locale.

So a category becomes a page by data, never by a code change:

1. The slug and the intro are in `seed/data/copy/{locale}/categories.json` (occasions:
   `occasions.json`), on a row with `translationStatus: "human"`. `pnpm seed:check` refuses a
   missing slug (`slug-missing`), a bad slug, an intro outside 40 to 120 words, an intro too close
   to another hub's (`intro-distinct`), a banned word or a price written into the intro.
2. Six products tagged with the category are on sale in the country: in admin, "Putting a
   florist's bouquets on sale" (`docs/runbooks/catalogue.md` §2); before the database cutover,
   the seed dataset (`docs/runbooks/seed-catalogue.md`).
3. The next publish adds the URL (`/admin/publish`, `docs/runbooks/catalogue.md` §3). The
   running site only serves URLs in its build's existence manifest, so the page appears with the
   new deployment, together with its links from the shop root's tiles, the chip row and the menu.

Dropping below 6 removes the URL the same way, at the next publish. Once the placeholder window
is closed, a publish that would remove an indexable URL is refused and names it.

## 2. How a country's shop goes live

- **Published** (the shop pages exist): the country is `live`, or its guide is published
  (`guidePublished`). A published country with at least one product on sale has a shop root.
- **Live** (people can order, and the country-scoped pages can be indexed): the go-live check on
  `/admin/countries/[iso2]` (`docs/runbooks/catalogue.md` §4). Until then every country page
  says "Ordering opens soon" in its state line and is `noindex,follow`.
- **Indexing.** No shop page is indexed before the indexing flip (spec 007). After it, the hubs
  and the occasions index are indexable in a locale whose copy is reviewed; a country's shop root,
  categories and occasions only once that country is live. Sorted, filtered and other
  parameterised URLs are always `noindex,follow` with a canonical to the bare URL; `?page=2` and
  later are self-canonical.

## 3. Reading an existence-rule failure

Symptom: a URL you expected answers 404, or a link you expected is missing. Every link renderer
asks the same existence set, so a missing link and a 404 are the same question.

1. **Is the slug there?** Look for the row in `seed/data/copy/{locale}/…json`: no `human` row
   with a slug means no page in that locale. `de` and `pl` slugs exist only where they were
   authored (spec 008 §14 A12).
2. **Is the count high enough?** The build's listing summary (§4) prints, per locale, how many
   category pages fell below the floor. A category with 1 to 5 products in a country has no
   country page there.
3. **Is the country published?** No shop root means no country category or occasion either.
4. **Was it published?** A data change that passes the rule appears only after the next publish
   or release. `/admin/publish` lists what the database would add and remove against the running
   deployment.
5. **Is the address right?** Only the authored segment and slug in that locale exist
   (`/de/polen/blumen/rosen`, not `/de/poland/flowers/roses`). A wrong case 404s on Linux.
   A trailing slash is a 308 to the bare URL.

`tests/unit/catalog-category-data-flip.test.ts` is the proof that crossing the floor adds the URL
with no change under `src/app/`.

## 4. The counts in the CI step summary

`generateStaticParams` of the depth-3 route writes the listing existence set to the GitHub step
summary (locally: to stdout) as one table per build:

| Column | Meaning |
|---|---|
| Shop roots | Published countries with at least one product on sale |
| Country categories / Country occasions | Pages that passed the floor |
| Category hubs / Occasion hubs | Hubs with a slug, an intro and a product somewhere |
| Occasions index | 1 when the locale has one |
| Total | Every listing URL this build emitted in that locale |
| Below floor | Category and country pairs with 1 to 5 products: no URL, and the first candidates for more bouquets |

Below the table, a **warning** lists every hub whose grid shows fewer than 6 core products. The
hub still exists; the warning is the coverage signal for the core range (spec 008 §14
A-founder-2026-10-24a). A sudden drop in a column between two builds of the same data is a bug;
a drop after a catalogue change is the rule working.

## 5. Sort, pages and parameters

- Sort is a plain `GET` form: "Our order" (the order we chose; never called bestsellers),
  price low to high, price high to low. It works with JavaScript off.
- 24 products per page, `?page=N`; `?page=1` redirects to the bare URL.
- Route files never read the query string. A request with `?sort=`, `?page=` or a facet name is
  rewritten (`src/lib/listing-rewrites.ts`) to the internal `/{locale}/_query/…` route, which is
  the only one that does. The address the visitor sees does not change.

## 6. Owed before a country goes live

- **A VoiceOver pass on the country shop root** (spec 008 §8): one walk with VoiceOver on macOS
  Safari, keyboard only, over `/en/poland/flowers`: the headings, the sort form (choose, submit),
  one card, the pagination. **Not yet run.** Record the date, the browser and what was found
  here.
- **A `/seo-audit` run over the listing set** (spec 008 §11), after the indexing flip, with the
  Search Console coverage per folder.

## 7. Pitfalls

- **Never curl a mis-cased URL against a local `pnpm start` you are still measuring** (from
  TASK-110/111). On macOS (APFS, case-insensitive), `/en/poland/Flowers/roses` can answer 200
  and then write its 404 over the real page's prerendered HTML in `.next/server/app/`, so
  `/en/poland/flowers` serves "Page not found" until you build again. Linux (CI, Railway) is case
  sensitive and unaffected, which is why the casing e2e cases skip on darwin.
- **A page and its artboard drift.** `tests/unit/listing-artboard-parity.test.tsx` renders the
  six page types and checks their block order and copy against `docs/design/wireframes/`. When a
  ruling changes the page on purpose, redraw the artboard or record the difference in the
  `docs/design/README.md` table of differences.

## 8. Related

`docs/runbooks/catalogue.md` · `docs/runbooks/seed-catalogue.md` ·
`docs/runbooks/sitemap-or-robots-broken.md` · `docs/runbooks/visual-baselines.md` ·
`specs/008-country-shop-category-occasion-pages.md`
