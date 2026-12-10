# TASK-618 — Baseline workflow renders e2e screenshot cases; basket, checkout and email baselines

Row: `TASKS.md` → TASK-618. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-618`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### CF-4: basket-gates and checkout-gates have no Linux screenshot baselines, and the baseline workflow cannot make them
- Severity: P2 (CI only)
- Where: `basket-gates` L229 and `checkout-gates` L378 call `toHaveScreenshot` in e2e projects; `.github/workflows/visual-baselines.yml` renders only the visual projects. Also TASK-591's carry-forward: regenerate the `details-emails` visual baselines (TASK-588 changed them).
- Fix: let the baseline workflow render the named e2e projects' screenshot cases too (input or matrix), run it, commit the Linux baselines; both cases green in CI.
- Found by: TASK-606 fixer (PR 803) and TASK-591 fixer (PR 804), carry-forwards.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `.github/workflows/visual-baselines.yml`, the baseline image folders it writes, `tests/e2e/basket-gates*`, `tests/e2e/checkout-gates*`, `docs/tasks/TASK-618.md`, the TASK-618 row.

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

- 2026-12-10: re-proved on main (run 48488418745: `basket-gates:229` and `checkout-gates:378` fail on both e2e projects with "A snapshot doesn't exist at tests/e2e/__screenshots__/<project>/linux/…"; `visual` fails only the 6 `sign-in-express` `details-emails` shots). Workflow extended (`e2e`, `e2e_grep` inputs) and pushed as `f79db1e`, PR 818 draft; dispatched run 48496816143 with both specs and grep `baselines`. Next: review every image, commit.
- 2026-12-10: run 48496816143 green (e2e render 8 passed on e2e-desktop and e2e-mobile; visual 144 passed, 1 flaky `listing.spec.ts:49`). 58 images looked at; 52 e2e PNGs plus their sha256 list and the 6 `details-emails` PNGs plus their 6 manifest hashes committed. Next: rebase, ready, `ci:full`.

## Result

PR 818. Re-proved first: on run 48488418745 `basket-gates.spec.ts:229` and `checkout-gates.spec.ts:378`
failed on both e2e projects with "A snapshot doesn't exist at tests/e2e/__screenshots__/<project>/linux/...",
and `visual` failed only the 6 `sign-in-express` `details-emails` shots.

`.github/workflows/visual-baselines.yml` takes two new dispatch inputs, `e2e` (spec files) and `e2e_grep`.
With `e2e` set, the same job renders those specs' screenshot cases on every project `playwright.config.ts`
defines with `testMatch` under `e2e/` (read from the config at run time: `e2e-desktop e2e-mobile`), against
the origin `ci.yml`'s `e2e-shard` gives them: a Postgres 16 service, migrated, seeded insert-only,
`checkout.open` on for PL, the build served again on port 3100, the express flags applied after. It
publishes `e2e-baselines-linux` (PNGs plus `e2e-baselines.sha256`). The label path is unchanged.

Run 48496816143 (dispatched with both specs and grep `baselines`) rendered 52 e2e baselines (8 tests
passed) and 306 visual ones. **58 images looked at**: all 52 e2e PNGs (basket empty, two lines, line 2
step 1 and 2; checkout each step, its error state, review, confirmation, closed; en-gb and pl; 1280 px and
390 px) and the 6 `details-emails` PNGs. Each `details-emails` shot is exactly 93 px shorter (1596 to 1503
desktop, 1898 to 1805 mobile, pl 1908 to 1815) because TASK-588 removed the currency field; nothing else moved.
Committed: the 52 PNGs with their sha256 list (`tests/e2e/__screenshots__/e2e-baselines.sha256`,
`shasum -a 256 -c` reports 52 OK), the 6 PNGs, and the 6 matching hashes in the visual manifest
(`visual:baselines --verify`: 306 match). Five other visual PNGs came back with different bytes but pass
at the 0.1 % threshold; they were left alone so the PR moves only what the task names.

No unit tests: the change is a workflow and baselines. Gates: typecheck 0, lint 0, format:check 0,
codebase:map --check 0. CI on the head SHA: see the PR.

**Carry-forwards (seen while reviewing the images; each belongs to the task that owns the page):**
- pl strings still in English: the basket summary's "Each price includes VAT and delivery to its address.",
  the place chip "A funeral home", the nav item "Sympathy", the review's "Of which VAT 8%".
- pl confirmation summary: the label "ODBIORCA" breaks inside the word ("ODBIORC / A"), desktop and phone.
- pl account nav at 390 px: "Wyloguj się" runs off the right edge (`sign-in-pl-details-emails-mobile`;
  it did before this PR too).
- After a field is corrected on the card or details step, the error summary stays until the next submit.
- `docs/runbooks/visual-baselines.md` §1.2 and §2 do not yet describe the `e2e` inputs, the second artifact
  or `shasum -a 256 -c`; the runbook was outside this task's "Only touch".
