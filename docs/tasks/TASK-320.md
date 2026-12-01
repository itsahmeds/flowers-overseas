# TASK-320 — Spec 012b slice A.2 bulk upload, part 2: Apply and photos

Row: `TASKS.md` → TASK-320. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34).

## Binding

Spec 012b §14 A-founder-2026-10-21b, approved 2026-10-21, founder "bulk defaults". Spec §12 task 14b. Merges after TASK-319 and TASK-299.
- **ACs owned:** AC-43, AC-44 (writes, `Offer.price` = `quote()`), AC-45, AC-47 (audit rows, permissions, its routes), AC-48. Tests T-45, T-46, T-47, T-49, T-50, T-51, and T-52, T-53 for the Apply, report and photo-step states.
- **Review class: keeps the breaker** (money, data flows).
- Apply is one transaction over slice A's commands, each of which gains a transaction handle here; the plan-hash re-check refuses an Apply when a product changed between preview and Apply; one `invalidate()` with the union of tags; a drafts-only file calls none. It creates drafts only, never changes a product's status, closes a price without a successor, deletes a row or touches a `source = 'seed'` product.
- The photo step stores images through TASK-299's upload path and matches them to `primary_photo` cells; the runbook section and RoPA flow 2 (the 24-hour payload) land here.
- **Design:** the Apply, report and photo-step states are in `docs/design-012b-bulk`; `/implement` waits for it to merge.

## Read

- `specs/012b-cms.md`: `## 0. Index`, then §14, §12 task 14b, AC-43 to AC-45, AC-47, AC-48, T-45 to T-47, T-49 to T-53
- `docs/codebase-map.md`
- TASK-319's `planImport` and `catalogue_import`, TASK-299's `uploadOriginal` and attach, `docs/runbooks/catalogue.md`, `docs/compliance/` RoPA

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-02 (implementer, self-review): AC-48 "attached as primary only when the product has none" is not done as written: slice A's `attachPhoto` refuses a pending photo as primary ("a pending or rejected photo is never primary", AC-23, the partial unique index of `0004`), and the photo step must follow the manual path. The photo is attached `pending`, not primary; the admin makes it primary in the editor once approved. The founder may rule otherwise (an auto-promote on approval is a slice A change).
- 2026-12-02 (implementer): AC-44's "after Apply the PDP price, `Offer.price` and `quote()` are the same integer" is not asserted end to end here: Apply writes the price only through `supersedePriceIn` / `replaceDraftPriceIn`, the editor's own command, so the existing PDP and `quote()` suites cover the read side. A render-level fixture (T-46's last clause) and T-51 (e2e founder path), T-52 (axe on the Apply, report and photo states) and T-53 (visual baselines at 1440 and 390) are owed: they need the build slot with seeded imports, a running server and baselines. TASK-319's owed T-52/T-53 for the upload and check states join them.
- 2026-12-02 (implementer): the editor's slug refusal id (`exposed`) and the import's (`copy.slug_locked`) are still not aligned (TASK-319's carry-forward); not touched here.
- 2026-12-02 (implementer): a florist's `demo` status: the plan accepts a demo florist outside production (AC-45) and Apply saves its price through `saveMapping` directly, as the spec names; the editor's `writeSupplier` refuses demo florists in every environment. In production both refuse.
- 2026-12-02 (implementer): the "uploading and checking" live-region progress of the upload page (TASK-319's carry-forward) is not built: the upload is one form post; the Apply button shows "Applying…" while the action runs.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Design

The boards the row waited for exist and were matched: `docs/design/wireframes/admin-catalogue-import-desktop.dc.html` and `-mobile.dc.html` (ready with Apply present, applying, changed since the check, fault while saving, applied report, applied twice refused, photo step with matched and refused files, photo rules refusal, photo step closed).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: slice A's commands gain transaction steps (`saveProductIn`, `saveTiersIn`, `saveCopyIn`, `supersedePriceIn`, `replaceDraftPriceIn`, `catalogueRefusalOf`); `planImportWrites`; `applyImport`; integration tests green on a scratch Postgres 16.
- 2026-12-02: Apply action, applied report, photo step (route, island, `addImportPhoto`), messages, runbook §2a, RoPA row 29, unit and scan tests, mutation runs. Next: gates, build, PR ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR https://github.com/itsahmeds/flowers-overseas/pull/600: slice A's commands gain transaction steps (`saveProductIn`, `saveTiersIn`, `saveCopyIn`, `supersedePriceIn`, `replaceDraftPriceIn`, `catalogueRefusalOf`; `priceContext`'s VAT falls back to `country.vat_rate_bp`); `planImportWrites`; `applyImport` (one transaction, import row and product locks, plan-hash re-check, §14.5's command order, reasons on the audit rows they cover, one `invalidate()` with the union, none for drafts only); the Apply action, refusal bands and applied report (`importReport`); the photo step (`matchImportPhoto`, `addImportPhoto`, `POST /admin/api/catalogue/import/[id]/photos`, `ImportPhotoDrop`); runbook §2a; RoPA row 29. No migration, no dependency. Tests: integration 9 (fault at the last write, fault at row 137 of 150, stale, expiry, error rows blocked, reason on the audit row, the full write path with request ids and the report, drafts-only and concurrent Apply, the photo step with an R2 fake and a fetch spy); unit +7 plan writes and photo match, 13 source scan; the permission suite lists the new action and handler. Mutation runs: 4, each red. Clean-env `next build` (staging env, no `.env.local`) in the build slot: exit 0, the photos handler listed; run because the change adds a route and a client island. Owed (carry-forwards): T-51, T-52, T-53, the render-level `Offer.price` = `quote()` fixture.
