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

- **From the implementer (2026-12-10):**
  - The 10 `payment-ar-XB-{paid,being-made,on-its-way,delivered,closed}-*` baselines show the "Your order" card with an empty 84 px photo box. That is the product's rule, not a load: `ar-XB` has no alt text for any photo and alt never falls back (`altFor`), so `photo()` returns null; `ConfirmationRecap` (`src/modules/ui/checkout/ConfirmationRecap.tsx:86`) still draws the box. Whether the box should collapse when there is no photo is a checkout-UI question (specs 013/018), not this task's.
  - Run-to-run noise is not zero, as runbook §1.3 says: the checkout summary thumbnail's rounded-corner edge (112 px, x880-963 y186-290) re-rendered on a different checkout page in each run, and one pixel at x51 y140 on `payment-*-step3-declined-desktop`. Both are far under the 0.1 % threshold; §1.3's "zero" claim is stale.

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

PR 745. TASK-569's diagnosis held for two of the three groups and not the third. `country-shop-mobile`: page mode only waited for started images, so the lower lazy cards were shot as blurred placeholders; the spec now settles every image in `main`. Laptop band: `settleImages` page mode waited 20 s on started-but-deferred lazy cards (the objects answer 200 in 0.2 s); it now sets started images to `eager`, which can only move pixels of a page it would have thrown on. Payment states: nothing was loading; the harness order had `sku: null`, so there was no photo to wait for. The fixture now carries Amber Hour's `FO-BQ-001`, as `checkout-steps.ts` does, and the spec settles `main` too. Unit: 3 cases added to `tests/unit/payment-states-fixture.test.tsx` (en-gb and pl show the photo, red with `sku: null`; ar-XB has none), 23 passed. Two `visual-baselines` runs, both 145 passed: 48386860649 and 48390300174 (head `7d6afe22a`). The 16 images whose fix was only the wait came back byte-identical in both runs. I looked at 61 images: 39 new or changed in run 1 and the 22 that differed in run 2, plus diffs for every changed one. Committed from run 48390300174: 30 new payment shots, `country-shop-mobile` (390x5283 to 390x7548, the old file predated the current grid), 5 `laptop-*` (old files showed an earlier header and home), 2 sub-threshold re-renders, and the manifest. Held: none. `--verify` 0 (306 match), `--check` 0 (linux 306, darwin 93). No local build or browser.
