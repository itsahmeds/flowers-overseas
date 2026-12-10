# TASK-634 — Product photo morph survives a busy or slow device

Row: `TASKS.md` → TASK-634. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-634`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### MORPH-1: the product photo morph is lost on a busy or slow device (spec 042 AC-8, AC-9)
- `armMorph()` in `src/modules/ui/motion/morph.ts` turns the product page's own `@view-transition` opt-in off as soon as it hydrates; when that is before the first frame (`pagereveal`), Chromium aborts the incoming transition ("ViewTransition opt-in disabled"). Five CI runs show `photo-morph.spec.ts:490` red for this reason, never the 50 ms bound. Fix in `morph.ts`: defer the first `arm(null)` until after the reveal (rAF), or leave the document's own rule alone and rely on `pageswap`'s `skipTransition()`; keep AC-8 (Back/Forward never morph). Unit test for the race; `photo-morph.spec.ts` unchanged and green in CI.
- Found by: TASK-633 fixer (PR 845, brief Escalations).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/ui/motion/morph.ts`, its unit test under `tests/unit/`, `docs/tasks/TASK-634.md`, the TASK-634 row.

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

- 2026-12-10: re-proved on main by unit test (`tests/unit/morph-reveal.test.ts`, 2 of 6 red on the old `morph.ts`: the opt-in is `not all` before any frame, on load and on `pageshow`); fix in `morph.ts` (`rest()`: `from = null`, opt-in off in the next `requestAnimationFrame` unless a card was clicked meanwhile); 6 of 6 green; PR 847. Next: CI `ci:full` on the head SHA, photo-morph job.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 847. MORPH-1 is real on main: before the fix, `tests/unit/morph-reveal.test.ts` is red 2 of 6, because the product page's opt-in is already `not all` before any frame, both on load and on `pageshow`. `armMorph()` now turns the opt-in off through `rest()`: `from = null`, then `arm(null)` in the next `requestAnimationFrame`, unless a card was clicked in between. The reveal comes before that step's animation frame callbacks, so the inbound transition is resolved with the server rule still on. A click on a non-card link still turns the opt-in off at once. `pageswap` is unchanged and skips `traverse` and every push other than the armed card's, so AC-8 still holds. Tests: unit +6 (`tests/unit/morph-reveal.test.ts`). The existing `interactions-*` morph, CSS and budget units pass (57 of 57). `tests/e2e/photo-morph.spec.ts` is unchanged, and the browser proof is CI `ci:full` on the head SHA. No local build or Playwright was run (work order). `gates:cheap` passes typecheck, lint, format, i18n, no-db and map. Its tests step is red only on 3 files that are just as red on origin/main with the old `morph.ts` and are outside this brief: `email-buyer` de/pl snapshots (22), `site-footer` operator line empty (2), `info-pages-seo-fixtures` stale JSON-LD (2). They are left for the orchestrator.
