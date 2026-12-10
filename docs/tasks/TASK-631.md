# TASK-631 — German and Polish shown after the no-English crawl and guard

Row: `TASKS.md` → TASK-631. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-631`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### I18N-2: the crawl and the guard before de/pl are shown (spec 003 -10c AC-54, AC-55), and the runbook
- Build AC-54 (built-site crawl finds no English on de/pl, legal pages excepted) and AC-55 (`i18n:check` guard before a locale is switched on), then switch `de` and `pl` to shown (noindex stays) once both pass. Update `docs/runbooks/i18n-translations.md` §10 to the machine-translation policy. Fix the Polish dev fixture's "18 stems" (`src/app/(dev)/dev/components/product.ts`).
- Found by: TASK-625 fixer (PR 835).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the crawl script and its test, the i18n:check guard, the locale shown flags, `docs/runbooks/i18n-translations.md`, the dev fixture, `docs/tasks/TASK-631.md`, the TASK-631 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-10, to the orchestrator: the slim language bar stands in front of the flip.** Spec 003
  §14 A-founder-2026-10-19d clause 4 (the founder's "yes yes", 2026-10-19) makes "the slim bar is
  built" a guard on showing `de` or `pl`: the task that shows them builds the one-line bar
  (`docs/design/wireframes/language-bar-{desktop,mobile}.dc.html`) and takes the modal language
  dialog off the visitor's path in the same PR as the flip, or before it. A-orchestrator-2026-12-10c
  replaces A-founder-2026-10-14c clause 4's first guard (by AC-55) and withdraws its second (A15's
  gate), but does not touch this third one, and no bar exists in `src/` (TASK-280: "the slim bar
  itself waits for the task that shows de or pl"). Building it is frontend work outside this
  brief's fence, so `shown` stays `false` here. Question: a new row for the bar (frontend, boards
  above) that merges before a one-line flip PR, or a ruling that the bar is not needed? **Open.**

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: detector moved to `scripts/i18n-english.ts`; check 12 is AC-55's guard (no English left, share not read); crawl `scripts/i18n-crawl.ts` + `tests/e2e/i18n-no-english-crawl.spec.ts` (AC-54); runbook §10/§11; payments dev fixture's tier line localised. Cheap gates 0. Next: CI with `ci:full` to read the crawl; `de`/`pl` NOT flipped yet (see Escalations: the slim bar).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #843 (partial: `de` and `pl` are **not** switched on). AC-55: check 12 of `pnpm i18n:check`
refuses a shown non-English locale while a message is identical to English (no allowed reason) or
trips the detector, and no longer reads the share; the committed `pl` passes with `pl` shown.
AC-54: `scripts/i18n-crawl.ts` + `tests/e2e/i18n-no-english-crawl.spec.ts`. CI run 48553494005 on
head `79d6308b8`: the crawl read 1918 documents (1748 prerendered in `de` and `pl`, 168 product
pages, 2 open consent panels), the count check passed, and it found **2 English text nodes**, the
same line on both locales' florist walkthrough: "Please call when you are downstairs." on
`/de/fuer-floristen/so-kommen-auftraege` and `/pl/dla-kwiaciarni/jak-przychodza-zamowienia`. It is
the sample order's `deliveryNote` in `src/config/florists.ts` (`example`), outside this brief; the
same example's card message "Happy birthday, Mama! All my love from London." is English too but
does not trip the detector. Tests: unit `i18n-crawl.test.ts` (11, new), `i18n-check.test.ts`
check 12 rewritten (6 AC-55 cases), `i18n-fifth-locale.test.tsx` (+1, AC-55 indexing half),
`payment-states-fixture.test.tsx` (+2), `i18n-drafts.test.ts` runbook case rewritten; e2e
`i18n-no-english-crawl.spec.ts` (2). The brief named `product.ts` for the "18 stems" fixture; the
literal was in `payment-states.ts`, fixed there. No local build or Playwright.

**Carry-forwards.**
- The crawl's two findings: localise the walkthrough's example order (`floristsConfig.example`
  card message and delivery note, per locale, as data) in a new row; then the crawl is green.
- The slim bar (Escalations), then a one-line flip PR: `shown: true` for `de` and `pl` in
  `src/config/locales.data.ts`, with the tests that pin them hidden restated.
- Visual: `payment states in pl` (step 3 now reads "18 łodyg") joins the consolidated baseline
  refresh TASK-625 handed on; the other red jobs on this run (email-buyer de/pl, seed-diff,
  sitemap fixtures, site-footer, admin-scans, info-pages contract fixtures, the de/en footer,
  header, shell and consent baselines, basket/checkout baselines) touch no file of this diff.
