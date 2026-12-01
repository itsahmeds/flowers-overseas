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

_None._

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
