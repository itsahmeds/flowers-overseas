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

- 2026-12-09: fixtures changed to `pi_fake_secret_fake`, scan clean, red run proven, PR 724 open. Done.

## Result

PR https://github.com/itsahmeds/flowers-overseas/pull/724. The four flagged fixtures are now one
low-entropy value, `pi_fake_secret_fake` (a `CLIENT_SECRET` const in each of the two unit files):
it still matches the client-secret shape the logger redaction and the log gate catch, and sits
below gitleaks' `generic-api-key` entropy threshold. `pnpm audit:secrets` (gitleaks 8.28.0) now
reports no findings in the working tree (was 4). No `.gitleaks.toml` change: the scan is
`gitleaks dir` over the working tree, not git history, so no history allowlist is needed. Red run:
with the client-secret `replace` removed from `scrubText` in `src/lib/logger.ts`, 2 of 22 tests
fail (one in each file); restored, 22/22 pass. No tests added (2 unit files changed). No
carry-forwards.
