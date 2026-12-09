# TASK-566 — Page script over budget again: Lighthouse counts 133 613 to 134 771 B of script transfer on hub and corridor pages against `CLIENT_JS_BUDGET_BYTES` 131 072 B (found by TASK-095); find what the December merges added to the shared client bundle and trim it back under the budget without raising it

Row: `TASKS.md` → TASK-566. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-566`; keep it current by editing this file, not the row.

## Binding

Bring the hub and corridor pages' script transfer back under 131 072 B as Lighthouse measures it, without raising any budget. Start from TASK-376's brief and PR (the same job last time) and diff the client bundle between a November main and today's (the December merges: account links, checkout, express, search, sign-in). Move client code off the shared path, lazy-load what is not needed on first paint, or drop dead code; no feature removed. Make `budget:client-js` and the Lighthouse number agree, or document the header gap in the budget test. Measure inside the build slot, reporting the load average beside each number. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-09, budget (to the orchestrator): code cuts alone leave Lighthouse 220 to 870 B over.** After this PR every audited body set is 3.3 KB or more under 131 072 B (hub 127 351 B), but Lighthouse reads `/en` 131 292 B (11 requests), hub 131 935 B and corridor 131 940 B (12), listing 132 755 B (13), because the Brotli origin is HTTP/1.1 and repeats a 380 to 384 B head on every chunk (4.2 to 5.0 KB a page; an HTTP/2 edge indexes it away). What is left to cut without removing a feature is about 450 B (one request, by merging the search-suggest island into the motions' lazy chunk) and 680 B on hub and corridor (one request, by giving the business and plan pages their own routes): still over, or under by a few hundred bytes. Options: (a) trim the fixture's per-chunk head toward HTTP/2 (drop `etag`, `last-modified`, `vary`, `Keep-Alive` on immutable chunks: about 120 B a request), a measurement change, not a budget change; (b) merge the lazy chunks and split the two routes for a few hundred bytes of margin; (c) a founder decision on the budget. **Ruling (orchestrator, under the founder's delegation, 2026-12-09): option (b)**, both cuts in PR 731, every measured page under 131 072 B as Lighthouse counts it, no budget raised, no feature removed. Done; see Progress and Result.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: measured main in the build slot (load 1.90): Lighthouse `/en` 132 066 B, hub 134 817 B, corridor 133 659 B. The December growth: `BusinessForm` (TASK-479) in the `[segment]` script set (hub, occasions index, info pages: 2 751 B), `PlanBuyForm` (TASK-482) in the `[segment]/[child]` set (corridor, listings: about 1 600 B), the saved-offer island (TASK-486) fetched on every page (826 B), the search-suggest island (TASK-520, 2 199 B, spec 045 says after paint, kept).
- 2026-12-09: a server-side `await import()` of the form does not help (Turbopack still lists its chunk); `React.lazy` loaders do. Saved-offer chunk now waits for `fo_ref_n=1`. Re-measured (load 3.86): `/en` 131 292, hub 131 935, corridor 131 940, listing 132 755. Escalated the remainder (header gap).
- 2026-12-09: ruling (b) applied. The business page and the plan page moved to route files of their own (`business-route.tsx` with `corporate-flowers/`, `blumen-fuer-firmen/`, `kwiaty-dla-firm/`; `planSegmentRoute()` with `[segment]/flower-subscription/`, `blumen-abo/`, `subskrypcja-kwiatow/`), so the shared routes import neither form and the lazy form loaders were dropped. The motions, search suggestions and listing sort share one after-paint chunk (`paintChunk.ts`); the sort's ~430 B now rides on every page, cheaper than its own request on listings. Re-measured (load 11.39 before, 7.83 after): 130 700 B on all four pages, 10 requests each.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[#731](https://github.com/itsahmeds/flowers-overseas/pull/731), under the orchestrator's ruling (b). The business and plan pages have route files of their own, so the `[segment]` and `[segment]/[child]` routes (hub, corridors, listings, info pages) no longer ship either form's chunk; the saved-offer note's island loads only while `fo_ref_n=1` is set; the motions, search suggestions and listing sort load as one after-paint chunk. No feature removed, no budget raised. Lighthouse script transfer, one run per URL over the Brotli origin, local build in the slot: `/en` 132 066 to **130 700 B**, hub 134 817 to **130 700 B**, corridor 133 659 to **130 700 B**, listing `/en/poland/flowers` 132 755 (mid-task) to **130 700 B**, all 372 B under 131 072 B, 10 requests each (before: load 1.90; after: load 11.39 at start, 7.83 at end). `budget:client-js` reads 123.9 KB on the same pages; the gap is 10 heads of 381 to 384 B, documented and reconciled in `tests/unit/client-js-budget.test.ts`. The listing-sort rule (`unmountedIslandMarkers`) is gone: its chunk is now fetched on every page. Tests: unit `saved-offer-note-loader.test.tsx` (2), `layout-client-graph.test.ts` +2 (shared routes reach neither form; each form from its own route files), `client-js-budget.test.ts` (saved-offer marker, header head, reconciliation; marker pins; sort-rule case removed), `deferred-set.test.tsx` (chunk pins). Local builds only for the measurement (a byte budget). Noticed, not in scope: `tests/unit/zod-boundaries.test.ts` fails on main at `checkout/done/page.tsx:56` (`accountNudgeSentFrom()`).
