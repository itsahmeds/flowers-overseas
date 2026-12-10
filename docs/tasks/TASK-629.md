# TASK-629 — Florist can say it cannot deliver an order

Row: `TASKS.md` → TASK-629. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-629`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### BUILD-3: florist "I cannot deliver this order" (spec 011 -10h, spec 002 -10i row 41; boards of PR 836)
- New transition row 41 through `orderService.transition` only, versioned migration with its rollback, widened `withdrawn_reason` check; florist inbox action, reason list, confirm and the thank-you line per `florist-inbox-desktop`/`-mobile`; ops alert. New copy `floristInbox.cannotDeliver.*` approved (delegated). Illegal transitions and a replayed submit must be refused (breaker cases in the self-review).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the order transition table and its migration + rollback, `src/modules/orders/service/`, the florist inbox action and UI, the ops alert, their message keys and meta, their tests, `docs/tasks/TASK-629.md`, the TASK-629 row.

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

- 2026-12-10: BUILD-3 re-proved on main: no `cannotDeliver` action, no row 41, `order.delivery_failed` had no registered payload schema, so no florist could report a failed delivery. Real.
- 2026-12-10: migration `0071_florist_cannot_deliver` (+ guarded down), `reportCannotDeliver`, the `cannotDeliver` action, the `deliveryFailed` stage, the reason step and after-steps, A5 ops alert, copy and approvals, unit and integration tests; PR 841.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 841. Migration `0071_florist_cannot_deliver` adds row 41 (`order.no_partner_available` from `accepted`, `paid`, `in_production`, actors `partner`, `admin`; the table is 83 rows) and widens `order_assignment.withdrawn_reason` by `florist_cannot_deliver`; its down file raises `FLORIST_CANNOT_DELIVER_ROLLBACK_IN_USE` while a row-41 event or such an assignment exists. `reportCannotDeliver` (`src/modules/orders/florist-actions/commands.ts`) makes one `orderService.transition` call: row 21 from `out_for_delivery`, row 41 before it with the assignment withdrawn in the same transaction, spec 016's expiry scheduled and `routing.no_partner` raised for `test`/`live`. The order page docks "I cannot deliver this order" as a quiet link; the reason step is `{base}/orders/{id}/cannot-deliver`, posting to `{base}/api/orders/{id}/cannot-deliver`; frames 6 and 7 are the after-steps (new view stage `deliveryFailed`, `handedBack` on the withdrawn view). Ops get A5 `alert-delivery-failed` (reference, city, date, reason code). Tests: unit `tests/unit/florist-cannot-deliver.test.tsx` (15), plus updates in `florist-actions`, `florist-inbox`, `email-ops` (+2), `notifications-rules`; integration `tests/integration/florist-cannot-deliver.test.ts` (7: T-39, T-40 x3, refusals, migration up/down/up, guard) and the 80 to 83 counts in five integration files. No local build, no e2e (CI). Copy: 9 `floristInbox.cannotDeliver.*` keys recorded as approved (delegated); de/pl machine drafts.

Carry-forwards:
- T-38 is an e2e in the spec; the CI preview has no database or session, so AC-38 is proved by unit render tests over the real machine. A signed-in e2e (and visual baselines for the reason step and after-steps via fixture surfaces) is still owed.
- A1's offers table prints a handed-back offer as "Withdrawn" without saying the florist handed it back; a `withdrawn_reason`-aware outcome would help ops.
- The A5 admin copy (`emails.ops.deliveryFailed.*`, 10 keys, English, internal) was written here and is not in the brief's approved list; it needs the orchestrator's record.
- Renumbered to 0071 after TASK-630 merged `0070_credit_share_cap`; open PR 730 (TASK-567) also claims 0070 and must renumber when it lands.
- After a reroute, the new florist's acceptance runs row 7 then row 14 again on an order already captured once; spec 013's payments effect should be checked for that path (spec 020a's reroute from no_partner_available after row 41).
