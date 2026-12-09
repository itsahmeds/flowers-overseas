# TASK-356 — Spec 026a proof and records: the production-policy journey (an active member signs in, accepts a `live` offer and fulfils it with a photo; a demo member receives no email), the RoPA updates, the florist runbook's three sections, the spec 011 and 012 pointer amendments, the codebase map; the post-deploy smoke run by `/launch`

Row: `TASKS.md` → TASK-356. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-356`; keep it current by editing this file, not the row.

## Binding

Planned 2026-10-22 by `/plan-tasks` (b) (work order `wo-1022-common.md`). Size S. Merges after: TASK-354, TASK-355.
- Spec 026a §2 (proof and records), §8, §12 task 3 and "Requests on other specs". Owns AC-11, AC-13, AC-14. TASK-209's brief path reads `/vendor` once TASK-354 merges.
- AC-11 walks a `live` order with spec 002's `walkOrderTo`, the capturing mailer and `InMemoryStorage`; mutation: production's list back to `[]` turns it red at the email step.
- Founder steps before the first real florist (§12) are listed in the runbook, not done by the agent.
- **Class:** self-review (no checker agents; founder 2026-10-22). You are the reviewer and the breaker: put `## Self-review` in the PR (every AC with file:line and its test; the mutation and red run for each AC assertion; the awkward cases below with each result; carry-forwards) before `gh pr ready`.
- **Awkward cases you run yourself:** the journey's event sequence compared to the fixture exactly; the demo member in the same run; the smoke command run against a PR environment with `APP_ENV=production` before the deploy.
- Order status only through spec 010's `orderService.transition` / `appendEvent` (ADR-0009); money as integer minor units with a currency; Zod at every boundary; no PII, token or address in logs, URLs, Sentry or analytics.
- Integration tests run on a throwaway local PG16 (`@embedded-postgres/darwin-arm64`, your own scratch subfolder, stopped by PID); never `.env.local`'s `DATABASE_URL*`. Vitest with `--maxWorkers=2`, only the files your diff touches; read `uptime` first.

## Read

- `specs/026a-florist-signin-live.md` §8, §12, AC-11, AC-13, AC-14
- `docs/runbooks/florists.md`, `docs/compliance/ropa.md`
- `docs/codebase-map.md` (where everything lives); `.claude/state/wo-1022-common.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-11-03, from TASK-354 (PR 458), orchestrator's ruling: **the cookie register moves here** (AC-14 is this task's). The three `__Secure-fo-florist.*` cookies (`Path=/vendor`, `Secure`, `HttpOnly`, `SameSite=Lax`, session 30 days rolling, essential, `writer: "server"`, `serverScope: "uncached"`, spec `011`) are not yet rows of `src/config/cookies.ts`. Two things block a plain row: `NAME_PATTERN` refuses the `.` in the names (RFC 6265 allows it), and every row needs a public `consent.cookies.<id>.purpose` key in each public catalogue, which renders on the cookie policy and the consent panel (indexable copy, so a delegated copy record and possibly visual baselines). Admin's three `__Secure-fo-admin.*` cookies are unregistered too (TASK-217's carry-forward). Then regenerate `docs/compliance/cookie-register.md` (`node scripts/cookie-register.ts --write`) and run `pnpm cookies:check`.
- 2026-12-10, from this task (PR 746), **resolved on main before this task ran:** TASK-537 (PR 643) widened `NAME_PATTERN` and added all six staff rows (`__Secure-fo-florist.*` with `Path=/vendor`, `__Secure-fo-admin.*` with `Path=/admin`, `status: "set"`, spec `011` / `012`) with the existing purpose keys `consent.cookies.staffSession` / `csrf` / `signInReturn`; `cookies:check` exits 0 on this branch and `tests/unit/florists-records.test.ts` asserts the three florist rows and their scope. This task added no cookie row and no `consent.cookies.*` copy.
- 2026-12-10, **AC-14, still open (blocker named):** TASK-537's lawyer question (a), "do staff-only cookies belong on the public cookie policy?", is open with the founder's lawyer (`docs/tasks/TASK-537.md` Escalations). If the answer is no, `src/config/cookies.ts` needs a staff-only row kind that carries no public `consent.cookies.*` purpose key and stays out of the cookie page, a change to the register's schema and the cookie page: a new task after the answer, not this one.
- 2026-12-10, **AC-13, by `/launch` after the deploy:** the read-only smoke is in `docs/runbooks/florists.md` §7 and the PR. Not run here: the brief's awkward case "against a PR environment with `APP_ENV=production` before the deploy" needs a served build (battery rule: no build locally; staging is stuck on PR 596), and this sandbox cannot resolve `flowersoverseas.com`.
- 2026-12-10, TASK-209's row title still names `/demo/vendor-inbox`; its brief already carries the note that the path reads `/vendor`. Another task's row, left untouched.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: checked no merged PR did this (`git log --grep 356`, `gh pr list --search 026a`); worktree `../fo-wt-356` on `task/TASK-356-florist-live-proof`.
- 2026-12-10: T-11 `tests/integration/florist-live-journey.test.ts` green on a scratch PG16; three mutations red (production `[]`, production with `demo`, the demo effect for a live order). Draft PR 746.
- 2026-12-10: runbook §7 to §9, RoPA rows 58 and 59, spec 011 and 012 §14 pointers, codebase map; `tests/unit/florists-records.test.ts` extended for T-14 (two mutations red). Cheap gates exit 0.

## Result

PR 746. AC-11: `tests/integration/florist-live-journey.test.ts` (1 integration case). Under production's policy, an `active` member requests a link (one captured email, to them alone), the confirm page is read twice (spending nothing), the `POST` signs in, and the context holds the active partner alone. A `live` order (spec 002's `insertPlacedOrder` and `walkOrderTo`, the engine's `appendEvent` for the offer) opens with Decline and Accept. The accept writes `assignment.accepted` by `partner:{id}` and calls spec 013's real `paymentAcceptedOrderEffect` (its nudge captured). Walked to `in_production`, the order is marked out for delivery and delivered with a photo through `InMemoryStorage`. The seven events from the offer on equal `LIVE_JOURNEY_SEQUENCE`, and a `demo` member in the same run gets the same 303 and no email. AC-14 (records half): `docs/runbooks/florists.md` §7 "Give a florist access on the live site", §8 "Pause, offboard or move access", §9 "First-order check"; RoPA rows 58 (where the address comes from, one person per shop, grant and removal audit, `accepted_at`, removal of the old address) and 59 (production, paused, offboarded, the lawyer's open review); pointer amendments in spec 011 §14 and spec 012 §14; codebase map regenerated. `tests/unit/florists-records.test.ts` grows from 8 to 11 cases (nine runbook headings, rows 58 and 59, the two pointers). AC-14 cookie clause: met on main by TASK-537. AC-13 is `/launch`'s after the deploy. No migration, no `src/` change, no new copy key. No build and no browser run locally (battery rule).
