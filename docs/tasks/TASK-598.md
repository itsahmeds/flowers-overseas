# TASK-598 — Risk desk honesty: a refused risk decision says why, and Refund in full never reports success when no payment provider is configured

Row: `TASKS.md` → TASK-598. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-598`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### ADM-14: A refused risk decision never says why
- Severity: P2
- Persona: staff, owner
- Where: `src/app/admin/(signed-in)/risk/actions.ts:59-60`; `src/app/admin/(signed-in)/risk/[reviewId]/page.tsx:78-117`
- Owning spec and AC: specs/021 AC-20 to AC-22
- What happens: five different refusals all become "That did not go through. Nothing was done.": bad input, a reason not allowed, no action for a post-routing review, a refused refund, a refused cancel. The owner cannot tell a missing reason from an order the system refused to cancel.
- Proof: `const code = result.kind === "refused" ? "refused" : result.kind;`
- Fix: pass the refusal code in the URL and add one message per code.
- Confidence: high

#### ADM-15: Risk "Refund in full" says a refund is on its way when no payment provider is configured
- Severity: P2
- Persona: staff, owner
- Where: `src/app/admin/(signed-in)/risk/actions.ts:54-57`; compare `src/app/admin/(signed-in)/orders/[id]/actions.ts:166-172`
- Owning spec and AC: specs/021 AC-26; specs/020a (`PROVIDER_NOT_CONFIGURED`, TASK-361)
- What happens: without provider keys (staging, and anywhere before TASK-267), the post-routing "Refund in full" records a requested refund, closes the review and sends nothing. The page still says "Refunded. A refund of {amount} is on its way." The order page's own refund button refuses in this case and writes nothing.
- Proof: `submitRefund: async (refundId) => { const deps = adminRefundDeps(); if (deps !== null) await submitRefund(refundId, deps); }`
- Fix: check `adminRefundDeps()` before accepting a refunding decision and refuse with the provider code, as `refundOrderAction` does.
- Confidence: medium. It stops mattering once live keys exist.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the admin risk pages and actions, `src/modules/risk/**` only where the refusal reason is returned, their message keys and tests, `docs/tasks/TASK-598.md`, the TASK-598 row.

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

- 2026-12-10: both findings re-proved on main (red run: every refusal redirected to `?result=refused`; Refund in full with no provider redirected to `?result=refunded` after requesting the balance refund). Fix, tests and map pushed; PR opened.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

Both findings were real on main 796d1cc36. **ADM-14:** `decideReview`'s refusal codes are now one list (`REVIEW_REFUSAL_CODES`, `src/modules/risk/reviews.ts`); the action redirects with `?result=refused&code=<CODE>` through `outcomeHref` (`src/app/admin/(signed-in)/risk/outcome.ts`), and the review page shows `admin.risk.refusal.<CODE>`, one sentence per code (generic sentence kept only for a URL with no or an unknown code). The "why it is held" signals were already shown in plain words on the review page (`signalRows`), so nothing changed there. **ADM-15:** the action hands `refundBalance`/`submitRefund` to `decideReview` only when `adminRefundDeps()` is not `null`; without them a post-routing Refund in full is refused with `PROVIDER_NOT_CONFIGURED` before any write (review stays open, no refund row), as the order page's refund does. A pre-routing cancel without a provider still cancels (the outbox refunds once keys exist) and now reads `cancelled_unsent` / `cancelled_blocked_unsent`: "A refund of {amount} is recorded. It is sent once the card provider is connected." Tests: `tests/unit/admin-risk-decide-action.test.ts`, 10 unit cases running the real `decideReview` over a scripted executor (6 red before the fix; 5 mutations each turned it red). New `en` keys (9): `admin.risk.result.cancelled_unsent`, `admin.risk.result.cancelled_blocked_unsent`, `admin.risk.refusal.{INPUT_INVALID, REVIEW_NOT_FOUND, REASON_NOT_ALLOWED, POST_ROUTING_NO_ACTION, PROVIDER_NOT_CONFIGURED, CANCEL_REFUSED, REFUND_REFUSED}`, meta rows `source: human` with sha256 `sourceHash` (as PR 787). Carry-forwards: the integration suite (`tests/integration/risk-after-routing.test.ts`) was not run locally (no database); it passes `refundBalance` in every case, so its expectations are unchanged. The two `cookies.ts` failures in `tests/unit/admin-scans.test.ts` are older and not this task's. No build, Playwright or Lighthouse run.
