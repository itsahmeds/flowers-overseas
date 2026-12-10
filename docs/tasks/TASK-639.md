# TASK-639 — Product photo morph: the remaining lost-transition path

Row: `TASKS.md` → TASK-639. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-639`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### MORPH-1b: the photo morph is still lost sometimes after TASK-634 (PR 847)
- CI run 48573530600 (PR 854, base includes 847): `photo-morph.spec.ts:444` (T-8, "original", `revealed` false on the home rail card) and T-9 `:463` ("on run 1", morph did not happen) red on first try and retry. T-7 and the other T-8 cases pass. So the rAF deferral in `src/modules/ui/motion/morph.ts` `rest()` does not cover every path: find the remaining one (for example `pagereveal` arriving after the first rAF on a slow runner, the home rails' own opt-in, or a hydration order change from TASK-628's home spacing). Prove it with the trace from the failing run's artifacts (`gh run download`), fix in the motion module, keep AC-8.
- Found by: TASK-635 run, checked by the orchestrator.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/ui/motion/`, its unit tests under `tests/unit/`, `docs/tasks/TASK-639.md`, the TASK-639 row.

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

- 2026-12-10: evidence from CI run 48573530600 (`e2e-json-2`, `playwright-report-e2e-2`). T-8 `:444` "original" failed on its first try and passed on retry (the queue line said red on both: it was not). T-9 failed "on run 1" on its first try and "on run 5" on retry. Only the T-9 retry has a trace (`trace: on-first-retry`). In it, the failing arrival is the only one with a `pageError`: `InvalidStateError: Transition was aborted because of invalid state. ViewTransition opt-in disabled`, 142.9 ms after commit, while the passing "on" arrivals reveal 159 to 189 ms after commit. Chromium's source (`ViewTransitionSupplement::ResolveCrossDocumentViewTransition`, called from the `pagereveal` filter in `PageAnimator::ServiceScriptedAnimations`) reads `cross_document_opt_in_`. That value is set only when the active style updates: `WillInsertBody`, then each style recalc, and `FinishedParsing` forces one. In the product HTML (`resources/07fd0ca5…html`, 400,625 B) the `<style data-fo-morph>` sits in `<body>` at byte 86,195, and `<head>` has no opt-in. So `WillInsertBody` records "disabled". The opt-in counts only after a style update that follows the parse of that `<style>`. On the failing arrival the last inline script (byte 381,390) reports at 130.1 ms and the reveal follows 12.8 ms later, before parsing ended. On the passing arrivals the gap is at least 40 ms. `morph.ts` takes no part: its `rest()` rAF runs after the reveal in the same rendering step (`page_animator.cc`, step 6 before step 14). Fix: hoist the product page's rule into `<head>` (React 19 `<style href precedence>`), so `WillInsertBody` sees it, and `armMorph` finds it there.
- 2026-12-10: fix and tests pushed, PR 859 (draft, then ready with `ci:full`). Next: CI photo-morph green on the head SHA twice (toggle `ci:full` once for the second run).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 859. MORPH-1b is real, and its cause is the place of the rule, not `morph.ts`. Chromium resolves the inbound transition at `pagereveal` from the opt-in as the active style last computed it. The product page's `<style data-fo-morph>` sat in `<body>` (byte 86,195 of 400,625), so a first frame before the parser ended aborted the transition. The trace of CI run 48573530600 shows the abort 12.8 ms after the last inline script; Progress above has the numbers. `Gallery` now renders `<style href={morphName(id)} precedence="fo-morph">`, which React writes into `<head>`. `armMorph` finds it as `style[data-href]`; the motion module is 399 B of its 400 B Brotli (AC-1). The `data-precedence` selector measured 406 to 424 B. Tests: unit +3 (`tests/unit/morph-head.test.tsx`: the rule is in `<head>` once; `armMorph` turns that element off after the first frame and adds none, red on the old `morph.ts`; no other source file hoists a `<style>`). `interactions-morph`, `interactions-budget` and `morph-reveal` are updated for the hoisted element. The 26 unit files that render `Gallery`, a product page or `<style>` pass (536 tests). `tests/e2e/photo-morph.spec.ts` is unchanged; the browser proof is CI on the head SHA, two runs (PR description). No local build or Playwright run (work order).

Deviation: `src/modules/ui/product/Gallery.tsx` (4 lines) is outside "Only touch". It is the only place the rule is rendered, so the motion module alone could not move it.

Carry-forward: the comment in `src/app/globals.css` (motion 14, about line 1456) still names `<style data-fo-morph>`. It is out of scope here; the next task that touches that block should say "the product page's hoisted `<style>` (`MORPH_PRECEDENCE`)".
