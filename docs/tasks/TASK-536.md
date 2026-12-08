# TASK-536 — Search snippets and small display fixes

Row: `TASKS.md` → TASK-536. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-536`; keep it current by editing this file, not the row.

## Binding

Fix the defects named in the row, each exactly as `docs/audits/qa-2026-12-08.md` records it (evidence, URL, viewport, owning file). Specs: `specs/003-i18n-foundation.md`, `specs/012b-cms.md` AC-34, `specs/048-business-gifting.md`; SEO; bug in merged work. Ranking is priority 1: titles and descriptions stay server-rendered and equal across bots and people. Each fixed QA id gets a test that fails on main and passes after the fix. Founder request 2026-12-08: "each and every bug is gone". Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-08, spec text owed (to the orchestrator):** three fixes the work order asked for replace spec wording, and no spec amendment is in this PR (the implementer may not write a ruling into a spec). (1) QA-19: spec 009 AC-36 says the PDP `<title>` "equals `{name}: {descriptor}`"; it is now "{name}: {descriptor}, delivered in {country}" (`product.seo.title`). (2) QA-18: spec 004 §14 A23 clause 12 / AC-38 (N1 on the PDP) and spec 009 §14's pointer ("the `-product` route's meta description reuses `shop.root.demoNotice`"); the description is now `product.seo.description` around the product's own leading sentences, and `shop.root.demoNotice` is deleted (no consumer left). (3) QA-17: spec 003 §14 A1's money ruling ("CLDR `en-150` renders GBP as `45.00 £`. Accepted; any per-currency display override belongs in `src/config/currencies.ts`"); the override is a placement rule in the one renderer for English tags, because the defect is per language, not per currency. Each needs an amendment line from the spec writer or the orchestrator. Open.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 06:10 QA-20 and QA-17 fixed, tests red on main, green here (238b86d80).
- 06:20 QA-18 and QA-19: product title and description, `descriptionWithin()`, new keys (df8f8290b).
- 06:24 QA-22 corporate copy, QA-29 decline h1 (996c4d1bd); 06:27 QA-31 runbook (f7ad0d077).
- 06:35 gates and clean-env build green; PR ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR https://github.com/itsahmeds/flowers-overseas/pull/637. **Fixed:** QA-17 (`en` money puts the sign first: "about £39.24, US$50.96 or PLN 207.77"; `src/modules/i18n/money-format.ts`), QA-18 and QA-19 (PDP title "{name}: {descriptor}, delivered in {country}", description "{name}, delivered by hand in {country}. {lead}" within 155 characters, never cutting a sentence; `src/app/[locale]/product-route.tsx`, `src/modules/seo/metadata.ts` `descriptionWithin`), QA-20 (`transactionalMetadata` and `unlistedPageMetadata` reset the layout's error description with `description: null`; checkout and its confirmation use `unlistedPageMetadata`), QA-22 (`content/pages/en/business.md`: no sentence names the form, an optional block or ordering now), QA-29 (the decline legend is the page's `<h1>`), QA-31 (`docs/runbooks/local-setup.md` §4.1, `.env.example` header and `RISK_HASH_KEY` comment). **As specified, unchanged:** QA-21 (spec 009 AC-18: no `Product`/`Offer` on a Phase 0 PDP; `productOfferNode()` emits only behind its gate, with the visible price); QA-23 (spec 003 §14 A-founder-2026-10-14c clause 2: the switcher lists `shownLocales()`, and on a hidden locale's own page the page's locale is absent; `shownLocales()` already reads the `locale.*` overlay from PR 626, pinned by `tests/unit/cms-overlays.test.ts` AC-34; the "Beta" marker is `plan/03` §6's 5 % rule; Deutsch and Polski appear when an admin turns `locale.de`/`locale.pl` on); QA-25 (spec 045 §13 Q18 and AC-39: with no country, search and the hubs list only `coreRange(locale)`). **Tests (unit, 5 new files, 7 changed):** `transactional-description`, `product-meta-description` (rewritten), `vendor-decline-heading`, `business-page-copy`, `local-setup-runbook`; `i18n-format`, `product-equivalents`, `seo-metadata`, `head-titles`, `i18n-check`, `basket-seo`, `tracking-page`; the shared `currencies` fixture's `en-150` rows. Built site: 2,352 PDPs, titles and descriptions distinct within each locale (`en` and `en-gb` share copy, so 1,764 distinct titles). **New keys** (en human, de/pl machine, unreviewed): `product.seo.title`, `product.seo.description`; deleted: `shop.root.demoNotice`. **Carry-forwards:** the spec amendments under Escalations; `/en` product visual baselines with an equivalents line change (sign first); `tests/e2e/head-dash-scan.spec.ts` pins the new Amber Hour title. **Pre-existing reds on main, not touched:** `tests/unit/tracking-page.test.tsx` "formats the amount and the date in the page locale (pl, de)" (the `pl` copy now reads "Zwrócono"), `tests/unit/pages-check.test.ts` (banned words in `content/legal/pl/*`); `tests/unit/i18n-check.test.ts` needs `--testTimeout=60000` on a loaded laptop.
