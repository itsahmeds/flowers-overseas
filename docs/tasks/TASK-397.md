# TASK-397 — Commerce crawl gates: core products only before a country, no money on any country-less page, every priced link through the chooser, no basket, checkout or search form without a country, the same HTML for everyone (bots, cookies, headers), plus the Lighthouse, axe and visual run over the commerce boards

Row: `TASKS.md` → TASK-397. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-397`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Founder 2026-10-24: "shop ok", "apply shop", "b" (no price before a country; a country must be chosen before any priced page), "trust" ("our florist" stays), "2" (trust bar option 2), "trust copy ok". Countries are data: no code names a country (AC-73).
- **Spec and design are on `main`:** spec 004 §14 A-founder-2026-10-24a (PR 391, with its pointers in specs 005, 007, 008, 009, 010, 011, 012b, 043) and the commerce boards (PR 372). Match the artboards named under Read pixel for pixel; `docs/design/README.md`'s "commerce structure leads the code" row lists the board escalations, and this task removes its part of that row.
- **Self-review (founder 2026-10-22):** `## Self-review` in the PR with every owned AC at file:line and its test, the mutation that turned each AC assertion red, and the awkward cases where the class keeps the breaker. CI green on the head SHA.
- **Copy headroom is zero (spec 003 A17, AC-112):** add only keys from the amendment's i18n table that this PR renders; each new key on an indexable page needs the founder's `record-approval` on the branch before merge; never set `reviewed: true` yourself; print `i18n:check`'s `en-gb` share before and after. No em dash anywhere.
- The spec's one gates task (Lighthouse, axe, visual and the honesty sweep run once here): AC-74 (country-less pages hold only `coreRange()` products; the local special only on its country's listings, two-open fixture), AC-75 (no money, currency, inclusive label or equivalents in the header or `<main>` of any country-less page; `noMoney` once; no amount in JSON-LD, meta, OG or sitemaps; AC-53 re-run), AC-76 (every priced target from a country-less page is a chooser path with `rel="nofollow"` and no query string; links naming their country go direct; country-less targets plain), AC-87 (no basket, checkout or add-to-basket form on a country-less page; the header search through the chooser with `next=search` once spec 045 is published), AC-91 (bodies byte-identical across user agents, cookies and geo/language headers; no `Vary`, no `Set-Cookie` on cached routes; the same prebuilt route table as `main`).
- Class: review-only (tests and gates). A defect found in a price or cookie path becomes a new row, not a fix here.

## Read

- `specs/004-design-system-layout.md` §14 A-founder-2026-10-24a items 2, 3, "SEO", AC-74 to AC-76, AC-87, AC-91
- `docs/codebase-map.md` (the e2e crawl helpers)
- `docs/codebase-map.md`

## Carry-forwards

- 2026-12-02 (TASK-397): the served-HTML half (`tests/e2e/commerce-crawl-gates.spec.ts`, `tests/a11y/chooser.spec.ts`) was written for CI and not run locally (no build in this task). If its first CI run is red on a reader detail rather than a defect (an info page's banner, the 404 document's shape), fix the reader in a follow-up commit on this branch; a red on money, a link or a form is a defect and gets its own row.
- 2026-12-02 (TASK-397): AC-91's "the build lists the same routes as prebuilt as `main`" is checked as "every cached commerce route in the sweep is in the build's prerender manifest" (the e2e reads `.next/prerender-manifest.json`; CI has no `main` manifest to diff against). A true diff against `main` needs CI to keep `main`'s manifest as an artefact.
- 2026-12-02 (TASK-397): the sweep runs with every flag at its committed value. With `plan` pages (TASK-482) or express checkout switched on, the gates still apply (plan is a priced kind; `/api/checkout` is a purchase target), but no fixture turns them on here. Visual baselines for the chooser page need a local build in the build slot; none were taken (the chooser is `noindex`; axe covers it in `tests/a11y/chooser.spec.ts`).

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-02 (TASK-397): AC-75 says `shop.hub.noMoney` "occurs exactly once" on every country-less page, and item 2 lists the occasions index, the destinations hub, info and legal pages and the 404 among them; item 2 also places the line "beside the picker or above the first grid", which those pages do not have. Today the line is on the home and every hub (once) and on none of the others. The gate asserts exactly once where the page has a picker or a grid (home, hubs) and at most once elsewhere. To: the orchestrator, in the PR. Answer: `open` (the default binds; no defect row opened).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: unit sweep (`tests/unit/commerce-crawl-gates.test.tsx`) and readers (`tests/support/commerce-crawl.ts`) green, today's data and the two-open fixture; e2e crawl and chooser axe written for CI; every gate's mutation run red; draft PR 606.

## Result

PR 606. Unit: `tests/unit/commerce-crawl-gates.test.tsx`, 24 cases, renders every country-less page of the commerce structure in `en` and `en-gb` (the out-of-context header with menu, selector and search; the home's product sections; every category and occasion hub; the occasions index; the destinations hub; the chooser) from the real view models, with today's data and with spec 004's two-open fixture (the first two shop countries open, one core product with no florist in the second, one non-core product sold only in the first), and asserts AC-74 (every card in `coreRange()`, the lost product and the special absent, the special labelled on its own country's shop root), AC-75 (no money, currency, inclusive label, equivalents, slots or priced card in the header or `<main>`; the price box and action line; `shop.hub.noMoney` once; no amount in any `ItemList`; AC-53 on the home's cards), AC-76 (every chooser link `nofollow`, path-only, with a `next` of item 3's shapes; every direct link to a priced page names its country; no product page directly; hub links plain), AC-87 (no form or `formaction` to the basket, the checkout or `/api/send`; the header search a GET to the search path with `q` and no `to`; the start post refused without a country) and AC-91's source scans (no user-agent read under `src/`, no `cookies()`, `headers()` or `searchParams` in a prebuilt route under `[locale]`, no geo or language header in the country-less read path). E2E (CI): `tests/e2e/commerce-crawl-gates.spec.ts` repeats AC-75/76/87 over the served HTML of the same pages plus the info pages, country-less search and the 404, scans `<meta>`, Open Graph, the title and every sitemap for amounts, and checks AC-91's bodies across Googlebot and Chrome user agents, every site cookie, `Accept-Language` and `cf-ipcountry`, with no `Vary` on a visitor header and no `Set-Cookie` on cached routes, and the cached routes in the prerender manifest. A11y (CI): `tests/a11y/chooser.spec.ts`. Lighthouse already covers the commerce pages (`tests/fixtures/seo/lighthouse-urls.json`). No defect found with today's data; no new row. No build was run.
