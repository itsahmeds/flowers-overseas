# TASK-304 — Spec 012b slice B locale and link overlays

Row: `TASKS.md` → TASK-304. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34).

## Binding

Spec 012b §12 slice B task 12. Founder approval 2026-10-20, "all defaults, keep going" (every §13 default; Q16: C2 yes, C1 in part, C3 no).
- **ACs owned:** AC-34, AC-35; tests T-34, T-35.
- **Slice B: not dispatchable before the first real order** (spec 012b §13 Q15, founder default). Listed so every AC of spec 012b has an owner; the orchestrator re-reads the spec and refreshes this brief before dispatch.
- **Review class: keeps the breaker** (CLAUDE.md DoD 4): review authority, indexability, dates or VAT.
- New admin strings go in `messages/admin/en.json` only (the `admin` surface does not count toward spec 003 A17's share) and ship `reviewed: false`; the 012b artboards' `[slot]`s are proposed wording the founder approves as one batch. No public catalogue or meta file changes (AC-27).
- Migrations are numbered at implementation after the last one merged, each with a `.down.sql` the round-trip test runs (§12). Integration tests run on a throwaway local Postgres 16 only, never `.env.local`'s `DATABASE_URL` (Neon production).

## Read

- `specs/012b-cms.md`: `## 0. Index`, then §2, §5 and §9/§10 for the ACs below, and §14
- `docs/codebase-map.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-08 (implementer): T-34's e2e half (`/de` in a browser after a toggle, within 60 s) is not written; the unit test proves the switcher, indexability and hreflang sets and the integration test the toggle's re-read then purge.
- 2026-12-08 (implementer): the purge set (`siteOverlayTags()`) reaches homes, hubs, corridors, listings, product pages, reviews pages and the sitemaps; info and legal pages pick a switch up on their own revalidate (one hour). A site-wide tag in `src/lib/cache.ts` would close it.
- 2026-12-08 (implementer): the integration file `tests/integration/cms-overlays-editors.test.ts` was not run locally (no Postgres 16 on this machine); CI runs it.


## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-08, the "not dispatchable before the first real order" line (spec 012b §13 Q15): lifted by the founder's ruling of 2026-12-08, "Make all the CMS, admin panels, and everything" (`.claude/state/founder-requests.md`). Answered; not reopened.
- 2026-12-08, `locale.{code}` overlays `shown`, not `isLaunch`: spec 012b §2.9 says "overlays `isLaunch`", but AC-34 wants `/de` still 200 `noindex` when off, and `isLaunch` is the routing gate (off would 404). Spec 003 §14 A-founder-2026-10-14c split the switch out as `shown`, whose own doc names this takeover. Implemented on `shown`; the behaviour is exactly AC-34's. To the orchestrator in PR #626; no answer needed unless it disagrees.
- 2026-12-08, the switch takes effect only once toggled: the overlay reads a key's global scope row and nothing else, so a key nobody toggled keeps following its file and a later task that flips `published` or `shown` in the file still works. Recorded in PR #626.


## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: overlay core (`src/config/site-overlays.ts`), registry entries, migration 0068 rows, `/admin/flags` rows, toggle readiness and purge, boot priming and the build snapshot step; unit tests green. Integration test written, skipped locally (no Postgres binary on this Mac).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #626 (feature PR with TASK-305). `locale.{en-gb,de,pl}` and one `link.{id}` per site link join the flag registry (`LOCALE_OVERLAY_FLAGS`, `LINK_OVERLAY_FLAGS`), seeded by migration 0068 with today's file values. An explicit global row overrides the file: `getLocaleRegistry()` overlays `shown` (so the switcher, `isLocaleIndexable`, hreflang and the sitemap index follow, and `/de` stays routed with `noindex`), and `isPublished()` overlays `published`. A link switch turned on is refused (`not_ready`, `link.target_missing`) while no URL of its target is a page now (`existsNow`). A toggle re-installs the overlay, then purges `siteOverlayTags()` once. Boot priming in `instrumentation.ts`, and `SITE_OVERLAY_BUILD_SNAPSHOT` for the build workers. Tests: unit 6 (`tests/unit/cms-overlays.test.ts`), integration 3 of 6 in `tests/integration/cms-overlays-editors.test.ts` (CI). New admin keys: 5, listed in the PR.
