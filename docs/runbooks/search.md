# Site search: insights, the margin preference, Cloudflare rules, the engine and stop words

Spec 045 (§2.8 to §2.10, §11, §12). Search runs in the web process (`src/modules/search/`, the
in-process engine), answers `/{locale}/{searchSegment}?q=…` (`noindex`, never cached) and
`POST /api/search/suggest`, and keeps only anonymised counts of what buyers search for. Slow search
is in `site-down.md#search-slow`.

## Reading the insights page

`/admin/search` (admin, ops and content; finance does not see it) shows what buyers searched for
in the last 7, 30 or 90 days (the tabs; 30 by default), optionally for one language and one
destination (the filters).

- **Totals.** Searches, searches with no results, the share with no results and the withheld
  queries. A search is counted once, from its first results page, when it has words and a
  destination. A search with no country chosen is not counted (the counts are kept per
  destination). Suggestions as you type are never counted.
- **Top queries** and **Top queries with no results.** At most 50 each, most searched first. A
  query shows only when it was searched at least **3 times** in the window (`k = 3`,
  `SEARCH_CONFIG.insights.minCount`), so a one-off search can never be read back. The no-results
  table is the shopping list: words buyers use that the catalogue does not answer (a flower we do
  not list, a spelling the search does not know, a word for an occasion we do not tag).
- **Withheld.** A query is stored only when it has 2 to 40 characters, 1 to 4 words, letters only
  (no digit), no word over 20 letters, and, with two or more words, at least one word the catalogue
  knows (`isStorableQuery`). Anything else (a name, an address, a phone number, an email address)
  is counted as withheld and its words are dropped in memory, never written. A high withheld share
  is normal; it is not an error.
- **Freshness.** The web process counts in memory and writes every 60 seconds and when it shuts
  down, so the page is at most a minute behind. A crash or a failed write loses that minute.
- **Retention.** Query rows are deleted 90 days after their day and totals 400 days after, by the
  scheduled `retention.sweep`. The counts are disposable by design: nothing else is derived from
  them, and rolling back migration `0064_search_insights` drops them with no loss that matters.
- **Rights requests.** No stored row can single out a person (no IP address, user agent, cookie,
  session, account or time of day), so an access or erasure request is answered that we hold
  nothing linkable to them (GDPR Art. 11; RoPA row 37).
- Each opening of the page writes one `search_insights.viewed` row to the audit log, naming the
  window and the filters.

## <a id="search-insights-flush-failed"></a>`search.insights_flush_failed` (P3)

Three writes of the counts failed in a row. Search itself is unaffected; only the counts of those
minutes are lost.

1. Railway, `web` service, logs: filter on `search.insights_flush_failed`. Each line carries the
   error class and, for a database error, its SQLSTATE (never the words).
2. `55P03` (lock timeout) or `57014` (statement timeout): something held the tables. Look for a
   long migration or a manual query in the Neon console and let it finish.
3. `42P01` (no such table): the deployed code is ahead of the database. Run the migrations
   (`pnpm db:migrate` against the environment, `db/migrations/README.md`).
4. A connection error: see `database-limits.md`.
5. The alert resolves by hand in `/admin/alerts` once a `search.insights_flush` line appears again.

## <a id="search-rank-signals-failed"></a>`search.rank_signals_failed` (P3)

The `search.rank_signals` job failed three times in a row for one country (the alert's sub-key).
Pages keep the bands of the last successful run, so the shop keeps its order; a price or florist
change just does not move it yet. No buyer sees anything different.

1. Railway, worker logs: filter on `search.rank_signals_failed`. Each line carries the country,
   the failure count and the error class (never a price, payout or band).
2. `42P01` (no such table): the deployed code is ahead of the database. Run the migrations
   (`pnpm db:migrate` against the environment, `db/migrations/README.md`).
3. A connection or timeout error: see `database-limits.md`; the hourly run tries again.
4. The alert resolves by hand in `/admin/alerts` once a `search.rank_signals` line for that country
   appears again.

## Turning the margin preference off

The preference (spec 045 §2.5, "strong boost") is the global flag `ranking.margin_preference` in
`/admin/flags`, on by default. Turning it off sets every product's band to 0, so bouquets sort by
relevance, photo, curation and SKU only, and the "How we sort" text drops its margin sentence on
the next revalidation; no deploy. Turn it back on the same way. A toggle purges every country's
catalogue pages once (`catalog:{iso2}`). Before real florists price real bouquets every band is
already 0, so the switch changes nothing visible yet.

## Cloudflare: cache bypass and rate limit

Both are dashboard rules in the `flowersoverseas.com` zone, not code. The application already
answers search with `Cache-Control: private, no-store` and limits each client in the process
(60 results and 120 suggestion requests a minute, 32 searches at once); these rules stop abuse
before it reaches Railway.

1. **Cache bypass.** **Caching**, **Cache Rules**, **Create rule**: name `search: bypass`; when the
   URI path matches `/*/search*`, `/*/suche*`, `/*/szukaj*` or starts with `/api/search/`; action
   **Bypass cache**. Deploy, then open `/en/search?q=roses` twice and check that the response
   header `cf-cache-status` is `BYPASS` or `DYNAMIC`, never `HIT`.
2. **Rate limit.** **Security**, **WAF**, **Rate limiting rules**, **Create rule**: name
   `search: rate limit`; the same paths; characteristics **IP**; 120 requests a minute, or the
   nearest period the plan offers (20 per 10 seconds where only 10 seconds is offered, 🔍 check
   the plan's options); action **Block**. Cloudflare's free plan keeps no request logs we can
   read, so this adds no processor (RoPA row 18).
3. Railway's HTTP logs may record request paths with their query strings, which is where a typed
   word could appear outside our code. Check the retention Railway shows in the service's log
   settings and record it here when confirmed (🔍).

## When to switch the engine

Search runs on the in-process index (`memoryEngine`). Switch to a Postgres engine (`unaccent`,
`pg_trgm` and a `search_document` table, a later task under spec 045's interface) when any of
these holds for a week on production:

- more than 20,000 (product, locale) documents (`/api/health`'s `searchIndexDocuments`);
- an index build over 2 seconds (the `search.index_built` log line's `duration_ms`);
- the index over 64 MB of memory;
- more than one web replica serving search;
- search p95 server time over the budget (`search.request`'s `duration_ms`), with the load
  explained by search.

A hosted engine (Meilisearch, Typesense) is considered only if the Postgres engine misses the
budget: it would be a new processor receiving every query.

## Adding a locale's stop words

Stop words and stem rules are keyed by language in `src/config/search.ts`
(`SEARCH_CONFIG.stopWords`, `SEARCH_CONFIG.stemRules`). For a new launch language:

1. Add a closed list of the language's small words (for, the, with, and the like) under its
   language code, as authored, with diacritics; the engine normalises them.
2. Add its stem rules, longest suffix first; a stem keeps at least 3 letters.
3. `pnpm vitest run tests/unit/search-config.test.ts` asserts every launch locale's language has
   both lists; add fixture queries for the language to the search tests.
4. A language with no lists still works: its words are normalised and prefix matched, with no
   stop words and no stemming.
