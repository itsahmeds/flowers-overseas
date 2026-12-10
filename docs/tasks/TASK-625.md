# TASK-625 — Machine translation fills every remaining English line in German and Polish

Row: `TASKS.md` → TASK-625. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-625`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### DEC-1: machine-translate every remaining English line in German and Polish
- Severity: P1 (launch: both languages hidden until done)
- Founder, 2026-12-10: "have an auto translator -- no need to write everything by hand". Orchestrator decision 1 in `.claude/state/decisions-1210.md` (delegated): machine translation is the policy, no human translator.
- Where: the ~45 English lines the crawl found (`.claude/state/sweep-1210/crawl/untranslated-de-pl.txt`; cookie banner, cookie page purposes, "Sympathy" in the German menu, the help page's business link, Polish "Each price includes VAT and delivery to its address.", "A funeral home", "Of which VAT 8%", and the rest), plus any key `pnpm i18n:check` or the draft CLI reports as missing in de/pl. Use the repo's own draft pipeline and meta files (machine drafts, `reviewed: false` as the pipeline marks them). Natural wording, the site's voice rules (`src/config/voice.ts`, no banned words), formal address as the existing de/pl copy uses. Also smooth the stiff Polish lines the crawl listed (DESIGN-2).
- Not in scope: legal pages (lawyer-held), turning the languages on (a later step after a crawl).
- Proof: a unit test that walks the de and pl catalogues and seed copy and finds no value equal to its English source except an allowlist of true cognates/brand names with reasons (red before, green after); i18n:check green.
- Found by: founder answer on SITE-1 / CRAWL-3 / CRAWL-4 / DESIGN-2.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `messages/de*.json`, `messages/pl*.json`, `messages/admin/` de/pl files if present, de/pl seed copy under `seed/data/`, de/pl non-legal content under `content/`, one new unit test, `docs/tasks/TASK-625.md`, the TASK-625 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: re-proved DEC-1 on main (49 English values per locale, the help page's hospital and funeral answer, 18 sympathy, funeral and All Saints' seed rows). Red test `tests/unit/i18n-no-english-de-pl.test.ts` committed first (16 of 27 cases red on the base data).
- 2026-12-10: translated every English message (73 de, 81 pl values incl. 10 smoothed Polish lines), the 18 seed rows and the help answer; policy narrowed per spec 003 A-orchestrator-2026-12-10c (`excluded` empty, `excludedSeedRows` empty); T-35 cases moved to T-53. Visual baselines rendered on the runner (run 48545842064) and not committed: about 60 Linux baselines differ, most of them `en`/`en-gb` screens other merged tasks moved, and TASK-626/627/628 are refreshing baselines in parallel (see Result).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

DEC-1 was real on main (49 English values per locale in the catalogues, the help page's hospital and funeral answer, 18 seed product rows). PR [#835](https://github.com/itsahmeds/flowers-overseas/pull/835) machine-translates them per spec 003 §14 A-orchestrator-2026-12-10c: 73 `de` and 81 `pl` message values (10 of the `pl` ones are the stiff DESIGN-2 lines), the 18 sympathy, funeral and All Saints' product rows in each locale (body, SEO title, SEO description), and the help answer in both. Meta stays `{ source: "machine", sourceHash }` (`i18n:draft --dry-run`: 0 drafted, 0 stale, no change); no record became human or reviewed; `content/legal/**` untouched; nothing turned on. `draft-policy.json`: `excluded` and `excludedSeedRows` empty, the held home line drafted, `pl` VAT keys `same-word`. Tests: unit `tests/unit/i18n-no-english-de-pl.test.ts` (T-53, 27 cases: 16 red on the base data, 27 green on the head); `tests/unit/i18n-drafts.test.ts` T-35 exclusion cases replaced by T-53's (42 green). Gates: typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check all 0. No local build or Playwright.

Carry-forwards:
- **AC-56 (per-country case keys).** Needs new keys per country and locale plus the picker and calendar code to pass `{countryIn}`; outside this brief's files. The `pl` picker and reason lines now read "Kraj dostawy: {country}. …" (smoother than ", kraj: {country}", still a label), and `delivery.picker.unavailable`, `delivery.picker.allBooked` and `product.related.label` still open with `{country}:`. A code task owns it.
- **AC-54 (built-site crawl) and AC-55 (`i18n:check` flip guard)**: script and e2e work, no task row yet.
- **Visual baselines.** The `visual` job will report the `de`/`pl` screens whose copy changed (consent settings de, header de banner, footer de, home de/pl, payment pl step 3, checkout step pl, express pl) and the e2e `basket-pl-*`/`checkout-pl-*` shots. The runner's set (run 48545842064, artifacts `visual-baselines-linux`, `e2e-baselines-linux`) also differs on about 40 `en`/`en-gb`/`ar-XB` screens this PR does not touch, so it was not committed here; one consolidated refresh after TASK-626/627/628 merge is the clean path. I looked at the consent settings (de) and payment step 3 (pl) renders: the German and Polish read correctly.
- `docs/runbooks/i18n-translations.md` §10 still describes the withdrawn native-review gate.
- `/dev/components/payments/pl/*` shows "18 stems" in English from its fixture (`src/app/(dev)/dev/components/product.ts`), a dev page only.
