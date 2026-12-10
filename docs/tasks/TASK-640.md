# TASK-640 — Combined screenshot refresh after the 12-10 builds

Row: `TASKS.md` → TASK-640. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-640`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### BASE-1: one combined screenshot refresh after the 12-10 builds
- Refresh every stale baseline (visual, consent-active, e2e baseline cases) through `.github/workflows/visual-baselines.yml` with `e2e` inputs, after TASK-636 part 2 (de/pl shown) and TASK-639 merge. Known stale: pl basket and checkout, /de consent sheet and panel, /de and /pl footer and header with notice bar, `listing-mobile`, payment pl and ar-XB mobile, the four hub/category phone boards (44 px chips), product page boards (TASK-627), picker row. Look at every image; refuse any that shows a layout fault rather than a planned change (that becomes a finding). Rendering-noise-only diffs keep their bytes.

Start after TASK-636 part 2 and TASK-639 merge.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: baseline images, the visual manifest, the e2e sha256 list, `docs/tasks/TASK-640.md`, the TASK-640 row.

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

- 2026-12-11: worktree on origin/main 4c903f35d; draft PR opened with `ci:full` to read which visual, consent-active and e2e screenshot cases fail on main's base. Next: render through `visual-baselines.yml` with `e2e` inputs, look at every image.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
