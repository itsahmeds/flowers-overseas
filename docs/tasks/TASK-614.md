# TASK-614 — Unit reds: sitemap fixtures, locale drafts, runbook index and legal draft wording

Row: `TASKS.md` → TASK-614. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-614`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### UNIT-3: generated content and copy pins fail on main (probe PR 807)
- Severity: P2
- Where:
  - `tests/unit/sitemap-fixtures.test.ts` (11): `tests/fixtures/seo/sitemap/*.xml` no longer match the generator (lastmod moved 2026-12-09 vs 12-10, plus content). Regenerate with the repo's generator script; check whether lastmod depends on the wall clock (it must not; if it does that is the real bug).
  - `tests/unit/i18n-draft.test.ts` (2) and `tests/unit/i18n-drafts.test.ts` (1): `draftLocale` would change the committed `pl`/`de` catalogue; new en keys from tonight have no committed draft. Run the draft CLI and commit its output (machine drafts, reviewed false).
  - `tests/unit/seed-copy.test.ts` AC-5 en-gb overrides: a REREVIEW_269 row's sourceHash equals the current hash. Find which seed row changed and fix the data or the pin, whichever is wrong.
  - `tests/unit/docs.test.ts` AC-30: `docs/runbooks/qa-sweep.md` (TASK-578) is not listed in `docs/runbooks/README.md`.
  - `tests/unit/runbooks-alerts.test.ts` T-34: `docs/runbooks/qa-sweep.md` contains `qa.owner@example.com`; refer to the seed fixture instead of writing an email.
  - `tests/unit/pages-check.test.ts` (5): `pages:check` reports banned words in the de/pl legal drafts (`Anbieter`, `dostawc`, `sieci`, `pośrednic` in `content/legal/{de,pl}/{cancellation,cookies,privacy}.md`) and the summary table lost the `| guarantee | en | false |  |  |` row. Legal text stays lawyer-held: reword only unreviewed machine drafts so they say what the en source says without the banned words; if the en source itself needs the word, stop and record it as an escalation. Fix the guarantee row expectation only if the page's review state truly changed.
- Found by: orchestrator probe PR 807 on main c5c672895.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `tests/fixtures/seo/sitemap/`, `messages/`, `seed/data/`, `docs/runbooks/README.md`, `docs/runbooks/qa-sweep.md`, `content/legal/de/`, `content/legal/pl/`, the generator scripts if the clock bug is real, and the listed tests, `docs/tasks/TASK-614.md`, the TASK-614 row.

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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
