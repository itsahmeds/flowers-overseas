# TASK-617 — Stop prerendering not-found-only locale paths; real 404s readable without JavaScript

Row: `TASKS.md` → TASK-617. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-617`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### CF-3: 52 prerendered locale paths answer 404 as an empty error shell (CRAWL-1 still live with JavaScript off)
- Severity: P1 for ranking hygiene (empty `<html id="__next_error__">` with no `lang`, no title, no body for crawlers and no-JS readers)
- Where: the build prerenders paths whose page always calls `notFound()`: the business and sent pages in locales that do not own the segment (`[locale]/@header/kwiaty-dla-firm`, `blumen-fuer-firmen` and their sent pages have no `generateStaticParams`), and the flag-gated subscription, reviews and review-policy pages. Next 16.4.6 serves those as the bare error shell. With JavaScript off the tracking 404 page shows no lookup form. Red in CI: `head-dash-scan` L370, `locale-not-found` L33, the new JS-off tracking case in `tracking.spec.ts`.
- Ruling (orchestrator, delegated under the 2026-10-31 blanket approval; answers TASK-599's and TASK-606's open escalations): stop prerendering every path whose page always calls `notFound()`. Give each locale-owned segment and its slots `generateStaticParams` for the owning locale only (with `dynamicParams` so other locales fall to the localised 404). Flag-gated pages are not prerendered while their flag is off. A real 404 must ship the localised 404 page with `lang`, a title and the body (the tracking lookup form included) with JavaScript off.
- Fix proof: the three e2e cases above green in CI; a unit test over the route params that is red before.
- Found by: TASK-606 fixer (PR 803), following TASK-599's escalation.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the route files under `src/app/[locale]/` that the finding names (their `generateStaticParams`/`dynamicParams`), the localised not-found page, the three e2e tests, one new unit test, `docs/tasks/TASK-617.md`, the TASK-617 row.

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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
