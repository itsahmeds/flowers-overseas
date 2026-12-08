# TASK-223 — Spec 012 records and close: `docs/runbooks/admin.md`, the four RoPA flows of §8, the cookie register's admin rows, `docs/architecture.md` (the sign-in core and its surfaces), `config/railway.json` and the env checks for the four keys, codebase map

Row: `TASKS.md` → TASK-223. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-223`; keep it current by editing this file, not the row.

## Binding

- `specs/012-admin-v0.md` §12 task 14. Owns **AC-20**; test **T-23**.
- **Records (§2.7):** `docs/runbooks/admin.md` in the runbook index (sign in, grant a role, deactivate a user, onboard and activate a partner, answer applications, toggle the checkout flags, read the audit log, what to do when a toggle did not show); `docs/compliance/ropa.md` with the four flows of §8, including the Resend processor row (ruling R10: TASK-216 adds the florist uses; whichever merges second extends the other's); `docs/compliance/cookie-register.md` with the three admin cookies, path `/admin`; `docs/architecture.md` (the sign-in core and its surfaces, ownership of the write commands); `config/railway.json` with `AUTH_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `MAILER` (TASK-217 already declared them in `.env.example` and `src/lib/env.schema.ts`; AC-20 asserts all three files; `pnpm env:check`, `pnpm railway:check`); `pnpm codebase:map --check`.
- Spec 012 §15 (012b) is neither planned nor built. The two roadmap items of §12 go into `plan/09` only on the founder's approval; say so in the PR.
- **Class:** not review-only (`CLAUDE.md` DoD §4): env and Railway declarations and compliance records. `/review` and `/break` both run.

## Read

- `specs/012-admin-v0.md`: `## 0. Index`; §2.7; §8; §12 (founder actions, roadmap items); §9 AC-20.

## Carry-forwards

One dated bullet per `/review`, newest last.

- **2026-12-08 (implementer, self-review; no reviewer runs, wo-1208):** (1) RoPA row 41 leaves
  the deletion period of a deactivated admin's `users`/`admin_profile` rows to the founder: spec
  012 does not set it. (2) The Resend DPA is listed under "DPAs still to be filed" (founder, spec
  012 §12 action 2). (3) Ruling R10: TASK-216 adds spec 011's application alert to row 42; the
  florist sign-in use is already in it. (4) Spec 012 §12's two roadmap items go into `plan/09`
  only on the founder's approval. (5) The exit signal's staging checks wait for staging, which is
  stuck.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: runbook, RoPA rows 41 to 44, architecture section and T-23 test written, pushed,
  draft PR 677; records closed.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 677](https://github.com/itsahmeds/flowers-overseas/pull/677). Shipped: `docs/runbooks/admin.md`
(the eight topics of §2.7), linked from the runbook index; RoPA rows 41 to 44 (admin users, the
sign-in email through Resend, florist and applicant contact data, the audit log), with a spec 012
paragraph and a Resend line under "DPAs still to be filed"; and a new `docs/architecture.md` section,
"The sign-in core and its surfaces", covering the three surfaces and who owns each admin write
command. The admin cookie rows and the four env keys were already in place from TASK-217. One unit
test, `tests/unit/admin-records.test.ts` (6 tests, T-23), pins all of them, including the Railway
variable contract for production and staging. `config/railway.json` is not changed, because
Railway's schema has no variables block (spec 040 §14 item 6, as in TASK-301). `pnpm railway:check`
exits 2 locally because there are no credentials. No build was run: the diff has no code.
