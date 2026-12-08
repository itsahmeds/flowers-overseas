# TASK-398 — No country in code, click targets and copy: the source scan for destination ISO and country-name literals, the new-country fixture build with no `src/` change, the activation counts from the home to a product page and checkout, and the copy key-set diff with the founder's approvals

Row: `TASKS.md` → TASK-398. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-398`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Founder 2026-10-24: "shop ok", "apply shop", "b" (no price before a country; a country must be chosen before any priced page), "trust" ("our florist" stays), "2" (trust bar option 2), "trust copy ok". Countries are data: no code names a country (AC-73).
- **Spec and design are on `main`:** spec 004 §14 A-founder-2026-10-24a (PR 391, with its pointers in specs 005, 007, 008, 009, 010, 011, 012b, 043) and the commerce boards (PR 372). Match the artboards named under Read pixel for pixel; `docs/design/README.md`'s "commerce structure leads the code" row lists the board escalations, and this task removes its part of that row.
- **Self-review (founder 2026-10-22):** `## Self-review` in the PR with every owned AC at file:line and its test, the mutation that turned each AC assertion red, and the awkward cases where the class keeps the breaker. CI green on the head SHA.
- **Copy headroom is zero (spec 003 A17, AC-112):** add only keys from the amendment's i18n table that this PR renders; each new key on an indexable page needs the founder's `record-approval` on the branch before merge; never set `reviewed: true` yourself; print `i18n:check`'s `en-gb` share before and after. No em dash anywhere.
- AC-73: the source scan over `src/` (excluding registry data, `messages/`, generated files and tests) finds no destination ISO literal and no country-name literal; `DEMO_DESTINATION_ISO2` and `DATED_DESTINATION` exist nowhere; a fixture registry adding a new shop country with prices and florists shows it in the build, the picker, the chooser and the Destinations panel with no `src/` change. Spec 045's default search destination is in scope only if spec 045 is published by then.
- AC-108: activation counts on a first visit and with `fo_dest` (open fixture, CI build, payment mocked): card then country to a priced product page; one activation to checkout step 1; at most 7 to payment at 390. Needs the basket and checkout (TASK-349, spec 010); if the counts fail, the founder decides (item 9).
- AC-112: `messages/en.json` against `main` gains exactly the rendered keys and loses exactly the listed ones; every new key outside `email` is founder-reviewed at the head.
- Class: review-only (scans and counts).

## Read

- `specs/004-design-system-layout.md` §14 A-founder-2026-10-24a items 9, 13, "i18n and copy", AC-73, AC-108, AC-112
- `docs/codebase-map.md`

## Carry-forwards

_None recorded._

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-08, AC-108 (item 9), to the founder via the orchestrator: checkout step 1 opens with no delivery date chosen ("Pick any date to see how it works"), so the buyer presses a date: the 390 purchase from `/en` takes **8** activations on a first visit (limit 7) and **7** with `fo_dest` (limit 6). Every other count meets the spec (product page 2 / 1, step 1 3 / 2, at 1440 and 390). Options: preselect the earliest open date on step 1 (or carry the product page's date), or accept 8. The three affected tests in `tests/e2e/activation-counts.spec.ts` carry `test.fail()`, so they turn red the day the date arrives selected. `open`.
- 2026-12-08, AC-73 wording: "no file under `src/` changed" cannot hold literally while the registry data the spec itself excludes from the scan (`src/config/countries.ts`, `src/config/catalogue/*.data.ts`, generated files) lives under `src/` (spec 012b §2.2 keeps a new destination's slugs and region in the file registry; the database registry ignores a row for an unknown code). Read as "no code file under `src/` changed": the fixture build's `src/` diff is exactly `countries.ts`, `prices.data.ts` and the regenerated `corpus.generated.ts`. A database-only new country would need spec 012b to move slugs and names into `country_translation`. `open` (for the founder or a spec 012b amendment).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08 06:36: AC-73 scan (`tests/support/country-literal-scan.ts`, `tests/unit/no-country-in-code.test.ts`) red on main (12 literals), green after: corridor links derived from the registry, `DEMO_DESTINATION_ISO2` deleted, payout example and margin tab read their country from data. PR 641 draft.
- 2026-12-08 07:00: new-country fixture (`tests/fixtures/shop/new-country/`: Austria as registry rows, prices, names, a guide) built in the slot; AC-108 e2e (`tests/e2e/activation-counts.spec.ts`) and AC-112 unit (`tests/unit/commerce-copy-keys.test.ts`) written. Next: fixture `check`/`serve`, clean build, the counts against a scratch-database origin.
- 2026-12-08 07:15: fixture build checked and served; counts measured (purchase 8 and 7, escalated); clean-env build; brief and row updated.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 641. **AC-73:** `tests/support/country-literal-scan.ts` scans every `src/` `.ts`/`.tsx` for destination codes, slugs and names, its vocabulary read from the registry and every catalogue; `tests/unit/no-country-in-code.test.ts` (9 cases) was red on main with 12 literals and is green: `site-links.ts` (`DEMO_DESTINATION_ISO2` deleted; seven authored corridor rows now derived from `COUNTRIES`; a validation message naming `PL`), the admin margin tab's `?? "PL"` fallback (now the product's first country), the florist payout example's `z.literal("PL")` and `countryIso: "PL"` type and the inbox example's address country (all read `floristsConfig.payoutExample.countryIso2` through `payoutExampleCountry()`). Ten reviewed non-destination uses are listed with reasons (EEA list, payment-method buyer markets, address formats, per-country sample, statement-language, dated-occasion and payout-example data rows, the provider contract fixture, the dev gallery). T-79 mutation: `"PL"` added to `HomeComingUp.tsx`, red naming file and line. **New-country build:** `tests/fixtures/shop/new-country/` adds Austria (registry row, EUR price record, names in four catalogues, a guide from the Netherlands one); the staging build prerendered 426 Austrian pages, `/en/austria/flowers` answers 200 at EUR 46, the home picker and the chooser show its chip, the Destinations panel links `/en/send-flowers-to/austria`; the `src/` diff was only registry data and the generated corpus. **AC-108:** `tests/e2e/activation-counts.spec.ts` (9 cases, desktop project) against a local CI-shaped build with a scratch Postgres (migrated, seeded insert-only, `checkout.open` on for PL): product page 2 (1 with `fo_dest`) and step 1 3 (2) at 1440 and 390 pass; the purchase is 8 (7), over by the date press, escalated, marked `test.fail()`. T-114 mutation: an extra page before the card, red 3 vs 2. **AC-112:** `tests/unit/commerce-copy-keys.test.ts` (3 cases): the amendment's non-email keys have their table text and a human review record on the current hash; `nav.send`, `home.trending.basis` absent. T-118 mutation: `shop.price.choose` record set to `machine`, red. This PR changes no message, so the `en-gb` share is unchanged (`i18n:check` ok, prints no share line). Builds run in the slot: two fixture builds, one CI-shaped build, the clean-env staging build.

Carry-forwards: (1) the step 1 date (escalation above); (2) the home's sentence-picker and `OccasionTiles` files and their `home.sentence.*` keys still exist (TASK-386's carry-forward), so the amendment's deletion of those keys is not done; (3) `email.waitlist.*` keys are not in `messages/en.json` (the waitlist emails' copy lives in `src/modules/notifications/emails/waitlist.ts`); (4) the fixture runner lives under `tests/fixtures`, which eslint and tsc ignore.
