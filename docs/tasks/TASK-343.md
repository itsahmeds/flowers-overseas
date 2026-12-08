# TASK-343 — Spec 018 launch gates and close, pass A: axe and keyboard on the confirmation block, tracking states and lookup in `en-gb` and `pl`, the PII log spy over T-08 and T-28, the `invoice.issue` flag tests and the `account`-off launch state, RoPA for invoices, `docs/architecture.md` (`invoices` module), codebase map

Row: `TASKS.md` → TASK-343. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-343`; keep it current by editing this file, not the row.

## Binding

Planned 2026-10-22 by `/plan-tasks` (work order `wo-1022-common.md`). Merges after: TASK-338, TASK-339, TASK-340, TASK-341, TASK-342.
- Spec 018 §12 task 6, pass A. AC-32 (launch), AC-33 (launch pages), AC-34 (with `account` off the confirmation still renders the cancel line; `invoice.issue` off for PL gives the refusal and "We will email your invoice shortly.").
- RoPA (`docs/compliance/ropa.md`): invoices flow. `docs/architecture.md` gains the `invoices` module row. `pnpm codebase:map` regenerated.
- **ACs owned:** AC-32 (launch half), AC-33 (launch half), AC-34 (launch half: `account` off, `invoice.issue`) (T-32 launch half, T-33).
- **Class:** self-review (no checker agents; founder 2026-10-22). You are the reviewer and the breaker: put `## Self-review` in the PR (every AC with file:line and its test; the mutation and red run for each AC assertion; the awkward cases below with each result; carry-forwards) before `gh pr ready`.
- **Awkward cases you run yourself (the breaker's list for this row):** the logger spy fed marker token, email, name, phone, street, postcode; the `account` flag off with an order in `routed`. Mutate each AC's subject and watch its case go red before you claim it.
- **Founder rulings bind every line** (spec 016 and 018 §14): every payment is captured at placement; no buyer surface, email, PDF or copy key says or implies partners, a florist accepting, offers, re-routing or a held card (`RELAY_PATTERNS`, `RELAY_EXEMPT`, `relayMatches` in `src/config/honesty.ts`: use them, keep no list of your own); no refund or failure wording after payment except the cancellation and refund messages; no em dash in any copy.
- Order status only through spec 010's `orderService.transition` / `appendEvent` (ADR-0009); money as integer minor units with a currency; Zod at every boundary; no PII, token or address in logs, URLs, Sentry or analytics.
- Integration tests run on a throwaway local PG16 (`@embedded-postgres/darwin-arm64`, your own scratch subfolder, stopped by PID); never `.env.local`'s `DATABASE_URL*`. Vitest with `--maxWorkers=2`, only the files your diff touches; read `uptime` first.

## Read

- specs/018: §9 AC-32 to AC-34, §10 T-32, T-33, §12 task 6
- `docs/compliance/ropa.md`, `docs/architecture.md`
- `docs/codebase-map.md` (where everything lives); `.claude/state/wo-1022-common.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From the builder (2026-12-09, PR 690):**
  1. The axe and keyboard suite runs on CI's preview, which has no database: the confirmation
     block and the five tracking states are the real views over schema-parsed fixtures
     (`/dev/components/spec-018/...`), the lookup and not-working pages are the real routes. A pass
     over real orders on staging is owed once staging deploys again (it is stuck on PR 596).
  2. The keyboard cases prove each control is reached by Tab and that Enter sends its post; what
     the server does with the post is T-28's integration suite.
  3. AC-34's "the confirmation omits the account nudge" holds because the nudge is not built
     (TASK-344 carry-forward 1); the case asserts its absence and stays meaningful once it is.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: fixture surfaces and `tests/a11y/spec-018.spec.ts` (with TASK-346 in one PR, 690).
- 2026-12-09: the AC-32 logger spy over T-08 and T-28, the AC-34 flag cases, RoPA row 51,
  gates green; build and the local axe run next.
- 2026-12-09: clean-env staging build 0. In the build slot, a preview-shaped build (`.env.example`
  as CI's preview job does) served locally: `tests/a11y/spec-018.spec.ts` 46 passed (load average
  about 8). Taken because the fixture surfaces are new and CI's result would come after this
  report; it found the account shell's 500 on an unreadable flag (TASK-346 carry-forward 8).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 690](https://github.com/itsahmeds/flowers-overseas/pull/690), one feature PR with TASK-346.
**AC-33 (launch):** `tests/a11y/spec-018.spec.ts` runs axe (WCAG 2.0/2.1 A and AA, zero
violations of any impact) in `en-gb` and `pl` on the confirmation block, its cancel dialog and the
five tracking states AC-33 names, rendered by `src/app/(dev)/dev/components/spec-018/` (the real
views over view models parsed by the modules' own schemas), and on the real lookup and not-working
pages; the keyboard case reaches the cancel line by Tab, posts it by Enter, and confirms in the
dialog. **AC-32 (launch):** `tests/integration/support/logger-spy.ts` records what the logger
receives before redaction; `tracking-lookup.test.ts` (T-08) and `post-purchase-block.test.ts`
(T-28) end with a case that finds no token, email, name, phone, street or postcode and proves the
spy saw the flow's own line; `tests/unit/logger-spy.test.ts` (10) feeds it each forbidden kind.
**AC-34 (launch):** `post-purchase-block.test.ts` "AC-34 / T-33": with `account.open` off a
`routed` order's block keeps its cancel line; with `invoice.issue` off for PL `issueInvoice`
refuses `INVOICE_FLAG_OFF`, no invoice row, and the tile reads "We will email your invoice
shortly." in en-gb and its pl text. RoPA row 51 (invoices and credit notes). `docs/architecture.md`
already carried the `invoices` row (TASK-342), so it is unchanged. Codebase map regenerated.
