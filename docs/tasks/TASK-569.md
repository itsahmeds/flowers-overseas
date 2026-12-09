# TASK-569 — Linux visual baselines refreshed on main: `lint` fails `visual:baselines --check` because PR 718 (TASK-095) committed `pseudo-rtl/ar-XB-corridor-facts.png` and `ar-XB-corridor-hero.png` for darwin only, so every other CI job skips; tonight's layout PRs also moved pages

Row: `TASKS.md` → TASK-569. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-569`; keep it current by editing this file, not the row.

## Binding

Follow `docs/runbooks/visual-baselines.md` §2 steps 3 to 7 with run 48222679681 (or a later run on main's head if that one failed). Look at every new or changed image and its diff; any image that looks wrong is a finding for the owning task, not a baseline to accept: stop and list it. Commit PNGs and the manifest in one commit naming the run id; `pnpm visual:baselines --verify` and `--check` exit 0. Say in the PR body how many images you looked at and why the changed ones moved. Work order `.claude/state/wo-1208.md`.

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
