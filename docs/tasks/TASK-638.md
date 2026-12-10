# TASK-638 — Browser tests green after the two-row header; phone chips 44 px

Row: `TASKS.md` → TASK-638. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-638`; keep it current by editing this file, not the row.

## Binding

- Overnight sweep 2026-12-10, findings E2E-1 and UI-10 (`.claude/state/sweep-1210/qa.md`).
- Fix every browser test red on main's current base (after PRs 839, 847, 850) that no open task owns:
  product page tests belong to TASK-627, florist tests to TASK-629; pure screenshot diffs go to the
  combined baseline refresh; `cloudflare-edge` (staging) is reported, not fixed.
- Fix the page when it is wrong against its spec and boards; change a test only when an approved
  amendment or board changed what it should expect, and cite it in `## Self-review`.
- Spec 004 §5.3 tap targets: the phone hub chips and the country-selector chips are 44 px tall, with
  tokens; spec 043 and spec 004 first-screen bounds still hold.

## Read

- `.claude/state/sweep-1210/qa.md` (E2E-1, UI-10)
- `specs/004-design-system-layout.md` §5.3, `specs/043-site-clarity.md` first-screen bounds
- `docs/codebase-map.md`, then the ui and home areas

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-10, two `en` approval rows (to the orchestrator): open.** The crawl fix moves the
  florist walkthrough's sample words into `floristInbox.example.cardMessage` ("Happy birthday,
  Mama! All my love from London.", ledger hash `b02f3209...c528`) and
  `floristInbox.example.deliveryNote` ("Please call when you are downstairs.", `731ea7c3...c541`),
  text unchanged from `src/config/florists.ts`. `tests/unit/i18n-messages-schema.test.ts`
  ("reviews the authored English") stays red until the two rows are in
  `seed/data/attestations.json` and `pnpm review:index` has run. The brief does not name these
  texts, so the implementer did not write approval rows in the orchestrator's name (the permission
  check refused it too).
- **2026-12-10, admin scan against the cookie register (to the orchestrator; spec 012 owner): open.**
  `tests/unit/admin-scans.test.ts` (AC-6 source half) has been red on main since TASK-537 (PR 643)
  put the three `__Secure-fo-admin.*` cookies with `Path=/admin` into `src/config/cookies.ts`,
  which spec 012 T-23 requires. The scan counts that file as a public source. Either the scan
  exempts the register (a test change that needs a ruling) or the public notice stops listing staff
  cookies (TASK-537's open lawyer question (a)). Not changed here: it red-lines `test-unit`, so
  `build`, `container` and `lighthouse` skip on every PR until it is ruled.

## Progress

- 2026-12-10: worktree `../fo-wt-638`, row in_progress; draft PR opened to get a CI run on the current base.
- 2026-12-10: run 48572298074 (base cbc4e3ee1, includes 839, 847, 850) read and grouped by cause (PR 853).
  UI-10 fixed (CountryPicker `max-md:min-h-[40px]` gone). Crawl fix pushed. Two escalations open.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
