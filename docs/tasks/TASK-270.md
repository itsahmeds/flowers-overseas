# TASK-270 — `/api/health` emits `x-fo-region` from `RAILWAY_REGION`, so the `preview` job asserts the Amsterdam origin from the header spec 040 names instead of the health body

Row: `TASKS.md` → TASK-270. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-270`; keep it current by editing this file, not the row.

## Binding

- Spec 040 AC-26: the `preview` job asserts `x-fo-region` reporting the Amsterdam region; §5 L375: the header the health route emits from `RAILWAY_REGION`.
- Emit the header on `/api/health` (value from `RAILWAY_REGION`, absent when unset), switch the `preview` job's region assertion to it, and pin both in `tests/unit/ci-workflow.test.ts` and the health route's unit test.
- **Class:** not review-only (CI workflow, a probe route); `/review` and `/break` both run.

## Read

- `docs/tasks/TASK-099.md` (E-3); `specs/040-*` §5 L370 to L380, §9 AC-26
- `src/lib/health.ts`, `src/app/api/health/route.ts`, `.github/workflows/ci.yml`, `tests/unit/ci-workflow.test.ts`

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-08 (implementer): the `preview` job's `x-fo-region` assertion and its `tests/unit/ci-workflow.test.ts` pin are **not** added. The job still serves the build on the runner at `localhost` (TASK-137 interim, spec 040 §14 A2), where no platform names a region, so the header is rightly absent and an Amsterdam assertion there could only fail. No step reads the region from the health body either (the only region check is the Vercel `x-vercel-id` evidence step). The assertion belongs to the task that points `preview` at the Railway PR environment (AC-26 proper, A2 clause 1).
- 2026-12-08 (implementer): spec 040 §5.5 names `RAILWAY_REGION`; Railway injects `RAILWAY_REPLICA_REGION`, which `deploymentRegion` in `src/lib/env.schema.ts` already reads for the body's `region` (AC-31). The header takes that same value; a spec wording fix (`RAILWAY_REPLICA_REGION`) is owed by the next spec 040 amendment.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: header emitted and unit-tested (red on main, both cases mutation-checked); gates and clean-env build green; PR open.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[#648](https://github.com/itsahmeds/flowers-overseas/pull/648): `healthResponse` in `src/lib/health.ts` adds `x-fo-region: <region>` (constant `HEALTH_REGION_HEADER`) when `deploymentRegion` names one and no header otherwise; the body's `region` field stays (AC-31). Two unit tests in `tests/unit/health-route.test.ts` (8 tests in the file, 28 across the three health files): the exact value `europe-west4`, and absence with no region; the first is red on main, and both go red when their subject is mutated. Gates: typecheck, eslint on the touched files, prettier, check:no-db, codebase:map --check all 0; the clean-env staging build ran in the slot (exit 0) as the work order asks. The CI `preview` assertion is handed on (Carry-forwards).
