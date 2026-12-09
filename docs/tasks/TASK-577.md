# TASK-577 — Two founder-approved unit reds (founder, 2026-12-10: "Yes, fix both"): `catalog-barrel` fails because `dateSurchargeLabelKey` is exported from the catalog barrel but not in the documented surface; `codebase-map` fails its 20 KB cap (61 KB): split it into `docs/codebase-map.md` as a small index under 20 KB plus one generated file per area

Row: `TASKS.md` → TASK-577. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-577`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10, answering "May I fix catalog-barrel and split the codebase map so the browser checks can run?": "Yes, fix both". (1) catalog-barrel: if `dateSurchargeLabelKey` is used outside the catalog module, add it to the documented surface in the test and the module's docs; if not, stop exporting it from the barrel. Say which. (2) Codebase map: `pnpm codebase:map` writes `docs/codebase-map.md` as an index (each area: one line with its purpose and a link) under the existing 20 KB cap, plus `docs/codebase-map/<area>.md` per area, each also under 20 KB; `--check` fails when any file is stale or over its cap; nothing is dropped from today's map (every entry appears in exactly one area file, tested). Update every doc or agent file that tells readers to read the whole map so it says read the index, then the area file. `tests/unit/codebase-map.test.ts` and `catalog-barrel.test.ts` red before, green after. Work order `.claude/state/wo-1208.md`.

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

- 2026-12-10: catalog barrel fixed (listed, not unexported); map split into index + 8 area files; agent/skill/template/README/runbook pointers say index then area file. Next: gates, ready, label.

## Result

PR #751. (1) catalog-barrel: `dateSurchargeLabelKey` is used outside the catalog module
(`src/modules/checkout/confirmation.ts`, `src/modules/notifications/emails/buyer-facts.ts`), so it
stays exported and joins the documented surface in `tests/unit/catalog-barrel.test.ts` and the
barrel's comment. (2) `pnpm codebase:map` now writes `docs/codebase-map.md` as an index (3 027 B:
one line per area with its purpose, entry count and link, the test layers, the hand-maintained
table) plus eight area files under `docs/codebase-map/` (largest `routes-admin.md`, 11 914 B; all
under 20 480 B). `--check` fails on a stale, missing, stray or oversized file. 612 entry rows before,
612 after, byte-identical (sorted diff empty). Unit tests: `codebase-map.test.ts` 41 (8 new or
rewritten: per-area cap, exactly-one-area assignment, row-per-area, index links, stale/deleted/
stray/oversized area files), `catalog-barrel.test.ts` 33. Agent, skill, work-order, brief template,
`tasks-brief.ts`, README and local-setup runbook now say: read the index, then the area file. No
build run (battery; no page changed).

Carry-forwards: spec 001 §14 A15's AC-33 still says "one line per entry" in `docs/codebase-map.md`;
a spec amendment should record the split (founder ruling 2026-12-10). CLAUDE.md "Conventions"
names only `docs/codebase-map.md` for regenerate-on-conflict; the area files follow the same rule
(sentence proposed to the orchestrator; CLAUDE.md not edited).
