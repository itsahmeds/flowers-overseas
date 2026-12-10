# TASK-617 — Stop prerendering not-found-only locale paths; real 404s readable without JavaScript

Row: `TASKS.md` → TASK-617. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-617`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result

Partial, PR #820. Fixed: the 16 business and sent paths (`kwiaty-dla-firm`, `blumen-fuer-firmen` and their sent pages in every locale) are no longer prerendered. `localeStaticParams()` (`src/app/[locale]/locale-static-params.ts`) answers an empty-locale entry when no locale owns a route, because Next 16.4.6 keeps the `[locale]` layout's entries when a deeper `generateStaticParams` answers `[]`. Those paths now get the root 404 document (`lang="en"`, title, letter). Tests: unit 1 new file, 4 cases (`tests/unit/locale-static-params.test.ts`, Next's own `buildAppStaticPaths` over the route files), red before (4 paths per route) and green after; no e2e changed. Gates: typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check all exit 0. No local build or Playwright. Still red until E1 to E3 are ruled: `locale-not-found` L33 `/de` (answers `en`), `head-dash-scan` L370 (36 flag-gated paths), `tracking` L76 (JavaScript-off form).
