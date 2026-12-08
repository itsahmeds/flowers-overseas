# TASK-557 — Guarantee scan reaches the FAQ and the reviewer's four words (spec 009 A-orchestrator-2026-12-09d): the A11 guarantee-text scan also reads FAQ content in four locales and refuses "fortnight", "keeps", "vase life" and "blooms for" beside a freshness claim; tests T-42 to T-45

Row: `TASKS.md` → TASK-557. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-557`; keep it current by editing this file, not the row.

## Binding

Build the implementer half of spec 009 A-orchestrator-2026-12-09d (PR 698): (1) add `fortnight`/`fortnights` to the week words and `keep`, `keeps`, `bloom`, `blooms`, `vase life` (en), `blüht`, `blühen`, `Vasenleben` (de), `kwitnie`, `kwitną` (pl) to the freshness words in `src/config/freshness-claim.ts`; window, statutory exemption and "N days a week" rule unchanged; (2) the same scan reads the FAQ scope: every `faq.*` value and `content/pages/*/help.md`, four locales; (3) T-42 and T-43 fixtures as the spec's table says, each red with its term or the FAQ reader removed. If a live FAQ or help value fails the scan, stop and escalate it (copy is not yours to change). No key or value changes. Work order `.claude/state/wo-1208.md`.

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
