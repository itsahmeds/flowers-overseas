# Runbook: corridor content (the country guides and the all-destinations hub)

| Field | Value |
|---|---|
| Severity | not an incident: the routine procedure for every country guide, plus the four failures below |
| Detect | a red `corridor-check` or `unit` job; a corridor URL that 404s; a guide stuck at `noindex` |
| Owner | founder (author of English); the per-locale native reviewer (`plan/13` B12) for review |
| Last tested | 2026-12-09 (spec 007 close, TASK-095) |

Spec 007 is the contract. A **corridor page** is `/{locale}/{destinations}/{country}`
(`/en/send-flowers-to/<country>`); the **hub** is `/{locale}/{destinations}`. Both are rendered by
`src/modules/geo/ui/` through the shared route files (`docs/architecture.md` §2). Nothing here needs
a database: the guides are files, the country flags are `src/config/countries.ts`, and the review
answer comes from the ledger (`docs/runbooks/i18n-translations.md`, "Review lives in the ledger").

## 0. The five-second model

- **One file per (country, locale, state)**: `content/corridors/{locale}/{iso2}-{state}.md`,
  `state` is `guide` (every destination today) or `live`. YAML frontmatter is the structured half
  (`seoTitle` ≤ 60, `seoDescription` ≤ 155, `h1`, `intro` 120 to 200 words, `faq` 8 to 12 items,
  `localFlowers`, `taboos`, `relatedIso2`, `source: human`, `version`, `updatedAt`); the markdown
  body is the guide, at least 600 words. `en-gb` may `extends: en` and override title, description
  and at least two FAQ answers.
- **A URL exists** only when the country is published (`status: "live"` or `guidePublished`) **and**
  a parsed file exists for that locale. Otherwise there is no URL at all: a 404, never a thin page.
- **The state** is `live` only when the registry says live **and** a florist is active **and** the
  country's `operations` block is complete **and** a `live` file exists (`corridorState()`).
  Anything less renders the guide state: no price, no cutoff, no date, no same-day claim.
- **Indexable** only when the page exists, the file is approved in the ledger, the locale is
  ≤ 5 % unreviewed (`isLocaleIndexable()`) and the deployment is production on the canonical host
  (`isIndexingEnvironment()`). Otherwise `noindex,follow` and out of every sitemap.

## 1. Editing a guide

1. Edit the file. Write in our first-person voice; never name a florist, a partner, a count of
   florists or a review; no price literal (prices are data); in a `guide` file no delivery time,
   cutoff, delivery date, same-day or delivery-photo claim.
2. `pnpm corridor:check` (one line per problem: file, field, rule) and fix every line.
3. `pnpm corridor:index` regenerates `src/modules/geo/content/corpus.generated.ts`, the typed index
   the page reads. A guide edited without it serves the previous text, and
   `tests/unit/corridor-corpus-index.test.ts` fails.
