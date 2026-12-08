# TASK-530 — Sign-in works in a browser and `/admin` loads

Row: `TASKS.md` → TASK-530. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-530`; keep it current by editing this file, not the row.

## Binding

Fix the defects named in the row, each exactly as `docs/audits/qa-2026-12-08.md` records it (evidence, URL, viewport, owning file). Specs: `specs/012-admin-v0.md`, `specs/011-for-florists-vendor-inbox.md`, `specs/018-tracking-account.md` (sign-in ACs); bug in merged work. Blocker: nobody can sign in to admin, the florist portal or a buyer account in a real browser; the origin check must stay strict (CSRF), only the null-origin cause is fixed. Each fixed QA id gets a test that fails on main and passes after the fix. Founder request 2026-12-08: "each and every bug is gone". Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-08: spec 018 AC-12 says token routes send `no-referrer`; the account confirm pages carry a sign-in form that `no-referrer` breaks. Resolved by the work order (orchestrator): `strict-origin` there, which keeps the token out of every `Referer`. Track, review, plan and basket-reminder token routes keep `no-referrer`.
- 2026-12-08: spec 012b AC-5 says the manifest is the union of `generateStaticParams` output; it now leaves out routes prerendered as 404 (Next's parent-locale fallthrough when a leaf's params are `[]`, and flags off at the build), which is what QA-28 asks. Recorded as a deviation in PR #633; `open` for the founder only if the literal AC-5 wording must change.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08 05:25: QA-01..03 (sign-in pages `strict-origin`, `src/lib/auth/referrer.ts`) and QA-04 (`publishHomeCounts(actor, roles)`) with unit tests; draft PR #633.
- 2026-12-08 05:27: QA-27 (`adminOccasionName`, the calendar reads the `catalog` namespace) with a unit test.
- 2026-12-08 05:31: QA-28 (`-reviews` maps to the reviews page; the manifest writer drops routes prerendered as 404) with unit tests; e2e `tests/e2e/sign-in-origin.spec.ts`.
- 2026-12-08 06:00: clean-env build: Next stores a `notFound()` prerender's 404 only in the route's `.meta`, so the writer reads that; the manifest drops exactly the 44 QA-28 URLs (3510 to 3466). E2E green in Chromium against `next dev`, red with `no-referrer` (`Origin: "null"`). Finished.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #633. QA-01..03: the admin confirm page, the `/vendor` layout and `accountHeaderRules()` declare
`strict-origin` (`src/lib/auth/referrer.ts`), so a browser's same-origin form `POST` carries the real
`Origin`; `sameOrigin()` is unchanged and still refuses `null`; Apple's `form_post` callback is untouched.
QA-04: `publishHomeCounts(actor, roles)` passes only `userId`, `requestId`, `action` to
`withAdminContext`. QA-27: `adminOccasionName()` reads the `catalog` namespace. QA-28: `publicPathOf()`
maps `/{locale}/-reviews` to the reviews page and the manifest writer drops routes whose prerender
`.meta` status is 404 (3510 to 3466 URLs on the clean-env build, exactly the audit's 44). Tests: unit
`sign-in-origin` (6), `admin-home-publish-counts` (1), `admin-occasion-name` (3), `existence` (+3);
e2e `sign-in-origin` (2), run locally in the slot against `next dev` in Chromium: green, and red
(`Origin: "null"`) with `no-referrer` put back. The build ran in the slot because QA-28 could only be
judged on a real `prerender-manifest.json`. A full sign-in through a captured mail was not run (no
seeded admin and mailer in this setup). Carry-forwards: `partners/[code]/capacity/rows.tsx` still has
its own copy of the occasion-name lookup (could use `adminOccasionName`); `tests/unit/tracking-page.test.tsx`
"formats the amount and the date in the page locale" fails on this branch and touches nothing here
(Polish copy `Zwrócono` vs the test's `Refunded`).
