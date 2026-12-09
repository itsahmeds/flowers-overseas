# TASK-599 — Locale 404s render a real page: add `src/app/[locale]/not-found.tsx` with the localised 404 body (one h1, Home and Destinations links) so the 52 prerendered locale 404s are no longer empty

Row: `TASKS.md` → TASK-599. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-599`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### CRAWL-1: 404 pages under a locale prerender with an empty body
- Severity: P1 (if confirmed live)
- Persona: all, crawler
- Where: every locale-scoped 404 the build prerenders, 52 of them, e.g. `/en/kwiaty-dla-firm`, `/en/poland/flower-subscription`, `/en/legal/reviews`, `/de/polen/blumen-abo`, `/pl/kwiaty-dla-firm`. There is no `src/app/[locale]/not-found.tsx`; the root `src/app/not-found.tsx` renders the real 404.
- What happens / Proof: `.next/server/app/en/kwiaty-dla-firm.html` (meta status 404) has `<body><div hidden=""><!--$--><!--/$--></div>` followed only by scripts: no `h1`, no "Page not found" text, no links home. The words "does not exist" appear only in the meta description. The root `_not-found.html` does carry "404 · Page not found · That page does not exist… · Home · Destinations". Without JavaScript, or until it hydrates, the visitor sees a blank page.
- Fix: add `src/app/[locale]/not-found.tsx` that renders the same body as the root 404 inside the locale layout (localised copy, one `h1`, Home and Destinations links), then check `/en/kwiaty-dla-firm` with JS off.
- Confidence: medium (prerender output read directly; the served response at request time not yet checked live)

Reuse the root 404's view and its message keys; no new copy unless a key is missing (en and en-gb approved by orchestrator delegation, de and pl machine drafts). Keep the 404 status and noindex.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/app/[locale]/not-found.tsx`, the shared 404 view if it needs a locale prop, their tests, `docs/tasks/TASK-599.md`, the TASK-599 row.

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
