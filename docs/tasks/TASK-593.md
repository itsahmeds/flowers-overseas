# TASK-593 — A stranger cannot lock the owner out of admin sign-in: the 5-links-per-hour limit is counted per surface (admin, buyer, florist), plus a documented recovery path

Row: `TASKS.md` → TASK-593. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-593`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### ADM-2: Anyone who knows the owner's email can block admin sign-in links for an hour at a time
- Severity: P1
- Persona: owner
- Where: `src/lib/auth/surface.ts:534-544` (`claimSend(email, { run, now })` with no `scope`); `src/lib/auth/send-limit.ts:1-30` (5 links per address per hour, "for both surfaces"); `src/lib/auth/buyer.ts:222` (`allow: isBuyerAllowedAddress`); `src/lib/auth/admin.ts:28` (12 h session)
- Owning spec and AC: specs/012 AC-2 (the limit itself is specified; locking out the owner is not covered)
- What happens: the send counter is keyed only by the address hash and shared by the admin, buyer and florist surfaces.
  - Five POSTs with the owner's address to `/admin/sign-in`, or to the public buyer account sign-in, use up the hour's allowance.
  - The owner then asks for a link, gets the same "check your email" page (AC-2's identical response) and no email arrives.
  - Repeating this hourly keeps the only admin out. The admin session lasts 12 h, so on a busy morning the owner is likely to need a fresh link.
  - The owner's own buyer-side test sign-ins also use up the admin allowance.
- Proof: `} else if (!(await claimSend(email, { run, now }))) { log.info({ reason: "rate_limited" }, ...)`. The `scope` option exists (`send-limit.ts`: "a counter of its own (`hashScopedIdentifier`)") but no sign-in surface passes one.
- Fix: pass a per-surface `scope` (`"admin"`, `"buyer"`, `"florist"`) so the public buyer form cannot use the admin allowance. Document a recovery path in the admin runbook (for example a CLI that prints a one-time admin link over the direct database URL).
- Confidence: high on the mechanism. Medium on severity, because it needs the admin address and an attacker who wants to do this.

Recovery path: document in `docs/runbooks/admin.md` how the founder gets in if locked out (for example a `pnpm admin:link` script run with the direct database URL that prints a one-time link). Build the script only if it is small and safe (no link written to logs).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/lib/auth/surface.ts`, `src/lib/auth/send-limit.ts`, `src/lib/auth/buyer.ts` and the florist sign-in caller, an optional `scripts/admin-link.ts`, `docs/runbooks/admin.md`, their tests, `docs/tasks/TASK-593.md`, the TASK-593 row.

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

- 2026-12-10: paused (battery) after reading; ADM-2 confirmed on main (`surface.ts` `sendLink` calls `claimSend(email, { run, now })` with no `scope`, one counter for admin, buyer, florist). Next: pass `scope: \`sign_in:${config.name}\`` in `surface.ts` (no change needed in `buyer.ts`/`florist.ts`), add an integration test (buyer and florist surfaces flood the owner's address incl. case/space variants, admin still sends; admin six-send-five still holds) on a scratch PG16 from `@embedded-postgres/darwin-arm64`, then the `docs/runbooks/admin.md` recovery path. No code written yet.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
