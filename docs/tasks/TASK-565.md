# TASK-565 — The secret scan flags four fake Stripe client secrets in tests (`tests/unit/checkout-sentry-before-send.test.ts` L25, `tests/unit/payments-log-gate.test.ts` L49, L72, L76): make the fixtures unmistakably fake so `pnpm audit:secrets` passes, and the `audit` job goes green

Row: `TASKS.md` → TASK-565. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-565`; keep it current by editing this file, not the row.

## Binding

Make `pnpm audit:secrets` (gitleaks 8.28.0, `.gitleaks.toml`) pass on main. The four findings are fake `pi_..._secret_...` fixtures in two unit tests that prove client secrets never reach Sentry or logs. Prefer a fixture value gitleaks does not match while the redaction code still must catch it (the tests stay red with the redaction removed); allowlist in `.gitleaks.toml` only if that is impossible, with a comment saying why the value is not a secret. Check git history findings too (the scan reads history). Work order `.claude/state/wo-1208.md`.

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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
