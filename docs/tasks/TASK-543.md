# TASK-543 — Old home page code out and size budgets met: delete the sentence picker, `OccasionTiles` and the other files the old home page left unused (TASK-539 item 4, about 37 files; prove each has no importer), then bring the header bytes (6,496 B against 6,144 B), Idea 6 CSS (317 B against 300 B) and the codebase map (57 KB against 20 KB) under their budgets by removing weight, never by raising a budget

Row: `TASKS.md` → TASK-543. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-543`; keep it current by editing this file, not the row.

## Binding

TASK-539's result left item 4 as a carry-forward: the sentence picker and `OccasionTiles` from the old home page, about 37 files, are unused. Delete only files with no importer (prove it with a search per file and the build). Then the three budgets red on main: header 6,496 B against 6,144 B, spec 042 Idea 6 CSS 317 B against 300 B, `docs/codebase-map.md` 57 KB against 20 KB. Meet each by removing weight; a budget change needs the orchestrator's ruling first. TASK-083 is held because its stale brief would delete the `public/media` home hero: do not touch `public/media`. Work order `.claude/state/wo-1208.md`.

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

- 2026-12-08: dead home code out (sentence picker, island chunk, `/api/send`, `OccasionTiles`,
  `occasion-model`), five unused keys deleted, tests repointed. Next: header bytes, then the map.
- 2026-12-08: header bytes 6,496 -> 6,101 B (worst of four paths): six long header class lists
  moved to `fo-*` utilities in `globals.css`. Idea 6 CSS is 293 B on main already. Next: the map.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
