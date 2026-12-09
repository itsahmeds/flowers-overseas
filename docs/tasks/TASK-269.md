# TASK-269 — Hub seed copy A7 and B2 (spec 004 AC-38's A7 and B2 cases): a hub-only closing sentence that spec 006 §7's one-`catalog.floristSentence` rule forbids today, and a restamp-only `i18n:draft` mode so `de`/`pl` drafts are not re-generated

Row: `TASKS.md` → TASK-269. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-269`; keep it current by editing this file, not the row.

## Binding

**2026-12-09:** the open question that blocked this task is settled by the delegated ruling A-orchestrator-2026-12-09b (PR 698). Read that amendment first; where it and anything below disagree, the amendment wins.

- From TASK-188's brief, Escalations (2026-10-18): B2 replaces the hub intros' closing sentence, but spec 006 §7 and `seed/copy.ts` decision 1 end every description with the one `catalog.floristSentence` (`seed:check`'s `floristSentence` rule). A7 and B2 also change `en` rows the `de`/`pl` drafts hash (`sourceHash`), and open item (v) keeps the `de`/`pl` hub intros byte-identical.
- Needs, in order: a spec 006 amendment (a hub-only sentence key and an entity-aware rule; a restamp-only draft mode) approved by the founder; then this row is re-planned for the build with AC-38's A7 and B2 cases.
- Copy headroom is zero; the new sentence is founder-approved copy before it ships.

## Read

- `docs/tasks/TASK-188.md` Escalations; `specs/004-*` §14 AC-38; `specs/006-*` §7; `seed/copy.ts`

## Carry-forwards

One dated bullet per `/review`, newest last.

_None yet._

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-10-18 (TASK-188 implementer, to the orchestrator; carried here 2026-10-19; `open`, for the founder and the spec writer). May a follow-up carry B2 and A7 with a spec 006 amendment for the closing sentence and a restamp-only draft mode? Answered by A-orchestrator-2026-12-09b (PR 698).
- 2026-12-09 (implementer, to the orchestrator; `open`). **The amendment's restamp rule cannot restamp the hub rows it was written for.** Ruling 3 restamps only listed rows that are `machine` and unreviewed and leaves `human` rows untouched. Every `de` and `pl` category and occasion row is `translationStatus: "human"`, `reviewed: false` (authored in-locale by TASK-106, spec 008 §13 Q10), and so are the two `en-gb` hub overrides. After B2 and A7 move the 55 `en` rows, all 112 rows keep the old `sourceHash`, and three existing AC-5 cases in `tests/unit/seed-copy.test.ts` go red ("`de`/`pl` carries the review triple on every row", "`en-gb` holds a subset of the `en` keys": each asserts `sourceHash` equals the current `en` hash). AC-35's "no stale `sourceHash` among the 55 hub rows" cannot hold. Their closing sentences are already re-flowed by `--sync-copy` (which touches every row's last sentence, as before), so only the hash is open. Options: (a) restamp also listed `human`, `reviewed: false` rows (only `reviewed: true` protected), extend it to `en-gb`, then run `pnpm i18n:draft --restamp-copy` on the 55 ids; (b) leave the 112 rows stale and relax the three AC-5 cases for hub rows until native review. Not chosen by the implementer. **Answered 2026-12-09 (orchestrator, delegated by the founder):** (a). The restamp also covers `human` rows with `reviewed: false` that this change re-flowed; it never touches a `reviewed: true` row. The `de` and `pl` `catalog.hubFloristSentence` texts stay unreviewed drafts. Applied: 111 rows restamped (55 `de`, 55 `pl`, 1 `en-gb`). The `en-gb` `occasion:apology` override is `reviewed: true` (delegated record of 2026-11-30), so it keeps its old hash; its closing sentence is B2, which `--sync-copy` applied. Carry-forward: the orchestrator re-records that row, or restamps it by hand, after reading its text; the AC-5 `en-gb` case names it in `REREVIEW_269`.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: key, entity-aware rule, `--sync-copy` per entity, `--restamp-copy`, A7 and B2 data (all four locales' hub closing sentences re-flowed), ledger record, T-34 and T-35 built; blocked on the restamp ruling (Escalations). A finisher applies the ruling, runs the restamp, and re-runs `tests/unit/seed-copy.test.ts`.
- 2026-12-09: ruling applied. The restamp protects only `reviewed: true`, runs for every locale except `en`, and skips listed rows that a thin `en-gb` set does not carry. `xargs node scripts/i18n-draft.ts --restamp-copy` over the 55 hub ids restamped 111 rows; a rerun restamps none.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 707. Shipped: `catalog.hubFloristSentence` (`en` B2 verbatim, recorded in `seed/data/attestations.json` as the founder's 2026-10-04 approval and indexed by `pnpm review:index`; `de` and `pl` machine drafts, `reviewed: false`; `en` `retained: true` as `catalog.floristSentence` is); `seed:check`'s `floristSentence` rule picks the key by entity and names entity, locale and key; `--sync-copy` re-flows each entity from its own key and keeps an `en` row's own `sourceHash` in step; `pnpm i18n:draft --restamp-copy <entity>:<key> ...` (refuses no list and the source locale, refuses ids `en` lacks before writing, restamps listed unreviewed rows of either status, never touches a reviewed row, never calls the provider, one line per changed row), run on the 55 hub ids (111 rows restamped); A7 applied to `copy_category.bouquet` `en`; the 55 `en`, 2 `en-gb`, 110 `de`/`pl` hub rows end with their locale's hub sentence; the `pl` distinctness fixture follows the new sentence. Tests: T-34 (5 cases) and T-35 (4 cases) in `tests/unit/seed-copy.test.ts`; existing call sites in `i18n-drafts.test.ts` and `seed-check.test.ts` moved to the two-sentence options. `seed-copy.test.ts`: 89/89; `i18n-drafts`, `i18n-draft`, `seed-check` test files green; `seed:check`, `i18n:check`, `check:no-db`, `codebase:map --check`, `format:check`, eslint on touched files and typecheck exit 0. T-34's wrong-sentence fixtures run through `copyProblems` (the rule `seed:check` composes), not a `tests/fixtures/seed/_cases` file: a carry-forward if a CLI-level case is wanted.
