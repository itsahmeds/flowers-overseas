# TASK-319 — Spec 012b slice A.2 bulk upload, part 1: parse, template, preview

Row: `TASKS.md` → TASK-319. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34).

## Binding

Spec 012b §14 A-founder-2026-10-21b (bulk upload of a florist's bouquets and prices), approved 2026-10-21, founder "bulk defaults" (§13 Q17 to Q28 defaults, advisor fixes F1 to F5 applied). Spec §12 task 14a. Merges after PR 311 (the amendment).
- **ACs owned:** AC-40, AC-41, AC-42, AC-46; AC-15 (`copy.formula_lead` on every free-text field only; the rest of AC-15 is TASK-297's); AC-44 (parsing, currency, same-day, suggested price and warning parts, all at preview); AC-47 (logs, no stored file, the sweep, its routes). Tests T-42, T-43, T-44, T-48, and T-52, T-53 for the upload and preview states.
- Depends on slice A tasks 2, 5, 6 (TASK-293, TASK-297, TASK-298) and TASK-218. It adds no rule of its own: every check is a slice A function with its rule id, and Apply (TASK-320) uses slice A commands.
- **Review class: keeps the breaker** (money, a migration, security, a new dependency).
- **First step:** choose and pin the XLSX library, `pnpm audit` clean, DTD processing off, inflate counted in bytes actually inflated. If no maintained library passes, stop and report: the founder decides whether A.2 ships CSV-only. The npm `xlsx` 0.18.x package is excluded (see §14).
- `NNNN_catalogue_import` follows `NNNN_catalogue_cms`, with a `.down.sql` the round-trip test runs. Integration tests run on a throwaway local Postgres 16 only, never `.env.local`'s `DATABASE_URL`.
- New admin strings in `messages/admin/en.json` only, `reviewed: false`. The import payload is held 24 hours, then purged.
- **Design:** the import pages are drawn in the design PR `docs/design-012b-bulk` (artboards `admin-catalogue-import`); `/implement` waits for it to merge.

## Read

- `specs/012b-cms.md`: `## 0. Index`, then §14 (14.1 to 14.11), §12 task 14a, AC-40 to AC-42, AC-44, AC-46, AC-47, T-42 to T-44, T-48, T-52, T-53
- `docs/codebase-map.md`
- the slice A validators and commands (TASK-297), `parseMinorInput`, `supersedePrice`, `suggestedPrice` (TASK-298), `src/modules/admin/`, `docs/design/` import artboards once merged

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-02 (implementer, self-review): `size_label` is not in `IMPORT_COLUMNS`: the sizes tab has no free label (labels derive from the key, `catalog.tier.*`), so the column would have nowhere to land and adding one is a schema change the spec did not list. A size's label stays derived.
- 2026-12-02 (implementer): a slug change on an exposed product is `copy.slug_locked` (the artboard's id); the single editor refuses the same case with reason `exposed`. Align the two ids when TASK-320 touches the editor's refusals.
- 2026-12-02 (implementer): no client island for upload progress: the form posts to the route and the check page opens (works without JS). The "uploading and checking" live-region state of the artboard is TASK-320's with its Apply progress.
- 2026-12-02 (implementer): the import's VAT rate is the country's latest `country_price.vat_rate_bp`, falling back to `country.vat_rate_bp`, the editor's own source, so the preview's suggested price equals what `replaceDraftPrice` would write.
- 2026-12-02 (implementer): T-52 (axe) and T-53 (visual baselines) for the upload and check states are not added here; CI's a11y suite walks admin pages, the baselines need the build slot and seeded imports. Owed with TASK-320's Apply states.
- 2026-12-02 (implementer): pre-existing reds on main, not this task's: `catalog-barrel.test.ts` (export list, `PLAN_FIRST_DATE_REASONS`, `PlanBuyForm` client graph), `admin-scans.test.ts` (business alert `/admin` path, calendar and capacity importing admin copy, ~100 admin keys missing from `en.meta.json`), `catalogue-cms-permissions.test.ts` (TASK-498's calendar page and action are not in its lists). TASK-434 owns them.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Design

The boards exist and were matched: `docs/design/wireframes/admin-catalogue-import-desktop.dc.html` and `-mobile.dc.html` (upload page, empty, file refused with every file-level message, check with errors, warnings waiting for a reason, ready, expired, applied, 403). Apply, applying, fault, report and photo states are TASK-320's.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: XLSX library chosen: `fflate` 0.8.3 (zero dependencies, published 2026-05-16, already in the lockfile through `@cantoo/pdf-lib` and `pdfkit`, `pnpm audit --prod --audit-level=high` clean) pinned exactly for the zip layer; the SpreadsheetML reader and writer are ours, with no DTD processing at all (any `<!` declaration refuses) and the inflate streamed and counted in bytes actually inflated. The npm `xlsx` package is not used.
- 2026-12-01: migration (renumbered 0063 after PR 596 took 0062), parser, plan, template, routes, pages, sweep, tests. Next: TASK-320.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR https://github.com/itsahmeds/flowers-overseas/pull/597: `0063_catalogue_import` with its rollback (round trip run locally: migrate 0063, rollback to 0062, migrate again), `scripts/db-check.snapshot.json` regenerated at 0063 and live `db:check` green; `src/modules/catalog/import/` (`IMPORT_COLUMNS`, `ImportRowSchema`, zip, XML, XLSX and CSV readers, `parseImportFile`, `planImport`, `floristExportRows`, `buildImportFile`); `copy.formula_lead` as a shared hard rule (copy save, `seed:check`, alt-text save, the import); `src/modules/admin/catalogue-import.ts` (snapshot, the `previewed` row, view, reasons, export); `GET /admin/api/catalogue/import/template`, `POST /admin/api/catalogue/import`, `/admin/catalogue/import`, `/admin/catalogue/import/[id]`; the `catalogue_import_payload` sweep. Tests: unit 31 parser (T-43) + 33 plan, money, slug, export and escaping (T-42, T-44, T-46 preview, T-48) + 3 `copy.formula_lead` fixtures in `catalog-validate`; integration 3 (T-44 checksums and the one row, T-42 export round trip in both formats, the sweep at 23 h and 25 h) + 1 alt-text case in `admin-media`; the 012b route suites list the four new files. Clean-env `next build` in the build slot: exit 0; `pnpm budget:client-js`: every measured URL within budget (both run because the change adds routes and a dependency). Apply, the photo step, RoPA flow 2 and T-52/T-53 are TASK-320's.
