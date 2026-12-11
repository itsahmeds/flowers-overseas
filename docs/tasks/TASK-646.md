# TASK-646 — Screenshots refuse a page whose photos failed to load

Row: `TASKS.md` → TASK-646. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-646`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### SHOT-1: a baseline refresh can save screenshots with broken photos
- `tests/support/settle-images.ts` treats a failed image load as settled, so `visual-baselines.yml` saved `country-shop-desktop.png` with five product photos missing (run 48651115687; TASK-640 refused it). The helper must fail the screenshot when any image failed to load, naming the URLs, so a refresh can never commit a broken photo and a comparison failure says the network was to blame.
- Found by: TASK-640.

No baseline bytes change unless a committed image is itself broken (then refuse and report).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: tests/support/settle-images.ts, its unit test, docs/runbooks/visual-baselines.md, `docs/tasks/TASK-646.md`, the TASK-646 row.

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

- 2026-12-11: re-proved on main 09a9d1e33: `terminal()` resolves on `error` and the `decode()` rejection is swallowed, so a failed image returns nothing to the caller and the screenshot is taken. Unit test `tests/unit/settle-images.test.ts` written first: 5 of 10 red on main (9d9b96ab6).
- 2026-12-11: helper throws on failed images, naming every URL, together with the in-flight list; runbook §2 step 5 and §5 updated; 11 of 11 green (5bfa0b1ee). Next: cheap gates, CI `visual` on the head.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 876](https://github.com/itsahmeds/flowers-overseas/pull/876). SHOT-1 was real on main 09a9d1e33: a failed image resolved `terminal()` through its `error` event and its `decode()` rejection was swallowed, so the helper returned and the screenshot (or the refresh) went ahead. `tests/support/settle-images.ts` now collects every image that is complete with no pixels and whose `decode()` rejects (an `<img>` with no source is not counted) and throws `settleImages: N image(s) failed to load[ in \`selector\`] … the network or the media origin …`, naming every failed URL, together with the existing in-flight list in one error. Unit layer: `tests/unit/settle-images.test.ts`, 11 cases, runs the helper's browser callback in Node against stand-ins for `document`, `window` and `HTMLImageElement`; 5 of its first 10 were red on main, all 11 green after. Runbook `docs/runbooks/visual-baselines.md` §2 step 5 and §5 say what the new error means and what to do. No baseline bytes changed. No local Playwright; the `visual` job on the head is the proof that no committed visual case photographs a page with a failed image. `docs/codebase-map.md` moved by one count (the generator's output for the new test file).
