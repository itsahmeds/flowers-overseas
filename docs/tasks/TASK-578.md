# TASK-578 — Overnight QA journeys (founder, 2026-12-10: "run some tests... act like a user... internal user... owner... florist... test everything"): add `.github/workflows/qa-sweep.yml` (workflow_dispatch and a `qa:sweep` PR label) that migrates and seeds a Postgres service, builds and starts the app, and runs the whole e2e and a11y suites plus new persona journeys under `tests/e2e/qa/` (buyer order to confirmation in two locales, staff orders desk via captured sign-in mail, florist portal accept and deliver, owner go-live flip), without the `test-unit` gate, uploading the HTML report

Row: `TASKS.md` → TASK-578. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-578`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10, overnight: "run some tests. Act like a user, going through the website, test everything... Then act like a internal user, then act like the owner, have different user roles... a florist... test each and every feature". Recorded as delegated scope (blanket approval 2026-10-31).

1. `.github/workflows/qa-sweep.yml`, triggered by `workflow_dispatch` and by the `qa:sweep` label on a PR. Reuse ci.yml's Postgres service, migrate and `db:seed` steps and its preview build/start action; do not depend on `test-unit` or `pages-check`. Never touch `ci.yml`'s gate logic. MAILER=capture so sign-in links come from `GET /api/internal/mail-capture`. Payments in the existing test or demo mode only; no real keys, no outside services.
2. Run the existing `tests/e2e` and `tests/a11y` suites (desktop and mobile projects) and the new journeys; `continue-on-error` per suite so one red does not hide the rest; upload the Playwright HTML report, traces and screenshots as artifacts; write a job summary listing every failed test with its file.
3. New persona journeys in `tests/e2e/qa/`, each citing its owning spec AC in the test title: (a) buyer, en and de: home to product to date to card message to checkout to a paid test order to the confirmation and tracking page; (b) buyer edge cases: past or unavailable date, card message with emoji and RTL text at the length limit, currency switch mid-checkout, back button after payment, double submit; (c) staff: sign in by captured link, open the orders desk, find the order from (a), view it, try an illegal transition and see it refused; (d) florist: sign in to the vendor portal, see only their own orders, accept, mark delivered; another florist cannot open that order (expect 403 or 404); (e) owner: flip a corridor or partner live in admin and see the shop change without a deploy; (f) anonymous: every admin and vendor URL redirects to sign-in, every API mutation without a session is refused.
4. A journey that fails because the app is wrong stays red and is listed in `## Result` with the failing assertion; do not weaken an assertion to go green. A journey that cannot run in CI (needs a real provider) is skipped with the reason in the test.
5. Dispatch the workflow on your branch, read the result, and report every failure in `## Result` as a finding: title, test, assertion, suspected file. The orchestrator turns them into rows.
Work order `.claude/state/wo-1208.md`. Only touch: `.github/workflows/qa-sweep.yml`, `tests/e2e/qa/**`, `tests/support/**` (new helpers only), `docs/runbooks/qa-sweep.md`, `docs/tasks/TASK-578.md`, the TASK-578 row.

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

- 2026-12-10: workflow, six journey files, `tests/support/qa-sweep.ts` and the runbook pushed on
  PR 758 (draft). Dispatch is refused until the file is on `main` (HTTP 404), so the sweep runs on
  the `qa:sweep` label. Next: read run 1, fix test-side failures, up to four runs.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