4. Bump `version` and `updatedAt` (`updatedAt` is the sitemap's `<lastmod>`, never "now").
5. The edit changes the file's text hash, so its approval no longer matches and the page drops to
   `noindex` until it is approved again in the ledger (`/admin/translations`, or an `import` row in
   `seed/data/attestations.json` plus `pnpm review:index`).

## 2. Reading a `corridor:check` failure

Each line names the rule (`CORRIDOR_CHECK_RULES` in `scripts/corridor-check.ts`); one failing
fixture per rule is in `scripts/corridor-check-cases.ts`. The common ones:

| Rule | What to do |
|---|---|
| `token-distinctness` | the body is less than 0.80 shingle-distinct from another guide in the same locale: rewrite the shared passages, do not shuffle sentences (spec 007 §14 A4) |
| `own-slug-in-body` / `other-country-in-body` | the country's own URL slug, or another destination's name, is in the body: the fleurop.de failure (`plan/02` §15) |
| `guide-claims` | a guide file promises a time, a cutoff, a date, a florist count, a rating, a review or a delivery photo (`src/config/honesty.ts` `CLAIM_PATTERNS`, the same list the served sweep reads) |
| `price-literal` / `scale-claim` | a number with a currency, or "200+ florists": remove it |
| `faq-country-specific` | fewer than half the questions name the country, a city, its language, its currency or one of its occasions |
| `en-gb-overrides` | an `en-gb` file that `extends: en` overrides fewer than title, description and two answers |

## 3. Publishing a destination (a data flip)

1. The `en` (and `en-gb`) guide files exist and pass `corridor:check`.
2. Set `guidePublished: true` for the country in `src/config/countries.ts` (later: the country row
   in admin, spec 012b). No file under `src/app/` changes: the URL, its sitemap row, its hreflang
   entry and its links from the hub, the finder and the footer appear from the same predicate
   (spec 007 AC-7).
3. Depublishing is the same flip back: the URL 404s and every link and sitemap row disappears.
   Once a URL has been indexed, removing it needs a `410` (Phase 1, spec 007 §3).

## 4. Going live in a country

The guide becomes the live page only when all four state terms hold (§0). The fourth is a
`content/corridors/{locale}/{iso2}-live.md` file; `corridor:check` refuses one for a country whose
`operations` block is incomplete. The live state prints the delivery facts, the from-price and the
shop entry with its chip row; its look is the `corridor-country-*` artboards' state B and the
`/dev/components/corridor-state-b` fixture.

## 5. The gates that hold the page (spec 007 §9)

| Gate | Where | What it proves |
|---|---|---|
| `pnpm corridor:check` | `corridor-check` job | AC-2: every content rule over every file |
| honesty sweep | `tests/e2e/chrome-honesty.spec.ts` (third `describe`), `tests/unit/corridor-honesty.test.ts` | AC-19: no review, rating, star, testimonial, count, partner mark or delivery-photo claim on any hub or corridor page in either state, body, head and JSON-LD; in the guide state no price, clock time, delivery date or same-day claim |
| Lighthouse | `lighthouse` job, `lighthouserc.json` entry 4, `tests/unit/lighthouse-seo-set.test.ts` | AC-25: performance, accessibility, best practices ≥ 0.95, LCP < 2 000 ms, CLS < 0.05 on the hub and one corridor per indexable locale; `categories:seo` ≥ 0.95 on that set only |
| axe | `tests/a11y/corridor.spec.ts`, `tests/a11y/destinations-hub.spec.ts` | AC-26: zero serious or critical, no exception list and no scoping, at 1440 and 390 px, both states, every launch locale with a page and `/ar-XB` |
| visual | `tests/visual/corridor.spec.ts`, `corridor-state-b.spec.ts`, `destinations-hub.spec.ts`, `pseudo-rtl.spec.ts` | AC-26: the corridor in both states and the hub at both widths, and the `/ar-XB` corridor |
| `pnpm seo:validate` | `seo-validate` job | AC-11, AC-13, AC-15: hreflang, sitemaps and schema over the real URL set |

A red honesty sweep names the page, the state and the claim. Fix the copy, never the pattern: a
copy change is the founder's (or, under the delegation, the orchestrator's) approval, not an
implementer's fix.

## 6. Failures

- **A corridor URL 404s that should exist.** Check, in order: the country's `guidePublished` or
  `status`; that the file for that locale parses (`corridor:check`); that `corpus.generated.ts` is
  current (`pnpm corridor:index --check`); that the build emitted the URL (`existence` manifest,
  spec 012b §2.3).
- **A guide stays `noindex` after the indexing flip.** Its approval does not match its current text
  (re-approve), or its locale is above 5 % unreviewed (`pnpm i18n:check` prints the share), or the
  deployment is not production on the canonical host (`isIndexingEnvironment()`).
- **The page shows a cutoff or a price while the country is not operational.** It cannot from the
  template: check the four state terms (§0). A `live` file for a country whose florist has not
  agreed to a cutoff is the defect; delete it.
- **The hub lists a destination as text that should be a link.** The same existence rule as §3:
  the hub asks `corridorLinkHref()`, the predicate the finder and the footer ask.

## 7. Owed before the indexing flip (TASK-096)

- A manual VoiceOver pass on one corridor page in the guide state and on the hub, recorded here
  with its date (spec 007 §8 "Accessibility"). Not yet done.
- `/seo-audit` on production after the domain is live: `is-crawlable` and `canonical`, which the CI
  Lighthouse run skips because its build is never an indexing environment (`lighthouserc.json`
  note 4).
