# TASK-396 — Coverage and go-live: `/admin/coverage` (core range first, florist count per product and country, warning under 2, the hidden note at 0, waitlist counts), `goLivePreflight`'s "Core range in {country}" item with the audited override, `coreRank` and `sortWeight` editable in the admin

Row: `TASKS.md` → TASK-396. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-396`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Founder 2026-10-24: "shop ok", "apply shop", "b" (no price before a country; a country must be chosen before any priced page), "trust" ("our florist" stays), "2" (trust bar option 2), "trust copy ok". Countries are data: no code names a country (AC-73).
- **Spec and design are on `main`:** spec 004 §14 A-founder-2026-10-24a (PR 391, with its pointers in specs 005, 007, 008, 009, 010, 011, 012b, 043) and the commerce boards (PR 372). Match the artboards named under Read pixel for pixel; `docs/design/README.md`'s "commerce structure leads the code" row lists the board escalations, and this task removes its part of that row.
- **Self-review (founder 2026-10-22):** `## Self-review` in the PR with every owned AC at file:line and its test, the mutation that turned each AC assertion red, and the awkward cases where the class keeps the breaker. CI green on the head SHA.
- **Copy headroom is zero (spec 003 A17, AC-112):** add only keys from the amendment's i18n table that this PR renders; each new key on an indexable page needs the founder's `record-approval` on the branch before merge; never set `reviewed: true` yourself; print `i18n:check`'s `en-gb` share before and after. No em dash anywhere.
- Item 12 and the spec 012b pointer: `/admin/coverage` (`catalogue.read`, 403 without), rows the core range in rank order then every other active product, columns the shop countries and every country with an active florist, each cell the count of active linked florists; a core cell under `CORE_MIN_FLORISTS` carries the warning (text and icon), and at 0 in a shop country says the product is hidden from country-less pages; reads the same `coreRange()`; no personal data; the waitlist's confirmed counts per country (AC-86's admin clause, no addresses).
- `goLivePreflight` (TASK-300) gains "Core range in {country}": fails with any 0, warns with any 1, passes otherwise; the typed-code override is audited (Q-24i). `coreRank` (on the product page, TASK-297) and `sortWeight` (on the country page) editable under `catalogue.write`, audited, the list kept within 8 to 12. A publish that changes the shop set or the core list re-renders every country-less page.
- Class: keeps the breaker (a go-live gate, the audit trail).

## Read

- `specs/004-design-system-layout.md` §14 A-founder-2026-10-24a item 12, AC-113
- `specs/012b-cms.md` §14 A-founder-2026-10-24a pointer
- `docs/design/wireframes/admin-coverage-*`
- `docs/codebase-map.md`

## Carry-forwards

- **From `/plan-tasks` (orchestrator, 2026-10-24), keyless strings:** the boards mark several strings `[slot]` with no message key. Do not invent a key or text: list each one this PR needs, with a proposed key and text, in the PR and here as an escalation for the founder's copy batch.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-11-28, to the founder's copy batch (open): the coverage board's dotted `[slot]` strings had no keys. This PR adds them as `admin.coverage.*`, `admin.countries.coreRange.*`, `admin.countries.order.*` and `admin.catalogue.core.*` in `messages/admin/en.json` with the board's proposed wording, every one `reviewed: false` (admin copy ships unreviewed, spec 012 §7). The core rank and sort weight cards have no board (the boards draw neither control); they reuse the admin card, field and button as drawn elsewhere.
- 2026-11-28, to the orchestrator (open): migration `0051_core_rank_backfill` needs `0051` (TASK-496) and `0052` (TASK-481) on main first: `pnpm db:check` refuses a gap, so this PR merges after both. Tested locally renumbered to 0051 (up, down, up; an admin-set list is left alone).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 19:20 Coverage matrix (`src/modules/admin/coverage.ts`, `/admin/coverage`), the preflight's core-range item with the audited override, `setCoreRank` / `setCountrySortWeight` with their cards, `catalogue.read`, the nav entry. Pushed, draft PR 568.
- 19:25 The catalogue reads `product.core_rank`, the registry overlays `country.sort_weight`, the seed writes both, `0051` backfills the rank on a database seeded before `0050`.
- 19:30 Unit tests (`tests/unit/admin-coverage.test.tsx`, country page, tags, permissions) and the PG16 suite (`tests/integration/admin-coverage.test.ts`). Found and fixed: `.gitignore`'s `coverage/` hid the route; a negation re-includes it.
- 12-01 03:00 Finisher: merged origin/main (map regenerated), typecheck, i18n:check, eslint, unit (24 files) green; db:check passes renumbered to 0051, refuses the gap as 0053; clean-env build in the slot. No local Postgres today: the PG16 suite (green 11-28) is CI's.

## Result

PR 568. `/admin/coverage` (`catalogue.read`: admin, ops, content; 403 otherwise) lists the core range by rank, then every other active product by name, against the shop countries and every country with an active florist; each cell counts active florists linked (`can_fulfil`) with coverage there; a core cell under `CORE_MIN_FLORISTS` says "under 2", a core cell at 0 in a shop country says "hidden before a choice"; which core products show before a choice is asked of `coreRange()`; the confirmed waitlist counts sit in the last row (and below, for countries that are not columns), no address. `goLivePreflight` carries `coreRange` (`fail` with any 0, `warn` with any 1, `pass`), shown in the go-live card; it is not a reason, so the typed code goes past a failure and the flip's audit reason ends `core range override: no florist for <SKUs>`. `coreRank` (product page) and `sortWeight` (country page) are editable under `catalogue.edit`, audited, the core list held to 8 to 12; each save invalidates every locale's home and hubs. The catalogue now reads `product.core_rank` (TASK-070's carry-forward), the registry `country.sort_weight`. Tests: unit 31 new in `admin-coverage.test.tsx` plus 3 in the country page test, 2 tag rows, 1 permission row; integration 10 in `admin-coverage.test.ts`; `country-go-live`, `catalog-db-providers` (AC-27 parity) green against PG16.

Carry-forwards:
- **The phone layout** of the board (per country first, then `/admin/coverage/{iso2}`) is not built: the phone gets the same table, scrolling sideways.
- **"Core except one country"** is read as "core products missing in exactly one column"; the board does not define it further.
- **The e2e half of T-119 and T-92's admin part** is not written: it needs a signed-in admin against a seeded database.
- **The launch email** (TASK-395's carry-forward) is still not built.
- **Merge order:** 0053 needs TASK-496's 0051 and TASK-481's 0052 on main first (`pnpm db:check` refuses the gap).
- **An admin save marks the row `source = 'real'`** (`audit_mark_real`), as every admin write does, so a re-seed leaves an edited product or country alone.
- 12-01 orchestrator: renumbered to 0051 so it merges first; TASK-481 keeps 0052, TASK-496 moves to 0053.
