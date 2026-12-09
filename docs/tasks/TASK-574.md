# TASK-574 — The 35 Linux baselines TASK-569 held back: `country-shop-mobile` photographed mid-load (blurred placeholder cards), 30 payment-state shots with an empty "Your order" thumbnail (`payment-states.spec.ts` never waits for images), 4 `laptop-*` shots that timed out on remote images after 20 s

Row: `TASKS.md` → TASK-574. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-574`; keep it current by editing this file, not the row.

## Binding

Fix the 35 held baselines listed in the row: each spec waits for its images to decode (or the visual build serves them locally) so no picture is taken mid-load; then add the `visual:baselines` label to the PR, download the run's artifact, look at every changed image and commit them with the manifest per `docs/runbooks/visual-baselines.md` §2, so `--verify` and `--check` exit 0. An image that still looks wrong is a finding, not a baseline. Work order `.claude/state/wo-1208.md`.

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

- 2026-12-10: specs fixed (`country-shop` and `payment-states` settle every image in `main`; page mode promotes started lazy images to eager for the laptop shots). Next: `visual:baselines` run on the PR, look, commit.
- 2026-12-10: run 48386860649 (145 passed): country-shop-mobile and the five laptop shots good; the 30 payment shots still had an empty box. Cause: the harness order has `sku: null`, so no photo exists to wait for. Fixture now carries `FO-BQ-001` (en-gb, pl get the photo; ar-XB has no alt by rule, so its box stays empty). Re-run 48390300174.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
