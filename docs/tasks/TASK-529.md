# TASK-529 — Next.js 16.4.6 security upgrade

Row: `TASKS.md` → TASK-529. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-529`; keep it current by editing this file, not the row.

## Binding

- Spec 001 AC-27: `pnpm audit --prod --audit-level=high` exits 0 at merge; spec 001 §14 security:
  dependency audit gate, regular dependency updates.
- `pnpm audit --prod` on main lists four moderate Next.js advisories fixed in `>=16.4.5`, among
  them GHSA-pc58-hwjq-p385 (cross-client response injection in self-hosted apps) and
  GHSA-rhh4-g77r-r9qj (cross-user cache disclosure in `use cache`). We self-host on Railway
  (ADR-0018), so they apply.
- Pin `next`, `@next/env`, `eslint-config-next` to exactly `16.4.6` (released 2026-11-09, older than
  two weeks); exact pins, no ranges. The lockfile supply-chain policy in `pnpm-workspace.yaml`
  must pass on `pnpm install`.
- No application code changes; nothing under the guarded paths.

## Read

- `specs/001-repo-dev-os-bootstrap.md` — `## 0. Index`, AC-27, §14 security
- `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`
- Next.js release notes v16.4.3 to v16.4.6 (GitHub releases)

## Carry-forwards

_None._

## Escalations

_None recorded._

## Progress

- 2026-12-02: pins moved to 16.4.6, `pnpm install` clean (lockfile changes only the Next packages
  and their SWC binaries); `pnpm audit --prod` lists no `next` advisory. Release notes read.
  Next: cheap gates, the proxy/CSP/cache/font unit files, one clean-env build and the client-JS
  budget in the build slot.
- 2026-12-02: gates, targeted unit files, clean-env build and budget run; PR #617 opened.

## Result

PR [#617](https://github.com/itsahmeds/flowers-overseas/pull/617). `next`, `@next/env`,
`eslint-config-next` pinned to exactly `16.4.6`; the lockfile changes only those packages and the
`@next/swc-*` binaries; `pnpm install` passed the `pnpm-workspace.yaml` policy. No application
code changed.

- **Audit:** `pnpm audit --prod` lists no `next` advisory (9 left, 2 low and 7 moderate, all
  transitive: `fast-uri` via `@sentry/nextjs`, `minimatch`, `glob`, `terser`); none is high, so
  AC-27's `--audit-level=high` gate holds.
- **Release notes 16.4.3 to 16.4.6:** nothing breaking for our usage. 16.4.3 fixes extensionless
  Google font URLs and stops loading the app-page runtime in `proxy.ts`; 16.4.4 emits the Turbopack
  runtime bootstrap with the CSP nonce in PPR resumes; 16.4.5 is the seven security fixes; 16.4.6
  compresses route-handler responses that are not already compressed (no route of ours sets
  `Content-Encoding`). `src/lib/csp-cache-handler.ts` extends Next's internal
  `file-system-cache.js`, which is byte-identical between 16.4.2 and 16.4.6.
- **Cheap gates:** typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check
  all exit 0.
- **Unit (proxy, CSP, cache, fonts; 22 files, `--maxWorkers=2`):** 20 files green, 339 tests
  passed. 5 tests in 2 files are red for reasons that have nothing to do with Next: in
  `cache-cloudflare.test.ts` the sitemap corridor lists and URL sets do not match, and in
  `catalog-cache-tags.test.ts` the source scan finds a tag literal in
  `src/modules/geo/db/calendar-commands.ts` and `src/modules/reviews/display.ts`. These are main
  reds (TASK-434 owns main's reds).
- **Build (in the build slot, clean env per wo-1108):** `pnpm build` on Next.js 16.4.6
  (Turbopack) exits **0**, with 3635 static pages and no upgrade warning. The exit 1 with an
  upgrade warning seen on 16.4.2 is gone. `pnpm budget:client-js` exits 0: every measured URL is
  within budget.
- **Deviation:** `pnpm gates:cheap` ran the whole unit suite, because `package.json` changed. The
  11-08 work order forbids that. The run reported 103 red files out of 635, and the output kept
  only its tail, so these are not counted as evidence here.
