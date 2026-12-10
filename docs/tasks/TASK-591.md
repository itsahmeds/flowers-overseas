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
- 2026-12-10: qa-sweep run 48466101262 on `231e686` read against TASK-609's run 48457672339. No new red on the five surfaces: journeys 14 passed, 1 skipped as before; no CSP console text in the journeys or a11y reports. Rebased on main for the TASKS.md conflict.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #804. SEC-6 was real on main `48a7c10e4`: the new proxy tests went red there (16 failures). Two
new functions do the work:

- `strictPageCspValue()` (`src/lib/csp.ts`) is the static policy plus a nonce and
  `'strict-dynamic'` in `script-src` (never `'unsafe-inline'`), `base-uri 'none'` and
  `form-action 'self'` (Google and Apple added on `/{locale}/account` only, spec 018 AC-63).
  `frame-ancestors 'none'`, `object-src 'none'` and the report endpoint stay as in the static
  policy.
- `strictPageCspHeaders()` (`src/lib/checkout-csp.ts`) puts that policy on the five surfaces, with
  a fresh nonce per request.

The proxy sends it **enforced** on `/admin/**`, `/vendor/**`, `/{locale}/account/**`,
`/{locale}/track/**` and `/{locale}/review/**`, whatever `CSP_REPORT_ONLY` says. All five are
`force-dynamic`, so Next stamps the nonce and the flight-hash gap the switch guards does not apply.
The proxy also sends the same value as Report-Only and copies it onto the request. Checkout and the
public pages are unchanged. The runbook gains §7.

**Deviation:** the brief's suggested fix said "under the same switch". The work order asked for
enforcement, and nothing sets that switch.

**Tests:** 20 new or rewritten unit tests across `checkout-csp.test.ts`, `csp.test.ts` and
`account-providers-page.test.tsx` (93 tests in those three files, all green). Eight mutations, each
red. Cheap gates all exit 0.

**QA sweep:** run 48466101262 on `231e686`, compared with run 48457672339:
- journeys 14 passed, 1 skipped, the same as before (staff, florist, buyer, owner);
- no new red on any of the five surfaces.

The new reds are all elsewhere:
- 6 visual `sign-in-express` shots of `/dev/components/spec-018/*/details-emails`. That page is
  93 px shorter since TASK-588 (#789) hid the currency preference. The suite runs with
  `bypassCSP` on a `/dev` path this PR does not touch, so the baselines need regenerating.
- `photo-morph.spec.ts:443`, a 50 ms timing median on the home page.
- `shop-reachability.spec.ts:263`, a 30 s timeout on `/pl` listings.

**Carry-forwards:**
- The visual baselines for `details-emails` (from TASK-588).
- An unmatched `/admin/*` or `/vendor/*` URL may be answered by a prerendered not-found page with
  no nonce. It would show but not hydrate. Not observed in the sweep.
