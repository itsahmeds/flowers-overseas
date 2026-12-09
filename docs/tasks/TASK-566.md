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

- **2026-12-09, budget (to the orchestrator): code cuts alone leave Lighthouse 220 to 870 B over.** After this PR every audited body set is 3.3 KB or more under 131 072 B (hub 127 351 B), but Lighthouse reads `/en` 131 292 B (11 requests), hub 131 935 B and corridor 131 940 B (12), listing 132 755 B (13), because the Brotli origin is HTTP/1.1 and repeats a 380 to 384 B head on every chunk (4.2 to 5.0 KB a page; an HTTP/2 edge indexes it away). What is left to cut without removing a feature is about 450 B (one request, by merging the search-suggest island into the motions' lazy chunk) and 680 B on hub and corridor (one request, by giving the business and plan pages their own routes): still over, or under by a few hundred bytes. Options: (a) trim the fixture's per-chunk head toward HTTP/2 (drop `etag`, `last-modified`, `vary`, `Keep-Alive` on immutable chunks: about 120 B a request), a measurement change, not a budget change; (b) merge the lazy chunks and split the two routes for a few hundred bytes of margin; (c) a founder decision on the budget. `open`.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: measured main in the build slot (load 1.90): Lighthouse `/en` 132 066 B, hub 134 817 B, corridor 133 659 B. The December growth: `BusinessForm` (TASK-479) in the `[segment]` script set (hub, occasions index, info pages: 2 751 B), `PlanBuyForm` (TASK-482) in the `[segment]/[child]` set (corridor, listings: about 1 600 B), the saved-offer island (TASK-486) fetched on every page (826 B), the search-suggest island (TASK-520, 2 199 B, spec 045 says after paint, kept).
- 2026-12-09: a server-side `await import()` of the form does not help (Turbopack still lists its chunk); `React.lazy` loaders do. Saved-offer chunk now waits for `fo_ref_n=1`. Re-measured (load 3.86): `/en` 131 292, hub 131 935, corridor 131 940, listing 132 755. Escalated the remainder (header gap).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[#731](https://github.com/itsahmeds/flowers-overseas/pull/731). The business and plan forms load through `React.lazy` loaders (`BusinessFormLoader.tsx`, `PlanBuyFormLoader.tsx`), so their chunks left every other page of the `[segment]` and `[segment]/[child]` routes; the saved-offer note's loader mounts its island only while `fo_ref_n=1` is set. No feature removed, no budget raised. Lighthouse script transfer, one run per URL over the Brotli origin, local build (staging env): `/en` 132 066 to **131 292 B** (load 1.90 / 3.86), hub 134 817 to **131 935 B**, corridor 133 659 to **131 940 B**: 2 882 B and 1 719 B less on the task's two pages, **still over 131 072 B** (escalation above). `budget:client-js` now leaves the saved-offer chunk out (`SAVED_OFFER_NOTE_MARKER`), and the header gap is documented and reconciled in `tests/unit/client-js-budget.test.ts` (bodies 127 351 B + 12 heads of 382 B = Lighthouse 131 935 B). Tests: unit `saved-offer-note-loader.test.tsx` (2), `layout-client-graph.test.ts` +2 (the two routes reach the forms only through their loaders), `client-js-budget.test.ts` +3 (marker, header head, reconciliation) and updated marker pins, `product-card-preview.test.tsx` pin. Local builds only for the measurement (the task is a byte budget). Handed on: the escalation's options.
