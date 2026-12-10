# TASK-591 — Enforced CSP on dynamic pages: admin, vendor, track, review and account subpages get a per-request enforced policy as spec 004 AC-23 and the CSP runbook say

Row: `TASKS.md` → TASK-591. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-591`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### SEC-6: Dynamic pages never get an enforced CSP (admin, vendor, track, review, account subpages)
- Severity: P2
- Persona: staff / florist / buyer
- Where: `src/proxy.ts:268-277` (the only per-request policies: `checkoutCspHeaders` for the checkout steps and `accountCspHeaders`, which matches `/{locale}/account` only, `src/lib/checkout-csp.ts:144-147`); `src/lib/csp.ts:504-513` (the static header is always Report-Only); `docs/runbooks/csp-enforce.md:209-210` says no-store routes (checkout, account, admin, vendor) get a nonce from the proxy and "the spec that ships the first one adds it"
- Owning spec and AC: spec 004 AC-23 (enforcement half), ADR-0016
- What happens: even after `CSP_REPORT_ONLY=false`, `/admin/**`, `/vendor/**`, `/{locale}/account/*` below the root, `/{locale}/track/*` and `/{locale}/review/*` are rendered per request (no cache entry for the hashing cache handler) and carry only the Report-Only policy. No XSS sink was found today (see "Checked and fine"), so this is defence in depth, but the admin is the highest-value target and the runbook's promise was not kept when admin and vendor shipped.
- Proof: proxy code lines above; no task row mentions `strict-dynamic` or no-store CSP.
- Fix: extend the proxy's nonce policy (already built for checkout) to `/admin`, the florist base path, `/{locale}/account/**`, `/track/**` and `/review/**`, under the same `CSP_REPORT_ONLY` switch.
- Confidence: high (that the policy is not enforced there); impact low while no sink exists

Depends on TASK-589 (both touch `src/proxy.ts`): branch from main after 589 merges. Report-only first is not enough: the AC asks for enforcement. Prove each page still works (no blocked script or style) with the existing e2e or a new CSP unit test per surface.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/proxy.ts` (CSP selection only), `src/lib/csp.ts`, `src/lib/checkout-csp.ts`, `docs/runbooks/csp-enforce.md`, their tests, `docs/tasks/TASK-591.md`, the TASK-591 row.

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

- 2026-12-10: SEC-6 re-proved on main `48a7c10e4` (new proxy tests 16 red). `strictPageCspValue` + `strictPageCspHeaders` enforced on admin, vendor, account, track, review; PR #804 draft; cheap gates green; mutation runs red. Next: rebase, ready, `ci:full`, `qa:sweep`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
