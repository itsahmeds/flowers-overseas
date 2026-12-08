# TASK-265 — Spec 013 gates and records: the no-PII logger suite and browser Sentry `beforeSend` fixture, axe and visual baselines on step 3 and every confirmation state, the rendered relay scan, RoPA rows, the cookie register and page, `docs/runbooks/payments.md` and `payment-webhook-down.md`, `.env.example`, the codebase map

Row: `TASKS.md` → TASK-265. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-265`; keep it current by editing this file, not the row.

## Binding

- Owns **AC-32, AC-34 (axe zero serious/critical on step 3 ready and declined and each confirmation state in four locales; visual baselines desktop and mobile in `en-gb`, `pl`, `/ar-XB`), AC-36, AC-41 (rendered half: zero `relayMatches` over step 3 and every AC-6 state in four locales and `src/modules/ui/checkout/payment/`; adding the held-card sentence turns it red)**. AC-34's keyboard-only 4242 payment needs Stripe test keys and is TASK-266's.
- Visual baselines on Linux via the `visual:baselines` label (visual runbook §2).
- AC-36's docs: two RoPA rows (§8); `src/config/cookies.ts` and the cookies page list `__stripe_mid`/`__stripe_sid` as set; `payments.md` with keys and permissions, webhook endpoints and types, Radar rules verbatim, the Apple Pay domain step, recovery for charge, refund, dispute, `payment.unexpected_hold`, `payment.captured_after_close`, `PAYMENT_NOT_CAPTURED`, `payment.paid_not_routed`; `payment-webhook-down.md` on the real commands incl. `webhook.silent_24h`; `.env.example`; `docs/codebase-map.md`.
- **The founder's rulings in spec 013 §14 bind every line:** charge at once (`capture_method: 'automatic'`, no override, no hold for any method; A6 rows 1 and 15 are never written; no lapse job); no buyer surface says or implies partners, florists accepting, offers, re-routing or a held card (`RELAY_PATTERNS`/`RELAY_EXEMPT`/`relayMatches` already exist in `src/config/honesty.ts`: use them, keep no list of your own); no refund, failure or "if we cannot deliver" wording on a paid confirmation state; no edits after placement.
- **No Stripe account exists yet** (the founder opens it after flowersoverseas.com is live; spec 013 §12 founder actions 1 to 8). Build and test against `FakePaymentProvider` and MSW-served recordings (`onUnhandledRequest: "error"`); no key, no network call to Stripe, in any test this task owns.
- **Every order write goes through spec 010's engine** (`orderService.transition`/`appendEvent`, TASK-202); never `UPDATE orders SET status` (ADR-0009). Money is integer minor units plus a currency; no exported function takes a charge amount (AC-9).
- **Class:** not review-only (`CLAUDE.md` DoD §4; spec 013 §12 "Review class"): money, order status, payments or webhooks. `/review` and `/break` both run.
- Never use `.env.local`'s `DATABASE_URL*` (Neon production); integration tests run on a throwaway local PG16 (`wo-1018-common.md`).

## Read

- `specs/013-payments-order-state-machine.md`: `## 0. Index` first, then only the sections and ACs named here
- `docs/codebase-map.md` (where everything lives); `docs/tasks/TASK-202.md` (the order engine this spec calls)
- `specs/013-*` §8, §9 AC-32, AC-34, AC-36, AC-41, §11; `docs/compliance/` (RoPA); `docs/runbooks/`

## Carry-forwards

One dated bullet per `/review`, newest last.

_None yet._

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-09 (builder, not blocking; the orchestrator decides): §11's allow-list is narrower than
  what spec 013's own code logs. `payments.*` lines also carry `purchase_id` (§14
  A-founder-2026-10-22's purchase), §11's own "counters in logs" (`order_count`, `closed`, `paid`,
  `kept`, `failed_pending`, `refunds_retried`, `seen`, `inserted`, `enqueued`, `attempts`), flags
  and codes (`fresh`, `submitted`, `dead`, `started`, `skipped`, `production_started`, `status`,
  `failure`, `error_class`), `at` and `admin_user_id`. None is personal. The gate allows exactly
  these (`AMENDMENT_FIELDS` in `tests/integration/support/payments-log-gate.ts`) rather than
  rewriting other tasks' log lines; a spec amendment to §11 would make the list the spec's. `open`.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: AC-36 records (RoPA rows 49 and 50, row 48 folded, Stripe DPA line; payments.md
  and payment-webhook-down.md sections; `tests/unit/payments-records.test.ts`). PR 689 draft.
- 2026-12-09: AC-32 (logger redacts `client_secret`, `Stripe-Signature` and any client secret in
  text; `gatePaymentLogs()` in the ten spec 013 integration suites; `checkoutBeforeSend` and its
  fixture test).
- 2026-12-09: AC-41 rendered half (step 3 and every confirmation state in four locales, the held
  sentence injection, the module source scan).
- 2026-12-09: AC-34 surface `/dev/components/payments/{locale}/{state}` (PayStep's `ReadyPanel`
  exported), a11y and visual specs. The `visual:baselines` run (48157308733) rendered all 78
  payment shots (six cases passed) but was cancelled at its 30-minute limit by main's other
  failing visual specs, and its artifact upload failed: GitHub's artifact storage quota is used
  up (recalculated every 6 to 12 hours). No Linux baseline could be downloaded or looked at.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 689. AC-32: logger redacts `client_secret`/`Stripe-Signature` keys and client secrets in text;
`gatePaymentLogs()` gates the ten spec 013 integration suites (182 cases green on a scratch PG16,
the gate watched red); `checkoutBeforeSend` with its fixture. AC-36: RoPA rows 49, 50 (48 folded),
Stripe DPA line, runbook sections, records test. AC-41 rendered half: 42 confirmation fixtures x 2
modes x 4 locales and step 3 ready plus nine declines x 4 locales, held-card injection red with
three matches, module literal scan. AC-34: `/dev/components/payments/{locale}/{state}`, a11y spec
(52 audits) and visual spec (78 shots). Unit files added: payments-records, checkout-sentry-
before-send, payments-log-gate, payments-relay-rendered, payment-states-fixture; extended:
payment-confirmation. No build or Playwright run locally (CI's).

**Carry-forwards.** (1) Linux baselines for `tests/visual/payment-states.spec.ts` are owed: re-add
`visual:baselines` once GitHub's artifact quota recovers and main's other visual specs fit the
30-minute job, look at the 78 images, commit them with the manifest. Until then the `visual` job
fails on these missing baselines. (2) Browser Sentry on step 3 is not installed (spec 013 names no
ingest origin); `checkoutBeforeSend` is ready for it. (3) The real-route axe run and the
keyboard-only 4242 payment belong to TASK-266 (Stripe test keys). (4) The founder confirms the
contracting Stripe entity for the Wyoming LLC (RoPA row 49) and files the DPA. (5) Apple Pay's
`/.well-known/apple-developer-merchantid-domain-association` route is still unbuilt (TASK-423's
carry-forward). (6) main: `tests/unit/zod-boundaries.test.ts` is red on
`src/modules/ui/admin/ImportPhotoDrop.tsx:90`, not this task's.
