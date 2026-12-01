# TASK-405 — Margin signal: migration `NNNN_product_rank_signal` + down (RLS, `SELECT` for `app_web` and `app_build`), pure `marginBand`, `computeRankSignals` through `mappingMarginRow` (highest saleable payout, `inputs_hash`), the `search.rank_signals` job (hourly and enqueued, one `invalidate` per changed country), the database `rankBandsFor`, the job's log and failure alert

Row: `TASKS.md` → TASK-405. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-405`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 045 approved by the founder 2026-10-24 ("search ok, strong boost"), as amended by §14 A-orchestrator-2026-10-24 (design PR 404): no default search country, a search with no country goes through the chooser (spec 004 §14 A-founder-2026-10-24a, AC-73), "Did you mean" only on zero results, the header search is an icon opening a panel form. §13 Q14 and Q15 are open; their defaults bind until the founder answers. Build from the spec text on `main` once PR 404 has merged.
- **Self-review (founder 2026-10-22):** `## Self-review` in the PR with every owned AC at file:line and its test, the mutation that turned each AC assertion red, and, where the class keeps the breaker, the awkward cases. CI green on the head SHA. `pnpm gates:cheap` block pasted.
- **Countries are data** (founder 2026-10-24): no country literal, no `DEMO_DESTINATION_ISO2`, no `defaultSearchDestination` under `src/modules/search/` or the search routes. Never read IP, `cf-ipcountry`, `Accept-Language` or `fo_dest` to decide what to show (ADR-0006).
- **Feature PR.** TASK-405 and TASK-406 are one feature PR by one backend agent on branch `task/TASK-405-margin-preference`. Class (DoD §4): keeps the breaker (pricing order, migration, legal disclosure text).
- AC-17 (T-17): `computeRankSignals` gives the margin fixture's exact integers for `N`, `P` (the **highest** saleable payout, converted exactly as `marginView` does through the shared `mappingMarginRow`, never a copy), `S` in basis points and `B`; integers only; demo and paused florists ignored.
- AC-18 (T-18): one row per priced product, no write and no `invalidate` on unchanged inputs (`inputs_hash`), one `invalidate(['catalog:PL'])` when a band changes; RLS per role; `app_web` and `app_build` `SELECT` only; `partner` reads nothing.
- AC-32, `product_rank_signal` half (T-32 half): up, down, up on a throwaway Postgres 16 (never `.env.local`); the `margin_band` CHECK refuses 5; `db:check` exits 0. Number the migration after the last merged one when the task starts.
- **Blocked until** TASK-070 (database providers), TASK-298 (spec 012b margin view) and spec 030b's `mappingMarginRow` task have merged; that last one has no row yet. Before them every band is 0 and the order equals today's.
- Explicit scope with no AC id: §11's `search.rank_signals` log and `alert=search.rank_signals_failed`; the job enqueued by `supersedePrice`, `saveMapping`, partner status and coverage changes, and `fx.refresh`.

## Read

- `specs/045-site-search.md`: `## 0. Index` first, then only the sections named here
- `docs/codebase-map.md`
- spec 045 §2.5, §5.1 (first migration), §5.2 (catalog and jobs rows), §11, §12
- `specs/030b-admin-finance-crm.md` (`mappingMarginRow`), `specs/012b-cms.md` (margin view, `saleable_offer`, `app_build`)

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-02 (self-review): `fx.refresh` is still a declared-only job (`DECLARED_JOBS`), so nothing
  enqueues `search.rank_signals` from it; when TASK-071 registers it, its handler calls
  `requestRankSignals()` (`src/jobs/rank-signals-enqueue.ts`). The hourly run covers rate changes
  until then.
- 2026-12-02 (self-review): `inputs_hash` hashes the open price's content (tier, gross, currency,
  VAT rate), the saleable payout rows, their rates and the thresholds, not the price row's id:
  the band is a function of that content, so a supersede to the same amount rightly writes nothing.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-02 (implementer): the "Blocked until" clause is met. TASK-070 and TASK-298 merged, and
  spec 030b's `mappingMarginRow` is on `main` (`src/modules/admin/finance/mapping-margin.ts`, used
  by `src/app/admin/(signed-in)/supply/view.tsx` and `partners/[code]/prices/page.tsx`). Built on
  it. Answer: proceed (orchestrator, 2026-12-02).
- 2026-12-02 (implementer, to the orchestrator): `computeRankSignals` lives in
  `src/modules/admin/supply/rank-signals.ts`, not `src/modules/catalog` as §5.2 names, because
  `mappingMarginRow` and the saleability rule (`saleReason`) are `admin`'s and `admin` already
  imports `catalog`: `catalog` importing `admin` would make the two barrels import each other.
  The pure `marginBand` and `rankBandsFor` stay in `catalog`. `open` (no behaviour depends on it).
- 2026-12-02 (implementer, to the orchestrator): AC-18's "`app_web` and `app_build` have `SELECT`
  only" read as: `app_build` has the `SELECT` grant and nothing else; on `app_web` (which also
  carries the system context, so it holds DML by `0001`'s default privileges) only the `system`
  policy writes and `public`, `customer` and `admin` sessions can only read (T-18 proves an insert
  refused and an update touching nothing for each). `open`.
- 2026-12-02 (implementer, to the orchestrator): the flag `ranking.margin_preference` needs a
  `feature_flag` row for its reader, so `0066` seeds it (on); §5.1 does not list the row. `open`.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: migration `0066_product_rank_signal` (+ down, RLS, build grant, flag row; renumbered
  from 0065 after TASK-501 took it), Drizzle mirror, `db/rls.ts` class, `marginBand`,
  `computeRankSignals`, the job (registry, handler, hourly tick, enqueue on price, mapping, status
  and coverage saves), the database `rankBandsFor`, the alert and runbook; unit and PG16
  integration suites green; `db:check` live exit 0 with the snapshot regenerated at 0066.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #613 (one feature PR with TASK-406). Migration `0066_product_rank_signal` and its down file;
`product_rank_signal` classified `SYSTEM_WRITE_PUBLIC_READ_TABLES` and `BUILD_ROLE_SIGNAL_TABLES`;
pure `marginBand`/`marginShareBp` (`src/modules/catalog/margin-band.ts`); `computeRankSignals`
over the supply facts through `mappingMarginRow` (`src/modules/admin/supply/rank-signals.ts`);
`search.rank_signals` (`src/jobs/rank-signals.ts`: per-country advisory lock, `inputs_hash`
diff, one upsert and one delete statement, one `invalidate(['catalog:{iso2}'])` when a band
moved, `search.rank_signals` log of counts, `search.rank_signals_failed` on the third consecutive
failure per country); hourly from the tick and enqueued (60 s, keyed) by the price, supplier,
mapping, status and coverage admin actions; the database `rankBandsFor` honouring the flag. Tests:
unit `tests/unit/rank-signals.test.ts` (27), integration `tests/integration/rank-signals.test.ts`
(6, PG16 scratch), registry lists updated. Local build in the slot: see the PR. Carry-forwards
above (`fx.refresh`).
