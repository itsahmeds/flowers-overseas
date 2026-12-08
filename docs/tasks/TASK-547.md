# TASK-547 — Unused code after TASK-543: `ProofRow`, `trending-provider` and `config/trending.ts` lost their last importer when the old home code went (PR 660); delete each with proof of no importer, with their tests and message keys only if nothing else reads them

Row: `TASKS.md` → TASK-547. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-547`; keep it current by editing this file, not the row.

## Binding

TASK-543's carry-forward (PR 660): `ProofRow`, `trending-provider` and `config/trending.ts` are unused since the old home code went. Prove each has no importer (search the whole tree, tests, scripts and routes), delete it, its own tests, and message keys only `i18n:check` and the review ledger agree are unread. A file still read anywhere stays, and the report says by whom. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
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

- 2026-12-08: three files deleted with their barrel exports, gallery entry, test cases and four
  keys; gates run; staging build green; PR 669 ready.
- 2026-12-08 carry-forward: the `dev-components-desktop.png` visual baselines still draw the
  promise band; refresh them with the `visual:baselines` label before the `visual` job is read.
- 2026-12-08 carry-forward: `client-message-graph.test.ts` is red on
  `src/modules/ui/admin/ImportPhotoDrop.tsx` (next-intl, zod or Sentry). This diff does not touch
  it.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 669 deletes `src/modules/ui/home/ProofRow.tsx`, `src/modules/ui/home/trending-provider.ts` and
`src/config/trending.ts`. A `git grep` of the whole tree (src, app, tests, scripts, `.github`)
found no importer outside the ui barrel, the `/dev/components` gallery entry and their own tests,
so those went too: the barrel exports (and their `ui-barrel.test.ts` names), the gallery's
`proof` state, the `CONFIG_FILES` entry in `scripts/check-layout.ts`, the `CUTOVER_ALLOWED` entry
in `catalog-cutover.test.ts`, and the ProofRow cases in `ui-home`, `home-round2` and
`chrome-honesty`. `i18n:check` then named four keys unused (`home.proof.guarantee.title`,
`.body`, `home.proof.local.title`, `.body`), so they left `en`, `de`, `pl` and their meta files,
the draft policy's `home.proof.guarantee.*` entry, and the four copy-pinning tests that listed
them. `home.proof.photo.*` stays (read by `src/config/trust.ts`), and so does `trust.heading`
(read by `TrustStrip`). `review:index --check` 0. Comments that pointed at the deleted file now
point at a surviving sibling; `docs/architecture.md` no longer lists them. No test added: this is
a deletion. Touched unit files 12 of 13 green (422 cases); the red case is the map size budget,
red on main before this PR. Clean-env staging build 0 in the build slot (needed to prove no
route or chunk still imports the deleted modules). Carry-forwards are under Progress.
