# TASK-528 — Module boundary zones for the new modules: `tests/unit/module-boundaries.test.ts` is red on main (expects 18 modules, the manifest now has more); give every module under `src/modules/` its manifest entry and zone, and fix any boundary violation the zones reveal

Row: `TASKS.md` → TASK-528. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-528`; keep it current by editing this file, not the row.

## Binding

- Spec 001 AC-9 (T-10) and `plan/01` §5: every module under `src/modules/` has one `import/no-restricted-paths` zone, generated from `MODULES` in `scripts/check-layout.ts` by `eslint/modules.js`; cross-module imports go through the other module's `index.ts` (or `client.ts`) barrel only.
- Red on main: "covers the app rule plus one zone per module" asserts `MODULES` has 18 entries, but modules added since (discounts TASK-522, subscriptions TASK-481, and others) raised the count; `business` and `referrals` exist under `src/modules/` and may still lack a manifest entry. Owed: each missing module gets its `MODULES` entry with a comment written like its neighbours (spec, task, `docs/architecture.md` §3 registration), the test's count and comment list updated to the real set, and every boundary violation the new zones reveal fixed through barrels. A large violation becomes a further row, not a silent gap.
- Gates: `tests/unit/module-boundaries.test.ts` green; `pnpm lint` clean on `src/`.

## Read

- `specs/001-repo-dev-os-bootstrap.md` `## 0. Index`, then the AC-9 / T-10 lines
- `docs/codebase-map.md`; `scripts/check-layout.ts` (`MODULES`), `eslint/modules.js`, `tests/unit/module-boundaries.test.ts` L112-L140, `docs/architecture.md` §3

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From self-review (2026-12-02):** red on main and not in this task's scope: `tests/unit/ui-barrel.test.ts` "exports exactly the documented surface" and "exports no colour, size or duration value" (unlisted `WaitlistForm`, `WAITLIST_ERROR_BOX`, `WAITLIST_OK_BOX`), and `tests/unit/referrals-records.test.ts` "has the runbook with its four headings" (the runbook has five). Owner: the main-reds sweep (TASK-434) or a new row.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: `business` and `referrals` registered (manifest, architecture doc); the referrals zone revealed one deep import (ShareBlock -> `ui/checkout`), fixed through the `ui` barrel; PR 607.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#607](https://github.com/itsahmeds/flowers-overseas/pull/607). `MODULES` gains `business` (spec 048) and `referrals` (spec 050), with their `docs/architecture.md` §3 rows and the subscriptions barrel's `Owned by` line. The one violation the new zones revealed (`referrals/ui/ShareBlock.tsx` importing `@/modules/ui/checkout`) is fixed: `codeSlot`/`withCodes` move to `ui/checkout/codes.tsx` and the `ui` barrel exports them with `checkoutButtonClass`. Unit: module-boundaries, layout, architecture-doc (40 green), checkout-discounts, client-server-graph, referral-surfaces green; `eslint src` 0. No build: no page or client graph change.
