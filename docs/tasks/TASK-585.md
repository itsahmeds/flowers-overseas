# TASK-585 — Florist portal: offer 'out for delivery' on the delivery morning before the 06:00 job, keep delivered-without-photo orders in the inbox when a dispute opens, let a member of two shops edit each shop's days

Row: `TASKS.md` → TASK-585. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-585`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### ORD-4: A florist cannot dispatch early on the delivery morning; the command supports it, the page never offers it
- Severity: P2
- Persona: florist
- Where: `src/modules/orders/florist-actions/available.ts:70-73` and `:106-109`; `src/modules/orders/florist-actions/commands.ts:459-467`
- Owning spec and AC: specs/013 §12 request on spec 011 (line 476: "a florist who starts before 06:00 or between two job ticks is never refused"); specs/002 §14 A10 (line 683)
- What happens: an order accepted days ahead stays `paid` until `payments.production_start` writes row 16 at 06:00 destination time. `markOutForDelivery` handles `paid` on the delivery date by calling `startProduction` first. But the page offers "Out for delivery" only when `order_transition` lets a `partner` write `order.out_for_delivery` from the current status, and from `paid` no partner event exists (rows 16 and 34 are `system`, 40 is `buyer`/`admin`). So a florist who starts their run at 05:30, or in the minute before the tick lands, sees the order "being made" with no button and no explanation. The early-dispatch branch is reachable only by a forged post.
- Proof: `floristActionsFor`: `if (partnerEvents.has("order.out_for_delivery")) actions.push("outForDelivery");` with `partner_events` read `WHERE t.from_status = o.status AND 'partner' = ANY (t.allowed_actors)`.
- Fix: in `floristActionsFor`, also offer `outForDelivery` for an accepted order at `paid` whose delivery date is today in the destination zone (the read already has the order; add `delivery_date` and the zone to `FactsRow`).
- Confidence: high

#### ORD-7: A delivered order without its photo disappears from the florist's inbox when a dispute or chargeback opens
- Severity: P2
- Persona: florist
- Where: `src/modules/orders/florist/stage.ts:44-52, 66-69`; `src/modules/orders/florist/read.ts` (stage `null` is skipped in the list, `null` view → 404)
- Owning spec and AC: specs/011 §2 "The order page"; specs/016 §5.3
- What happens: a florist marks an order delivered (or the founder does) but the photo is not in yet. The order then moves to `disputed` (row 27) or `chargeback_open` (row 34; no withdrawal from `delivered`). `floristStageOf` returns `photoReceived` for those statuses only when `hasPhoto`; otherwise `null`, so the order vanishes from the list and its page answers 404. The florist loses the order exactly when we most need the proof photo, and cannot add it (no partner event from `disputed`).
- Proof: `if (AFTER_DELIVERY.has(facts.status) && facts.hasPhoto) return "photoReceived"; return null;`
- Fix: show such an order at a "delivered, under review" stage without recipient details (or reuse `photoReceived` copy without the photo), and decide whether `order.photo_uploaded` should be allowed from `disputed` for the accepted florist.
- Confidence: medium

#### ORD-8: A member of two shops can only edit the first shop's days
- Severity: P2
- Persona: florist
- Where: `src/app/vendor/days/page.tsx:64`; `src/app/vendor/days/actions.ts:39`
- Owning spec and AC: specs/024 AC-23, AC-30
- What happens: both the page and the save action take `context.memberships[0]` (the first membership by load order). A member of two partners (a chain, or one person running two shops) sees and edits only that one; the second shop's capacity and days off cannot be set from the portal, and the inbox meanwhile shows both shops' orders.
- Proof: `const first = context.memberships[0];` / `const partnerId = context.memberships[0]?.partnerId;`
- Fix: a shop picker (or a `partnerId` field validated against the memberships) on the days page when there is more than one membership.
- Confidence: low (multi-shop members are Phase 2 per spec 011 §2's table; today every seeded member has one shop)

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/app/vendor/**` files named in the findings, the vendor inbox query, their tests, `docs/tasks/TASK-585.md`, the TASK-585 row.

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
