# TASK-621 — Align not-found tests with the TASK-617 rulings

Row: `TASKS.md` → TASK-621. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-621`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### NF-1: TASK-617's three escalations, ruled; align the tests
- Severity: P3
- Rulings (orchestrator, delegated under the 2026-10-31 blanket approval; answers TASK-617 E1 to E3):
  - E1: a path no locale owns answers the root 404 (real document, `lang="en"`, title, letter). Accept it. Change `locale-not-found` L33's `/de/kwiaty-dla-firm` expectation to the root 404 with a real body. A localised routing-level 404 needs a spec 003 AC-8 amendment; logged for later, not now.
  - E2: CLAUDE.md wins: go-live is a data flip, so flag-gated pages (subscription, reviews, review-policy) stay prerendered. `head-dash-scan` L370 accepts a 404 for a page whose flag is off (it is noindex and outside the sitemap); every other prerendered path must still be 200.
  - E3: React ships the empty shell for a thrown `notFound()`; the tracking lookup form without JavaScript on a 404 is not reachable on Next 16.4.6 without breaking the 404 status. Keep the 404 status. Mark the JS-off form case in `tracking.spec.ts` L76 as `test.fixme` with a one-line reason pointing at this finding, so it stays visible.
- Fix: those three test changes only; each new expectation must fail if its subject is removed (a planted 200 for an unowned path, a planted 404 on a non-flagged prerendered path).
- Found by: TASK-617 fixer (PR 820).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `tests/e2e/locale-not-found.spec.ts`, `tests/e2e/head-dash-scan.spec.ts`, `tests/e2e/tracking.spec.ts`, `docs/tasks/TASK-621.md`, the TASK-621 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: re-proved on PR 820's run 48505395749: the three cases are red there (`locale-not-found` /de; `head-dash-scan` L370 on exactly the 36 gated paths; `tracking` L76 timing out at 30 s). The three test changes are committed (2a4a359cc), draft PR #825 is open, typecheck, lint and format:check exit 0. Next: rebase, ready, `ci:full`, read the three cases on the head SHA.
- 2026-12-10: CI run 48513244716 on 1e4bb0ec5: the three cases green or fixme as ruled; ## Result filled.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #825 has three e2e test changes and no application code. (1) `locale-not-found`: `/de/kwiaty-dla-firm` expects the root 404 (`lang="en"`, the title `meta.notFound.title`, the English letter, Home `/en`). (2) `head-dash-scan`: a prerendered 404 is accepted only for a path a registered flag gates (`GATED_BY`: `subscriptions.open`, which gates the plan pages, and `reviews.invite`, which gates the reviews page and the review policy; keys checked by `FlagKey` and `flagDefinition()`, paths built by `localePath`, `infoPageSegments` and `REVIEWS_ROUTE_SEGMENT`), and only with `noindex`. There is one new case with planted inputs: a 404 on `/{locale}` is refused, a gated 404 with `noindex` is accepted, and a gated 404 without `noindex`, a gated 500 and a gated `product` entry are refused. (3) `tracking` L76 is `test.fixme` with the NF-1 reason. CI run 48513244716 on 1e4bb0ec5: `locale-not-found` /en and /de green in both projects; `head-dash-scan` green in e2e-desktop ("read 3850 of 3850 documents ... 36 flag-gated pages answering 404 with their flag off"), planted case green; tracking L76 skipped as fixme in both projects. The run is red elsewhere, outside this task's files, on failures that were already in PR 820's run (text-fit, home-v3-products, listing-first-screen, frame-laptop-band, hub-first-screens) and on two new ones (photo-morph L463; unit `admin-scans.test.ts`, two cases at about 5.5 s). Carry-forward: the localised routing-level 404 (ruling E1, a spec 003 AC-8 amendment) and the JavaScript-off tracking form (E3) stay open.
