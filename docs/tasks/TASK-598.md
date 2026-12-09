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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
