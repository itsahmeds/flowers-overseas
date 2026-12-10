# TASK-594 — Country go-live fiscal fields: the VAT rate is entered and confirmed as a percentage, and VAT rate and supply model can be corrected later with a required reason (spec 012b AC-24)

Row: `TASKS.md` → TASK-594. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-594`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### ADM-3: A mistyped VAT rate or supply model at go-live cannot be corrected anywhere in admin
- Severity: P1
- Persona: owner
- Where: `src/modules/admin/countries.ts:596-641` (`setGoLiveFiscalFields` refuses `FISCAL_FIELD_ALREADY_SET`); `src/app/admin/(signed-in)/countries/[iso2]/page.tsx:380-396` (free-text "basis points" input with no echo or confirmation); `src/app/admin/(signed-in)/countries/[iso2]/edit/view.tsx:564` (`FixedCard`, "Not changed here"); `src/modules/admin/country-edit.ts:54-58` (`CountryOperationsEditSchema` has no VAT or supply-model field); `messages/admin/en.json:4055` ("Changing a value already set is not built yet.")
- Owning spec and AC: specs/012b §2.9 line 126 and AC-24 (slice B "edits `vat_rate_bp` ... and `supply_model`"); TASK-305 (in_review) owns AC-24
- What happens: the go-live form asks for "VAT rate, in basis points".
  - If the owner types `230` (meaning 23 %) or `23`, the save succeeds with 2.3 % or 0.23 %.
  - The page then shows the percentage, but the form is gone and every further save is refused.
  - The suggested price, the margin check, finance VAT lines and invoices all read `vat_rate_bp`, so a typo spreads to tax figures. The only fix is SQL.
  - TASK-305's merged edit page deliberately leaves both fields read only, and its brief has no carry-forward for them.
- Proof: `if (alreadySet.length > 0) { return { ok: false, reason: "FISCAL_FIELD_ALREADY_SET", ... } }`, and the edit page copy "Changing a value already set is not built yet."
- Fix: before saving, show the rate as a percentage with a confirm step, and either add `vatRateBp` and `supplyModel` to `CountryOperationsEditSchema` with a required reason (AC-24) or record the gap as a TASK-305 carry-forward.
- Confidence: high

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/admin/countries.ts`, `src/app/admin/(signed-in)/countries/[iso2]/**`, their schemas, message keys and tests, `docs/tasks/TASK-594.md`, the TASK-594 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From the implementer (2026-12-10):** prices already saved keep their own `country_price.vat_rate_bp`. The admin price editor and bulk upload read the latest price row's rate before `country.vat_rate_bp`, so after a correction, new prices still copy the old rate while price rows exist. Repricing them needs its own spec clause (spec 005 or 012b).
- **From the implementer (2026-12-10):** `docs/design/wireframes/admin-country-edit-*.dc.html` still lists this correction under "Not here". The fiscal card and its confirm step reuse the page's guide and delivery confirm pattern but have no board. A designer needs to draw them.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: re-proved ADM-3 on main (`fab81b8f0`): `setGoLiveFiscalFields` refuses `FISCAL_FIELD_ALREADY_SET`, the edit page shows both values read only, and no other path writes them. Real.
- 2026-12-10: `correctFiscalFields`, the percentage input and confirm step on both pages, and the tests are built and pushed. PR #784 is open.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

The finding is real, and PR [#784](https://github.com/itsahmeds/flowers-overseas/pull/784) fixes it with no migration.

What changed:
- New command `correctFiscalFields` in `src/modules/admin/countries.ts`. It needs `country.status` (admin) and a reason, validates with `GoLiveFiscalFieldsSchema`, writes only the changed columns of `public.country`, audits as `country.fiscal.corrected`, and invalidates once.
- The edit page has an admin card, "VAT rate and supply model". Its confirm step shows the rate as a percentage with its basis points.
- The go-live form now takes the VAT rate in percent and confirms it before saving. `FISCAL_FIELD_ALREADY_SET` and AC-25 are unchanged.
- Orders keep their rate: `order_line.vat_rate_bp` is never written.

Tests (unit only; no database):
- New file `tests/unit/admin-country-fiscal.test.ts`: 42 tests, including a round trip of every rate from 0 to 10 000 bp.
- `admin-country-edit-page.test.tsx`: +9 tests, 1 updated.
- `admin-countries-pages.test.tsx`: +5 tests, 2 updated.
- `url-pii.test.ts`: 5 query keys registered.
- 11 touched files, 301 tests green.

Red runs:
- With the command reverted to main, 14 tests fail.
- The "write every given field" mutation and the float-parsing mutation each turn tests red.

Not run: `tests/integration/country-go-live.test.ts`, which needs a database. Its SQL is unchanged.

Handed on: the two carry-forwards above.
