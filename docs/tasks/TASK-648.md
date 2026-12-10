# TASK-648 — Lighthouse warms and measures every audited page again

Row: `TASKS.md` → TASK-648. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-648`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### LH-1: Lighthouse cannot warm the audited pages (CI `lighthouse`)
- Hidden the same way; run 48660511371. Step "Warm every audited page and its subresources before measuring": `lighthouse-warmup: fetch failed`, exit 1, about 10 s in; `next start` was ready, the Brotli origin up, `HEAD /en` answered; warning `"next start" does not work with "output: standalone"`. Find which fetch fails (log the URL and cause), fix the harness or the page, and show the Lighthouse budgets judged and green on CI. If a budget is red once measured, report it with numbers; do not loosen a budget. Launch blocker.

Launch blocker. Never loosen a budget; a red budget is reported with numbers.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: scripts/lighthouse-urls.ts and the lighthouse job's steps, lighthouserc, and the page code a measured budget points at (say so first), `docs/tasks/TASK-648.md`, the TASK-648 row.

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

- 2026-12-11: step 1 pushed (d832aef, PR 872): the warm-up names the URL and undici's cause of any fetch that throws and keeps going; 5 new unit tests, red before. Next: read the `lighthouse` log of the CI run on that head and fix the cause.
- 2026-12-11: run 48668365118 named it: `/en/search?q=roses&to=pl` and `/en/search?q=roses`, "Content-Length can't be present with Transfer-Encoding". `scripts/seo/brotli-origin.ts` forwarded `next start`'s `transfer-encoding: chunked` for a streamed dynamic page beside its own `content-length`. Fixed: hop-by-hop headers stop at the proxy; 2 tests (policy + a real chunked upstream through the proxy), red before. Next: read the measured budgets on CI.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
