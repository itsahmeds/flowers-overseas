# TASK-601 — Mail capture sees mail sent from server actions

Row: `TASKS.md` → TASK-601. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-601`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-2: tracking-link mail sent from a server action never reaches the e2e mail capture
- Severity: P2
- Persona: buyer
- Where: `src/modules/notifications/mailer.ts` (capturing mailer keeps `captured` as module state; server action and route handler may hold separate copies)
- Owning spec: 018 AC-3, AC-8
- Proof: `tests/e2e/qa/buyer.spec.ts:72` (en and de) times out; log says `tracking.lookup outcome: sent`.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/notifications/mailer.ts`, `src/app/api/internal/mail-capture/**`, `tests/unit/notifications/**`, `docs/tasks/TASK-601.md`, the TASK-601 row.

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

- 2026-12-10: red test `tests/unit/notifications/mail-capture-store.test.ts` (4 of 6 red on main), store moved to `globalThis` under `Symbol.for`, 6 of 6 green; cheap gates green. Next: PR, `qa:sweep` run.
- 2026-12-10: draft PR #771 opened, row `in_review`; rebase on `origin/main`, ready, `qa:sweep` label.
- 2026-12-10: qa-sweep 48450573649: mail step green; the journey now fails at the tracking page 500 (`buyer.spec.ts:128`), carried forward.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #771. The finding is real in code: `capturingMailer` kept `captured` and `keys` as module state, so a second copy of `mailer.ts` (the server action's graph) wrote to a list the capture route never read; the new unit test reproduces it on main (4 of 6 red with two `vi.resetModules()` instances). The store now lives on `globalThis` under `Symbol.for("flowers-overseas.mail-capture-store")`, created only by `capturingMailer`; `resendMailer` is unchanged and never creates it (tested), and `GET /api/internal/mail-capture` stays a bare 404 in production with a valid secret and a captured message (tested; existing staging/production case in `auth-env-mailer.test.ts` still green). Tests: unit 6 new (`tests/unit/notifications/mail-capture-store.test.ts`); mutations (module state, `Symbol` for `Symbol.for`, guard disabled, store created on the Resend path) each turn a case red. Gates: typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check all exit 0; 141 tests green across the six mailer test files. No build or Playwright locally; the e2e proof of `tests/e2e/qa/buyer.spec.ts:72` is the `qa:sweep` CI run. CI proof: qa-sweep run 48450573649 on 926309d0f. `buyer.spec.ts:72` (en and de) now gets past the mail step: `awaitMailMatch` reads the T16 link from the capture, so QA-2 is fixed. The journey still fails one step later, at `buyer.spec.ts:128`: `GET /{locale}/track/{token}` answers 500 (en and de, 2 to 4 s, not a timeout). The job log has no server stack. Carry-forward for the orchestrator: a new row for the tracking page 500 (spec 018 AC-3). It is outside this task's Only touch list.
