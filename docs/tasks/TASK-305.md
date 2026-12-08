# TASK-305 — Spec 012b slice B country and content editors

Row: `TASKS.md` → TASK-305. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34).

## Binding

Spec 012b §12 slice B task 13. Founder approval 2026-10-20, "all defaults, keep going" (every §13 default; Q16: C2 yes, C1 in part, C3 no).
- **ACs owned:** AC-24, AC-36, AC-37; tests T-24, T-36, T-37.
- **Slice B: not dispatchable before the first real order** (spec 012b §13 Q15, founder default). Listed so every AC of spec 012b has an owner; the orchestrator re-reads the spec and refreshes this brief before dispatch.
- A missing `vat_rate_bp` or `supply_model` no longer pulls this task forward: the go-live screen sets those (TASK-300, §14 A-orchestrator-2026-10-20a).
- **Review class: keeps the breaker** (CLAUDE.md DoD 4): review authority, indexability, dates or VAT.
- New admin strings go in `messages/admin/en.json` only (the `admin` surface does not count toward spec 003 A17's share) and ship `reviewed: false`; the 012b artboards' `[slot]`s are proposed wording the founder approves as one batch. No public catalogue or meta file changes (AC-27).
- Migrations are numbered at implementation after the last one merged, each with a `.down.sql` the round-trip test runs (§12). Integration tests run on a throwaway local Postgres 16 only, never `.env.local`'s `DATABASE_URL` (Neon production).

## Read

- `specs/012b-cms.md`: `## 0. Index`, then §2, §5 and §9/§10 for the ACs below, and §14
- `docs/codebase-map.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-08 (implementer): the country page's edit form for operations and the guide switch is not built: no board draws the editable state (`admin-country-detail` shows them read-only). Server side is ready (`updateCountryOperations`, `setCorridorFlags`, `country.edit`).
- 2026-12-08 (implementer): `attest()` does not yet take the three copy kinds (subject schema, mirror update); add with the copy cutover.
- 2026-12-08 (implementer): `country_locale_content` gets no review guard here (§5.1 item 4 lists it); nothing edits it yet.
- 2026-12-08 (implementer, page half): the first carry-forward above is closed by PR #630 (`/admin/countries/{iso2}/edit`, boards of PR #628).
- 2026-12-08 (implementer, page half): `admin.countries.edit.guide.downBody` ends "The country page stays, because {country} is live." A demo or disabled country with no country page may also take its guide down, and then that sentence is not true. No such country exists today (every entry in `countries.ts` publishes its country page); reword or split the key with the next copy batch.
- 2026-12-08 (implementer, page half): the go-live fiscal form on `/admin/countries/{iso2}` keeps its page-local radio fieldset; moving it onto `AdminRadioGroup` changes the drawn `admin-country-detail` look, so it waits for that board's next pass.
- 2026-12-08 (implementer, page half): `tests/unit/url-pii.test.ts` (red on main, 175 unlisted keys) now also lists this page's query keys (`ianaZone`, `sameDayCutoffLocal`, `deliveryDays`, `sundayDelivery`, `step`, `guide`, `saved`, `unchanged`, `refused`, `field`), all non-personal and drawn on the board; `tests/unit/catalogue-cms-records.test.tsx` counts the section pages (red on main at 12, now 13 with this page). Both inventories are TASK-522's.


## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-08, the "not dispatchable before the first real order" line (spec 012b §13 Q15): lifted by the founder's ruling of 2026-12-08, "Make all the CMS, admin panels, and everything" (`.claude/state/founder-requests.md`). Answered; not reopened.
- 2026-12-08, AC-36 (holidays and occasion rules): the site reads both from build-time JSON (`src/modules/geo/delivery/holidays.ts`, `occasions/calendar.ts`); `country_holiday` and `occasion_country` are not read at runtime and the seed does not write them. An edit could only reach the corridor calendar and the date picker through a database provider swap with its own boot and build snapshots and parity, which spec 012b does not specify (its cutover, §2.2, covered countries and the catalogue only). Open, to the orchestrator: spec amendment or a new task for the holiday and occasion-rule cutover.
- 2026-12-08, AC-37 (add-on, category, occasion copy): same finding. `category_translation`, `occasion_translation` and `addon_translation` are not seeded (`seed/target.ts` lists them as not projected) and the pages read the copy from `seed/data/copy/**` and `src/config/catalogue/*.data.ts`. The review guard and the hash ship now (migration 0068); the edit commands wait for the copy cutover. Open, to the orchestrator.
- 2026-12-08, AC-24 `corridorPagePublished`: there is no column (the cutover left it in `countries.ts`), so its switch needs `country.corridor_page_published`, a schema change the spec lists as data (§2.2) but no migration added. Only `guidePublished` is switchable here. Open, to the orchestrator.


## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: `country.edit` permission, `updateCountryOperations` and `setCorridorFlags` (server side, unit tested), the IANA zone check in `CountryOperationsSchema`, migration 0068 (copy review guard, hash, audit triggers). No admin page: the country detail board draws operations read-only with "Later" and there is no board for the editable state.
- 2026-12-08 (page half, PR #630): `/admin/countries/{iso2}/edit` built from the boards of PR #628: the delivery form (one-step save for demo or disabled, GET confirm step with the diff for live), the guide card with its confirm steps and its absent control, read only without `country.edit`, "Not changed here"; the country page's "Later" banner gives way to the link. `AdminCheckboxGroup`, `AdminRadioGroup`, `AdminSchemaMessage` and `AdminDiff fieldNames="text"` added with their system doc; 42 `admin.countries.edit.*` keys. Unit tests green; clean-env build exit 0 in the slot.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #626 (with TASK-304). AC-24 server side: `updateCountryOperations` and `setCorridorFlags` in `src/modules/admin/country-edit.ts`, `country.edit` (admin, ops), each through `withAdminContext` with a reason and one `invalidate()` of the country facts set; operations parse with `CountryOperationsSchema` (now checking the IANA zone), the guide switch is judged by spec 007's corridor refinement. AC-37 database half: migration 0068 adds `review_copy_hash()`, the three kinds in `review_subject_hash()`, `review_copy_write_guard()` on the three copy tables and the audit triggers of §5.1 item 4. AC-36 and the copy edit commands are escalated (runtime source is the repository). Tests: unit 8 (`tests/unit/cms-country-edit.test.ts`), integration 3 of 6 in `tests/integration/cms-overlays-editors.test.ts` (CI).

Page half: PR #630. `/admin/countries/{iso2}/edit` (`src/app/admin/(signed-in)/countries/[iso2]/edit/`: `page.tsx`, `view.tsx`, `form.ts`, `actions.ts`) after `admin-country-edit-desktop.dc.html` and `-mobile`, plain forms throughout (no client island beyond `AdminPendingSubmit`); the save posts go through the merged `updateCountryOperations` and `setCorridorFlags`, and the page re-parses echoed values with `CountryOperationsSchema`, so each refused field shows the schema's own words with no message in the URL. `corridorIssues()` is lifted out of `setCorridorFlags` so the page and the save judge the guide by the same rule. New primitives `AdminCheckboxGroup` and `AdminRadioGroup` (`src/modules/ui/admin/AdminChoices.tsx`), `AdminSchemaMessage` and `AdminField schemaMessage`, `AdminDiff fieldNames="text"`, all in `docs/design/system/components.dc.html#country-edit`. 42 `admin.countries.edit.*` en keys; `admin.countries.later.*` removed. Tests: unit 33 in `tests/unit/admin-country-edit-page.test.tsx` (wiring, actions on the merged commands, page states) and 1 in `tests/unit/admin-countries-pages.test.tsx` (the link). Still open: AC-36 (holidays, occasion rules) and AC-37's copy edit commands stay escalated above; the `corridorPagePublished` switch waits for its column. Adds one admin page (`countries/[iso2]/edit`) for TASK-522's counts.
