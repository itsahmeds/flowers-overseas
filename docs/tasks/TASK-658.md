# TASK-658 — Registry at 28: the 21 destinations as data, four regions, unpriced demo destinations safe in every builder, names and the waiting-list state key

Row: `TASKS.md` → TASK-658. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-658`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **ACs owned:** AC-1, AC-2, AC-3 (pricing half: `prices.data.ts` throws for a `live` destination with no record and for a record naming a non-destination; loads with the 21 unpriced), AC-4.
- **The 21 rows** in `src/config/countries.ts`: AT, BE, BG, HR, CY, CZ, DK, EE, FI, GR, HU, IE, LV, LT, LU, MT, PT, SK, SI, SE, GB; `status: "demo"`, `sortWeight: 0`, `guidePublished: false`, `nameKey`, `inKey`, the region of §2.6, the four slugs of Appendix C (binding data); no `citiesKey`, no `operations`.
- **Regions:** `countryRegions` = `westernEurope`, `northernEurope`, `southernEurope`, `centralEasternEurope`, in that order, membership exactly §2.6 (decision `docs/decisions/2026-12-11-destination-regions.md`). The three old region keys go. Change `src/modules/geo/hub.ts` only as far as it must to keep rendering four regions; the hub's redesign is TASK-662.
- **Guide-only is not a field:** a `demo` destination with no pricing record. `prices.data.ts`'s cross-check becomes §2.1 bullet 3. Add the facts file's "no stranger" refinement (TASK-657 left it).
- **No builder throws for an unpriced destination** (§2.1 bullet 4): shop root and listing existence, the merchant feed (`src/modules/catalog/merchantFeed.ts`), the catalogue static index, the sitemaps, the search sources (`src/modules/search/source.ts`), the mega menu, the home, the hub, the chooser, the occasion hubs, the seed plan, `/api/prices/{locale}/{iso2}` (404). Each answers "nothing here" through the existence predicates (`shopRootExists()`) rather than calling `destinationPricingFor()`.
- **State words (A-orchestrator-2026-12-11a item 1):** `destinationStateKey` returns `destinations.state.waitingList` ("Waiting list open") for a non-live destination with no pricing record; the six priced demo destinations keep "Ordering opens soon". If reading pricing from `src/config/countries.ts` makes an import cycle, put the decision in `src/modules/geo` and say so in `## Result`.
- **Keys:** `destinations.{at,be,bg,hr,cy,cz,dk,ee,fi,gr,hu,ie,lv,lt,lu,mt,pt,sk,si,se,gb}.{name,in}` (Appendix A `en`; `de`/`pl` from `pnpm i18n:draft`, checked against Appendix C's reference forms), `destinationsHub.region.*` (four), `destinations.state.waitingList`. All four catalogues, ICU parity.
- `pnpm corridor:check` stays green over the 14 committed files with 28 destinations: TASK-659's masking and the GB reader terms land first. `pnpm seed:check` stays green.
- **Deploy note.** Until TASK-661 to TASK-664 merge, the old home, header and hub show the larger registry on staging; dispatch them as soon as this merges and promote no production release in between.
- Tests: T-01, T-02 (repo scan of `src/modules`, `src/app`, `src/lib` for the 21 codes and `en` names, red with `"AT"` in a component), T-03 pricing half, T-04 (integration: each of the 21 in four locales, every named builder over the committed registry).
- **Only touch:** `src/config/countries.ts`, `src/config/destination-facts.data.ts` (refinement), `src/config/catalogue/prices.data.ts`, the AC-4 builders only where they read pricing for every registry country (`src/modules/catalog/*.ts`, `src/modules/search/source.ts`, the sitemap builders, `src/modules/geo/calendar-days/provider.ts`, `src/modules/geo/hub.ts` minimally, `src/app/api/prices/[locale]/[iso2]/`), `seed/plan.ts` (pricing reads only), `messages/{en,en-gb,de,pl}.json`, the review ledger through its script, `tests/unit/countries-config.test.ts`, `tests/unit/country-registry.test.ts`, new unit tests for T-02 and T-03, `tests/integration/guide-only-builders.test.ts` (new), fixtures under `tests/fixtures/` that list the registry, the codebase map, `docs/tasks/TASK-658.md`, the TASK-658 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §1, §2.1, §2.6, §5.1, §5.2, §7, §9 AC-1 to AC-4, §10 T-01 to T-04, Appendix A, Appendix C
- `docs/codebase-map.md`, then only the area file the task touches
- `src/config/countries.ts`, `src/config/catalogue/prices.data.ts`, `src/modules/catalog/shop.ts`

## Carry-forwards

One dated bullet per `/review`, newest last.

_None recorded._

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-12: 21 registry rows and four regions in `src/config/countries.ts`, `prices.data.ts` cross-check as `assertPricingCoversRegistry` (live needs a record, records name registry codes), `destinationStateKey` moved to `src/modules/geo/destination-state.ts` (pricing read would be a load-time cycle) with `destinations.state.waitingList`, names, in-forms and region keys in four catalogues plus admin names. Tests: countries-config (T-01), `more-destinations-no-code` (T-02), `destination-pricing-registry` (T-03), `guide-only-builders` (T-04). Built with TASK-657 in one PR (#895).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #895 (with TASK-657). 28 destinations and spec 051 §2.6's four regions in `src/config/countries.ts`; `assertPricingCoversRegistry` in `prices.data.ts` (live needs a record, a record names a registry code, demo without one is guide-only); `destinationStateKey` moved to `src/modules/geo/destination-state.ts` (`countries.ts` cannot import `prices.data.ts`: load-time cycle; on the cutover scan's allow list with that reason) and a guide-only destination reads `destinations.state.waitingList`; `scripts/catalogue-check.ts` holds live and priced-demo destinations to the price rules, so `seed:check` stays clean. No builder read pricing for every registry country, so AC-4 needed no builder change; `src/modules/geo/hub.ts` now draws every populated region when the locale links anything, so Northern Europe is listed and the page lists what it counts. Tests: unit T-01 in `countries-config`, T-02 `more-destinations-no-code` (4), T-03 `destination-pricing-registry` (7); integration T-04 `guide-only-builders` (11, green in CI); expectations updated to 28 in about 22 unit files, 4 e2e specs (`home`, `state-once`, `country-chooser`, `destinations-hub`) and `tests/a11y/destinations-hub.spec.ts` (four region headings). Mutation red runs and breaker cases are in the PR self-review. Remaining red owned elsewhere: TASK-661 the header byte budget (6,152 to 6,185 B against 6,144, not loosened) and the home block; TASK-661/662 the screenshot baselines (`visual`, `basket-gates`, `checkout-gates`). Carry-forwards: TASK-662 the hub phone line ("28 countries, each with a guide") and the per-row "Waiting list open" on the hub and delivery info page (they read the corridor state); the guide tasks owe the 21 their `occasion-country.json` rows (`seed-dataset` now checks the priced set).
