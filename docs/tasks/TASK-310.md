# TASK-310 — Spec 042 soft loading (042-4)

Row: `TASKS.md` → TASK-310. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34).

## Binding

Spec 042 §5.3.4, §13 Q9 (spec 006 amendment, approved) and Q10 (the priority image keeps a colour fill); advisor fix F5: the generator reads published variants, never `.local/` originals.
- **ACs owned:** AC-15, AC-16, AC-17; tests T-15 to T-17.
- After TASK-290 (spec 043 makes the `MediaAsset` placeholder box wordless; this task gives it its background).
- One implementer for the pipeline script and `MediaAsset` (§12).
- `docs/design/` artboards from PR 297 (spec 042): `system/motion-interactions.dc.html` motion 16, `system/motion.dc.html` motion 11 (fades over the placeholder), `product-*` (cover before its photo). Match them pixel for pixel.
- Spec 042's shared ACs (AC-1 to AC-6) are TASK-313's; this PR still records its own idea's row of the §5.3.0 byte table in `## Result` (AC-1) and runs AC-3 to AC-6 for its idea. The first idea PR to land creates `tests/unit/interactions-budget.test.ts` and `interactions-css.test.ts`; later ones extend them.
- One build-time boolean per idea in `src/config/interactions.ts` (§12): no runtime flag, no database read on the render path.
- No counted message key is added (AC-5: the `en-gb` unreviewed share is unchanged by the diff).
- **Review class: keeps the breaker** (CLAUDE.md DoD 4): a data flow into the seed (`media-lqip.json`, `seed:check`) and the LCP image.

## Read

- `specs/042-premium-interactions.md`: `## 0. Index`, then §5.2, §5.3 for the idea, §9 and §10 for the ACs below, §13
- `docs/codebase-map.md`
- `MediaAsset` in `src/modules/ui`, `scripts/` media pipeline, `seed/data/`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/plan-tasks` (orchestrator, 2026-10-20):** spec 042 review (PR 284, nit 1): spec 042 §5.2 says `media:lqip` "runs the same ... in CI", while spec 006 §14 A-founder-2026-10-20a clause 2 calls it a by-hand generator that may fetch from R2. Pick one before building, state it in the PR description, and escalate if the choice changes either spec's AC.
  - **Answered (builder LQ, 2026-12-08):** by-hand generator (spec 006 clause 2). It reads published variants only (committed `public/` copy, else the media origin by object key), never `.local/`, so it runs the same in any worktree; it fetches, so CI does not run it and holds the committed file through `seed:check`. No AC changes.
- **Left open by TASK-310 (builder LQ, 2026-12-08):**
  1. A photograph approved in admin after the last `pnpm media:lqip` run has no row: its box keeps the paper colour until someone runs the command and commits the file (`seed:check` names the missing row only for `seed/data/media.json` assets).
  2. `tests/unit/interactions-budget.test.ts` idea 6 CSS test is red on main (321 B against 300 B; 317 B on this branch): TASK-311's measurement, not touched here.
  3. The home and product page show a page-level layout shift of about 0.0001 from a web font's text reflow (hero text node, product price `strong`). No shift has a photograph box as its source, which is what T-16 asserts; the font shift belongs to spec 004's font work.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08 builder LQ: `scripts/media-lqip.ts` + `seed/data/media-lqip.json` (171 rows, fetched from `media.flowersoverseas.com` by object key, checksums verified), `MediaLqipFileSchema`, `seed:check` rows, `softLoadingStyle` in `MediaAsset`, `interactions.softLoading`. Unit tests green; e2e spec written; clean-env build next.
- 2026-12-08 builder LQ: first build showed the bare upscale as a mosaic; added motion 16's blur layer (`[data-fo-lqip]::before`, the board's `blur(14px)`, `inset: -24px`) so it matches the drawn look. Rebased on main; final build, e2e and HTML growth on the head.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #625. `pnpm media:lqip` (`scripts/media-lqip.ts`) writes `seed/data/media-lqip.json`: 171 rows, one per approved asset, each from the asset's smallest published WebP (committed `public/` copy, else `media.flowersoverseas.com` by object key, SHA-256 checked), never `.local/`; placeholders 16 x 20 WebP, 110 to 224 decoded bytes (cap 300), plus the mean colour. `MediaLqipFileSchema` holds the cap; `seed:check` reports `lqip-missing` and `lqip-unknown-asset`. `MediaAsset` paints the placeholder as each non-priority box's `background-image` (blurred by a `::before` layer, the board's `blur(14px)`), the priority box only `background: rgb(fill)`; placeholder-state boxes stay paper; switch `interactions.softLoading`. Tests: unit `media-lqip.test.ts` (10), `ui-media-asset.test.tsx` (+4), `interactions-budget.test.ts` (+4 idea 4), `seed-dataset.test.ts` (list); e2e `soft-loading.spec.ts` (8, run locally against the clean-env build: all pass). **AC-1 row, idea 4:** JS 0 B; CSS growth 37 B Brotli (cap 200); HTML growth on the built pages (page less the same page with every soft-loading style stripped, markup and RSC copies, Brotli 11): home `/en-gb` 1,353 B, listing `/en-gb/poland/flowers` (24 cards) 3,375 B, product `amber-hour` 1,430 B (cap 4,096); unit render: home 1,194 B, listing 2,636 B. Build run in the slot because the e2e and the built HTML bytes need it (load average 18 to 30 during the build). Clean-env build exit 0 on `d24a4a754`.
