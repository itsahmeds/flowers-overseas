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
- 2026-12-11: run 48677522775 (head fa8dd28): warm-up green (28 documents, 26 distinct subresources), Lighthouse ran 84 measured runs on 28 URLs and judged every assertion. 38 assertion failures, all budgets (script size, LCP, image size); numbers in `## Result`. Not fixed here: page work that needs a build to measure.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #872. **Cause of LH-1:** `scripts/seo/brotli-origin.ts` forwarded `next start`'s
`transfer-encoding: chunked` on the streamed dynamic search page beside its own `content-length`,
an invalid HTTP/1.1 response; the warm-up's fetch of `/en/search?q=roses&to=pl` and
`/en/search?q=roses` threw on it (run 48668365118 named both). The harness was wrong, not the page;
the `output: standalone` warning is not the cause. Fixed: hop-by-hop headers stop at the proxy, and
the warm-up names the URL and undici's cause of any failed fetch and keeps going. Tests: unit +7
(`lighthouse-warmup.test.ts` +5, `brotli-origin.test.ts` +2), each red before. No budget or
assertion touched; no local build, Lighthouse or Playwright run (CI is the proof).

**Measured on CI, run 48677522775, head fa8dd28 (code identical to the final head):** 28 URLs x 3
runs. Green everywhere: performance 0.98-0.99, accessibility 1, best-practices 0.96, CLS 0, SEO 1 on
every corridor URL (search 0.88, unasserted). **Red (38 assertion failures):**
- script transfer: 133 102 B on all 24 non-product URLs (budget 131 072 B, +2 030 B); 134 682 B on
  the 4 product URLs (budget 133 120 B, +1 562 B). Biggest chunks 63 064 B and 37 921 B, shared by
  every page.
- LCP (budget 2 000 ms, LHCI's chosen value; all three runs over): `/en` 2 001, `/en-gb` 2 014,
  `/de` 2 006, `/en-gb/poland/flowers` 2 085, product pages 2 172 (en-gb) to 2 260 (pl). LCP
  element: the first listing card image on homes and listings, the first gallery photo on products.
- image transfer: `/en/poland/flowers` 260 317 B, `/en-gb/poland/flowers` 260 329 B (budget
  204 800 B); 45 card images, from the media CDN.

Handed on: these three are page regressions that need a build to measure, so each needs its own
task row (orchestrator). `e2e-shard (2)` fails on `product-card-preview.spec.ts:121` on this PR,
the previous head and main: not this task.
