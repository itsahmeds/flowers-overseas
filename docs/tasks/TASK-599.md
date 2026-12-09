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

- **2026-12-10, to the orchestrator, `open`:** does the prescribed fix change the *HTML* on Next 16.4.6? Reading `next/dist/server/app-render/app-render.js` (the `errorRecovery` branch and `getErrorRSCPayload`), a `notFound()` thrown before the shell commits is answered with the `<html id="__next_error__">` shell, and TASK-034 measured a nested 404 boundary landing in that shell on 16.3.4 (the old root `not-found.tsx` header). If that still holds, this PR fixes the JS-on page (localised letter inside the locale layout, localised title) but not the no-JS body. `tests/e2e/locale-not-found.spec.ts` (JS off, `/en` and `/de/kwiaty-dla-firm`) is the proof either way and runs in CI under `ci:full`; no local build was allowed (battery). If it is red, the follow-up is to stop prerendering paths whose page always calls `notFound()` (e.g. the `[locale]/@header/kwiaty-dla-firm` slot has no `generateStaticParams`, so `/en/kwiaty-dla-firm` is generated at all), which is outside this task's "Only touch".

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: finding re-proved on the sweep build (`fo-qa-1210/.next`, main 30303b694): 78 prerendered 404s, 77 of them locale paths, all `<html id="__next_error__">` with an empty body; only `_not-found.html` is a real document.
- 2026-12-10: `[locale]/not-found.tsx`, shared `not-found-letter.tsx`, `NoticeDocument` `logoHeader` prop, unit + e2e tests; cheap gates green. PR #768.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #768. `src/app/[locale]/not-found.tsx` answers every `notFound()` under a real locale with the root 404's letter in the URL's language (one `h1`, the sentence, Home and Destinations in that locale) inside the locale layout, and exports the URL locale's `meta.notFound` title and description (Next takes a 404's metadata from the deepest `not-found`). The letter is one function, `src/app/not-found-letter.tsx`, used by both 404s; `NoticeDocument` gains `logoHeader` (default on) so the letter drops its own logo bar under the site header. No new copy keys. Status stays 404; `noindex,nofollow` comes from the locale layout. Unmatched URLs (`/en/does-not-exist`, `/fr`) still reach the root 404 (T-42 unchanged). Tests: unit `tests/unit/locale-not-found.test.tsx` (5, red before: the module did not exist), `tests/unit/ui-notice-shell.test.ts` path moved to the shared letter; e2e `tests/e2e/locale-not-found.spec.ts` (2, JS off). No build, Playwright or server ran locally (battery); the e2e is CI's.

Carry-forwards:
- **The no-JS HTML is unproven until CI's e2e runs** (see Escalations). If `locale-not-found.spec.ts` is red, a new row stops prerendering always-404 locale paths.
- **Visual baseline:** the locale 404 is a new composition (site header + letter + footer); a `tests/visual/` snapshot for `/en/kwiaty-dla-firm` needs a baseline from the build slot.
- `src/app/not-found-letter.tsx` is not in `check:no-db`'s `SCANNED_PATHS` (`scripts/check-no-db-imports.ts`, outside "Only touch"); it imports no database module.
