# TASK-551 — Search suggestions fail axe `nested-interactive` (serious): each option of the open list holds a link (`SearchSuggest.tsx` L278-299, found by TASK-410). Make the list a proper combobox listbox whose options navigate without a nested link, keyboard and screen reader behaviour per the search spec, and turn TASK-410's expected-failure axe case into a pass

Row: `TASKS.md` → TASK-551. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-551`; keep it current by editing this file, not the row.

## Binding

TASK-410's new axe case on the open search suggestions fails `nested-interactive` (serious): each option holds a link (`src/modules/ui/search/SearchSuggest.tsx` L278-299). Rebuild the open list to the ARIA combobox pattern the search spec names (read its accessibility ACs): options are `role=option` without a nested interactive element; Enter or a click navigates to the option's URL; arrows move `aria-activedescendant`; Escape closes. JS-off search (the form submit to the results page) must still work. Keep the client JS growth to a few hundred bytes and the 44 px targets. Turn TASK-410's expected-failure axe case into a pass. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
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

- 2026-12-08 (I551): each suggestion is now the `<a role="option">` itself inside a
  `div[role=listbox]` (no nested link); TASK-410's listbox axe case loses `test.fail` and checks
  no option holds a focusable descendant plus 44 px; an e2e case for Enter and click following the
  href. Baseline build measured first (suggest chunk 1,836 B br). Next: gates, build, axe run.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 681](https://github.com/itsahmeds/flowers-overseas/pull/681). Each suggestion is the
`<a role="option" tabindex="-1">` itself in a `div[role=listbox]`, so no option holds an
interactive element; keys, `aria-activedescendant`, Escape, the live region, `isSuggestItem` and
the JS-off GET form are unchanged; no new copy keys. **a11y:** `tests/a11y/search.spec.ts`
listbox case without `test.fail`, plus no focusable descendant in any option and 44 px option
links. **e2e:** selector `a[role=option]`; a new case for Enter and click following the href.
**Budget** (clean-env staging build, `budget:client-js` exit 0): `/en` total 124.5 KB to 124.4 KB
br, every URL within budget; suggest chunk 1,836 B br before. Gates: typecheck 0, lint 0,
i18n:check 0, check:no-db 0, codebase:map --check 0, prettier on touched files 0; the four unit
files importing `SearchSuggest`: 112 of 113, the one red a 5 s timeout of the unrelated prices
case under load, green with `--testTimeout=60000`.

**Carry-forwards.** The local axe and e2e run did not complete: the first `next start` over the
staging build answered 500 (staging env has no database or R2 keys), and the `.env.example`
rebuild was stopped by the coordinator (battery, load 41). The listbox axe case and the two
e2e cases are judged by CI's `a11y` and `e2e` jobs on this PR.
