# TASK-443 — Spec 030b supply, both ways: the Products and prices tab (prices, margins, history, status, origin, coverage, saleability, flags, CSV), `mappingMarginRow`, migration `NNNN_product_origin` + guarded down with backfill, `setProductOrigin` and the supplier-save and import hooks, the product editor's Made by tab, `/admin/supply` and its CSV

Row: `TASKS.md` → TASK-443. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-443`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 030b approved by the founder 2026-10-22 ("crm ok", every §13 default); §14 A-founder-2026-10-22 approved 2026-10-24 ("contracts ok, Q21 blocks"). Designs merged: `docs/design/wireframes/admin-finance-*`, `admin-partner-*`, `admin-partners-*`, `admin-supply-*`, `admin-order-detail-*`, `admin-product-edit-made-by-*`, `florist-bouquets-*`, `florist-inbox-*`, `email-founder-*`, `flows/admin-finance.dc.html`, `flows/admin-supply.dc.html`; match them at 1440 and 390 px.
- **Owns** AC-25, AC-45 to AC-51, the Prices tab half of AC-1 and AC-2, and the supply half of AC-36 (`supply.view`, `/admin/supply`, the supply CSV), AC-56 (axe on Made by, Products and prices and `/admin/supply`), AC-57 (`NNNN_product_origin`) and AC-58 (`modules/admin/supply` import scan, runbook section "Read the Supply page").
- **Products and prices tab** (route `/prices`, §2.6 and §14.2 B): every mapping with the florist's price, retail per country with spec 012b's `marginView` figures, add-on line "no agreed price on file", price history from `audit_log`, plus status, origin ("Own bouquet" or "Also makes"), coverage, saleability per country, `supplyFlags`, CSV and matrix link. `mappingMarginRow` is extracted so the tab, Made by and the matrix share one computation.
- **Migration** `NNNN_product_origin` as §14.3 (after spec 012b's catalogue migration): `product_origin`, audit trigger, RLS admin and system, index `partner_catalog_mapping (product_id, tier_key)`, the backfill for real products with exactly one non-demo mapping; guarded down `PRODUCT_ORIGIN_ROLLBACK_ROWS_IN_USE`. `setProductOrigin` (`catalogue.supplier`) refuses `PRODUCT_ORIGIN_NOT_MAPPED` and `PRODUCT_ORIGIN_DEMO`.
- **Hooks:** spec 012b's supplier save writes `product_origin` (`supplier_save`); its import writes `import` for created rows. If TASK-320 (the import apply) has not merged when this starts, the import half of AC-51 is a carry-forward into TASK-320's brief, not a gap.
- **Supply matrix** `/admin/supply?country=` (§14.2 B): flags `no_active_florist`, `single_florist`, `unpriced`, and for `finance.view` only `payout_share_high` (above spec 012b's 6500 bp constant, read not copied) and `price_spread` (`priceSpreadBp` 2500 in `src/config/finance.ts`, integers only, EUR at the newest ECB rate); ops see no money and a money flag from ops is a field error; at most 6 SQL statements (AC-49). The product editor gains the **Made by** tab.
- **Waits for** spec 012b's product editor and supplier save (TASK-297) and `marginView` (TASK-298). Run after TASK-442 or in the same agent (shared tab bar and admin messages file).
- **Checks: self-review only (founder 2026-10-22 and 2026-11-02).** No reviewer, breaker or advisor agent runs and no mutation proof is asked for. The PR description carries `## Self-review`: every owned AC id with the file:line and the test that covers it, and the pasted `pnpm gates:cheap` block. Anything left unfixed goes under Carry-forwards here.
- **House rules.** Migrations are named `NNNN_...` here and numbered after the last merged one when the task starts, each with its `.down.sql`; database work only on a throwaway local Postgres 16. Money is integer minor units beside an ISO currency. New message keys `reviewed: false`, no em dash anywhere. Countries are data; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). No PII in logs, URLs or analytics.

## Read

