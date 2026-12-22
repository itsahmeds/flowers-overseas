# TASK-678 — Legal page for the link building service

Row: `TASKS.md` → TASK-678. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-678`; keep it current by editing this file, not the row.

## Binding

`specs/041-trust-help-legal-pages.md` §14 A-founder-2026-12-22, clauses 1 to 4, and AC-52 (T-56).
The founder approves the exact text before merge. The pattern to copy is the referral terms page
(TASK-487): one registry row, one content file per locale, a `never` indexability policy.

Only touch: `src/config/info-pages.ts`, `src/modules/seo/indexability.ts`,
`content/legal/{en,en-gb,de,pl}/{link-building,imprint}.md`, the generated corpus and review
index, the tests that pin the page list, `docs/codebase-map/`, this brief and the TASK-678 row.

## Read

- `specs/041-trust-help-legal-pages.md` §14 A-founder-2026-12-22
- `src/config/info-pages.ts`, `src/modules/content/legal.ts`, `content/legal/en/referral.md`
- `tests/unit/referrals-terms.test.tsx`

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
