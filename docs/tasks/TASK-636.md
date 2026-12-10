# TASK-636 — Slim language bar, then German and Polish shown

Row: `TASKS.md` → TASK-636. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-636`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### I18N-5: the slim one-line language bar (spec 003 A-founder-2026-10-19d clause 4)
- The founder's ruling of 2026-10-19 requires the slim bar before `de` or `pl` is shown; no bar exists in `src/`. Build `docs/design/wireframes/language-bar-desktop.dc.html` and `-mobile.dc.html`: shown only to visitors whose browser language matches a shown locale other than the page's; the old popup stays off. Then, in the same PR once I18N-4 is merged and the crawl is green, set `de` and `pl` shown (noindex stays; check 12 guards it).
- Found by: TASK-631 (brief Escalations).

The switch-on commit waits for TASK-635 to merge and the crawl to be green.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the language bar component and its mount in the shell, `src/config/locales.ts` shown flags, their message keys and meta, tests and baselines, `docs/tasks/TASK-636.md`, the TASK-636 row.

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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
