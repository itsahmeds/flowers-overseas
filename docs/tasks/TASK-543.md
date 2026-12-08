# TASK-543 — Old home page code out and size budgets met: delete the sentence picker, `OccasionTiles` and the other files the old home page left unused (TASK-539 item 4, about 37 files; prove each has no importer), then bring the header bytes (6,496 B against 6,144 B), Idea 6 CSS (317 B against 300 B) and the codebase map (57 KB against 20 KB) under their budgets by removing weight, never by raising a budget

Row: `TASKS.md` → TASK-543. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-543`; keep it current by editing this file, not the row.

## Binding

TASK-539's result left item 4 as a carry-forward: the sentence picker and `OccasionTiles` from the old home page, about 37 files, are unused. Delete only files with no importer (prove it with a search per file and the build). Then the three budgets red on main: header 6,496 B against 6,144 B, spec 042 Idea 6 CSS 317 B against 300 B, `docs/codebase-map.md` 57 KB against 20 KB. Meet each by removing weight; a budget change needs the orchestrator's ruling first. TASK-083 is held because its stale brief would delete the `public/media` home hero: do not touch `public/media`. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-08, the codebase map's 20 KB cap cannot be met by a leaner generator** (to the
  orchestrator; `open`). The map is 57,431 B after this PR. `tests/unit/codebase-map.test.ts`
  requires every module barrel, config module, route file and script as a backticked label, and
  AC-33 asks one line per entry with its purpose. 574 entries: their labels alone, with no purpose,
  spec or tests column, are 23,663 B, plus 1,100 B of the hand table. Routes grouped one row per
  directory (243 directories, 406 files) still take 14,847 B with no purpose. So 20 KB needs a
  ruling, not text trimming: either (a) spec 001 amends AC-33 so routes are listed per route tree
  (or route entry files only) and the listing test follows, or (b) the cap moves. Map item not
  changed here beyond the regeneration.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: dead home code out (sentence picker, island chunk, `/api/send`, `OccasionTiles`,
  `occasion-model`), five unused keys deleted, tests repointed. Next: header bytes, then the map.
- 2026-12-08: header bytes 6,496 -> 6,101 B (worst of four paths): six long header class lists
  moved to `fo-*` utilities in `globals.css`. Idea 6 CSS is 293 B on main already. Next: the map.

## Result

PR [#660](https://github.com/itsahmeds/flowers-overseas/pull/660). Deleted 9 files, each with no
importer outside the ui barrel, the dev gallery and its own tests (searched `src`, `scripts`,
`tests`, `.github`): `SentencePicker.tsx`, `SentenceIsland.tsx`, `sentence-model.ts`,
`OccasionTiles.tsx`, `occasion-model.ts`, `deferred/lazyIslands.ts`,
`deferred/InteractionLoaders.tsx`, `app/api/send/[locale]/route.ts`, `api-send-route.test.ts`;
their barrel exports, the `home-sentence` deferred island, the gallery's tiles row and their cases
in 12 test files went with them. Five keys only they read (`home.sentence.{frame,heading,notYet,
occasion}`, `finder.country.label`) left `en`, `de`, `pl` and their meta (`i18n:check` named
exactly these; the ledger keeps its history rows, `review:index --check` 0). Budgets: header plus
Menu 6,496 B -> 6,101 B Brotli (worst of `/en` 6,093, `/en-gb` 6,101, `/en/poland/flowers` 6,072,
`/en/france/flowers` 6,064; cap 6,144) by moving six long class lists into `fo-*` utilities in
`globals.css` (same lists, same computed CSS); Idea 6 CSS measures 293 B against 300 B on main
already (the 317 B figure is TASK-310's), no change; the map is escalated (above). Tests: one new
support helper (`tests/unit/support/applied-utilities.ts`) so header class assertions read the
expanded lists. Gates: typecheck 0, lint 0, format:check 0, i18n:check 0, check:no-db 0,
codebase:map --check 0, 21 touched unit files 1,254 green and 1 red (the map's size case, red on
main), clean-env staging `pnpm build` 0 in the build slot (to confirm the route removal and the
utilities in the built CSS).

Carry-forwards:
- `home.sentence.who` and its voice exception and relay exemption stay: the key is the one A22
  sanctioned "my partner" use, read by `src/config/voice.ts` and `honesty.ts` and by four test
  files; removing it is a spec 004 A22 change.
- Still unused after this PR: `ProofRow.tsx` (only the dev gallery and tests render it) and
  `trending-provider.ts` with `src/config/trending.ts` (only the barrel); left for a task of their
  own, as they carry honesty-gate tests.
- `tests/e2e/deferred-chunks.spec.ts` pinned an island list already stale on main (no
  `search-suggest`, `saved-offer-note`); it now lists the five islands main has.