- `specs/030b-admin-finance-crm.md`: `## 0. Index` first, then §2.6, §14.2 B, §14.3 (`NNNN_product_origin`), §14.4 (supply rows), §14.5, §13 Q22 to Q24
- spec 012b §2.5, §2.6, §5.3 and the files TASK-297 and TASK-298 leave
- `docs/design/wireframes/admin-partner-prices-*`, `admin-product-edit-made-by-*`, `admin-supply-*`, `docs/design/flows/admin-supply.dc.html`
- `docs/codebase-map.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **2026-11-11, agent 1:** the import half of AC-51 (`import` origin for created rows) rides TASK-320 (not merged); carry it into TASK-320's brief when that task starts.

- **2026-11-28, agent 2 (finisher):**
  - AC-56: axe on the Made by tab, the Products and prices tab and `/admin/supply` (with data and empty) is not run: no admin page has a browser axe harness yet (the same carry-forward as TASK-442's Contracts tab). The pages use the shared admin table, chip and filter components, every control is labelled, tables carry captions, the field error is `role="alert"`.
  - AC-51 (last clause): the public HTML and chunk scan of spec 012b AC-17 with `product_origin` filled is CI's build scan; nothing outside `src/modules/admin` reads `product_origin` (import scan in `tests/unit/admin-supply.test.ts`, RLS in `tests/integration/supply-030b.test.ts`).
  - `tests/unit/url-pii.test.ts` is red on main for keys of the catalogue editor, media and occasion reminders (TASK-297, TASK-299, others). This PR registers only its own keys (supply page, CSV route, Products and prices, Made by).

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-11-11, agent 1 (partial; the 180-minute limit stopped the run). Draft PR #551, branch `task/TASK-443-partner-prices-tab`, worktree `../fo-wt-443`.
  - **Done and committed:** migration `0048_product_origin` (built as 0049, renamed 2026-11-13) and its guarded down file, the Drizzle `productOrigin` schema, the index `partner_catalog_mapping_product_tier_idx` and the db-check snapshot. On a scratch PG16 it went migrate, rollback to 0047, migrate, and `db:check` passed against that database (RLS 117/117). The backfill reads "exactly one non-demo mapping" as **one non-demo florist** (a florist bouquet has one mapping row per size); that reading goes in the PR. Also done: `mappingMarginRow` in `src/modules/admin/finance/mapping-margin.ts`, which is `marginView` with that mapping as its only payout, plus the rate and `shareHigh` read from the exported `PAYOUT_SHARE_WARN_BP`. The catalog barrel now exports `convertPayout` and `PAYOUT_SHARE_WARN_BP`. The `supply.view` permission (admin, ops) is added, with its row in `tests/unit/admin-permissions.test.ts`.
  - **Migration number:** 0048 is unused on main, and the migration runner refuses a gap. Before 0049 can merge, either TASK-301 lands 0048 first or this file is renumbered to 0048 (rename it, fix the header comment, re-run `--write-snapshot`). For local runs only, the worktree has untracked `db/migrations/0048_local_placeholder{,.down}.sql`. Delete them, and never commit them.
  - **Next, as designed:** `src/modules/admin/supply/` will hold `core.ts` (pure: `indexFacts`, `saleReason` with reasons in the order demo, not active, cannot make, no coverage, no open price; `mappingFigures`; `supplyFlags(rows, {priceSpreadBp, money, rates})` with the money flags only when `money`, `price_spread` comparing `value × 10000 > lowest × (10000 + bp)` through `toReporting` when currencies differ; `buildMatrix` with columns = coverage in the country, not offboarded, demo only with includeDemo, and counts taken before the filter), `queries.ts` (6 statements: countries, product+tier+en name+origin, mappings, coverage with city names, open prices with `vat_rate_bp`, newest ECB rates), and `csv.ts` (`supplyCsv`, audit through `audit_record_view('supply_export', …)`). After that: `supply: { priceSpreadBp: 2500 }` plus the CSV header in `src/config/finance.ts` as a separate `SUPPLY_CONFIG`; `setProductOrigin` and the `supplier_save` hook in `writeSupplier` in `src/modules/admin/catalogue.ts`; the pages `partners/[code]/prices` (a tab entry `prices`, `finance.view`), `/admin/supply` with `export/route.ts`, and the Made by tab; the nav entry "Supply" after Florists; `admin.*` texts and `record-approval-443.py`; the two page rows in `tests/unit/admin-permission-binding.test.ts`; tests (unit `supplyFlags` and `mappingMarginRow`, integration for the migration, origin, matrix statement count and CSV); and the runbook section "Read the Supply page".

- 2026-11-28, agent 2 (finisher). Rebased on main (0047), committed the `SUPPLY_CONFIG` work in progress, then built: `src/modules/admin/supply/` (`core.ts` pure saleability, `supplyFlags`, `buildMatrix`, `mappingLines`; `queries.ts` six statements and the price history; `csv.ts`; `service.ts` schemas, `supplyMatrix`, `productSuppliers`, `partnerSupply`, `exportSupplyCsv`), `setProductOrigin` and the `supplier_save` hook in `src/modules/admin/catalogue.ts`, the pages `/admin/supply`, `/admin/supply/export`, `/admin/partners/[code]/prices`, the Made by tab, the Supply menu entry, 111 admin texts with `.claude/state/record-approval-443.py` (passes `--check`), the runbook section, unit and integration tests. Next: nothing but the carry-forwards above.

## Copy approval

- founder (delegated), 2026-11-28: recorded by the orchestrator with record-approval-443.py under the founder's blanket approval of 2026-10-31, after reading the exact text it printed; spec 030b (TASK-443); the founder did not read this text: the 111 admin texts of spec 030b's supply views (`admin.supply.*`, `admin.partners.prices.*`, `admin.catalogue.madeBy.*` and the tab, menu and refusal keys), exactly as printed.

## Result

PR #551 (`feat(supply): supply both ways, Products and prices, Made by, /admin/supply (TASK-443)`). It ships the supply module, `mappingMarginRow`, `0048_product_origin` (guarded down, backfill by one non-demo florist), `setProductOrigin` and the `supplier_save` hook, `/admin/supply` with its CSV, the Products and prices tab, the Made by tab, the Supply menu entry, 111 admin texts (`record-approval-443.py --check` passes) and the runbook section.

Tests added:
- Unit: `tests/unit/admin-supply.test.ts` (24: reasons, flags at 6500/6501 bp and 12 500/12 501, PLN against EUR, the matrix, filter and counts, the CSV, the money-flag field error, the statement count, the import scan, `mappingMarginRow`) and `tests/unit/admin-supply-page.test.tsx` (5: admin against ops HTML, the field error runs no read, Made by for content shows no money).
- Unit, extended: rows in `admin-permission-binding` (4 tests), `partners-crm`, `url-pii`, `motion-css`, `catalog-barrel`, `catalogue-cms-permissions` and `admin-scans`.
- Integration: `tests/integration/supply-030b.test.ts` (9, on PG16). It covers AC-45 figures equal to `mappingMarginRow`; AC-49 with the same statement count, at most 6, for 10 and 300 products; AC-25 history; AC-50 audit row and byte-identical; AC-51 origin rules; AC-43 RLS; AC-57 backfill, round trip and guard.

`db:check` exits 0 (48 migrations, RLS 117/117).

Handed on: AC-56 axe (no admin browser harness yet), and the import half of AC-51 to TASK-320.
