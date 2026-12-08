# TASK-555 — Account entry points never built (found by TASK-343): the `live` confirmation's "Save to my account" nudge above the cancel line for a buyer without a session (spec 018 AC-52, T-52, its return path per AC-50), and the header and footer account links that show only while flag `account` is on (AC-34's header half); also RoPA row 47's pointer to the buyer account row (now 52)

Row: `TASKS.md` → TASK-555. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-555`; keep it current by editing this file, not the row.

## Binding

No row owned spec 018 AC-52; TASK-343 (PR 690) found the nudge and the header and footer account links unbuilt, so its AC-34 checks pass only because the elements are absent. Build: (1) AC-52, the `live` confirmation nudge for a buyer without a session, above the cancel line (the cancel line stays the last element of `<main>`, AC-9), "Save to my account" sending only the action and the draft cookie and T14 to the order's email, with AC-50's return path; (2) the header and footer account links, present only while flag `account` is on (AC-34) and absent otherwise; (3) fix `docs/compliance/ropa.md` row 47's pointer to the buyer account row (now 52). Match the confirmation and account boards in `docs/design/`; if a board for the nudge or the header link is missing, build the server side, stop before the markup and say so. Founder rules: no partner or florist-acceptance wording, no refund or failure framing on the confirmation. Then flip TASK-343's AC-34 checks so they fail with the nudge or links removed. Work order `.claude/state/wo-1208.md`.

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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
