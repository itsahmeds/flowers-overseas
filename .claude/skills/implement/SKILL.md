---
name: implement
description: Implement exactly one task from TASKS.md to its spec — sets the active task for the edit guard, dispatches the right implementer agent, produces one PR, updates TASKS.md. Escalates instead of improvising when the spec is ambiguous.
argument-hint: "<TASK-NNN>"
disable-model-invocation: true
---

# /implement <TASK-ID>

**When:** a `todo` task with all dependencies `done`.
**Inputs:** task ID.
**Agent:** `frontend-implementer` or `backend-implementer` per the task's owner column (both, sequentially, if the row says so).
**Outputs:** branch `task/TASK-NNN-<slug>`, PR, tests, docs; `docs/tasks/TASK-NNN.md` `## Result` filled; `TASKS.md` row `in_review` with PR link; active task cleared.

## Steps
1. Read the task row and its brief `docs/tasks/TASK-NNN.md` (scaffold one with `pnpm tasks:brief TASK-NNN` if it is missing); verify dependencies are `done` and the spec is `approved`; else stop and say why.
2. Create the worktree on branch `task/TASK-NNN-<slug>`: the task comes from the branch, and that is what opens the PreToolUse guard there. Do not touch `.claude/state/active-task`.
3. Launch the owner implementer agent with a filled-in `.claude/templates/work-order.md` (implementer role): the **brief path** `docs/tasks/TASK-NNN.md` (not the row text), the spec path plus the `§section Lline` anchors from its `## 0. Index` for the AC ids owned, `docs/codebase-map.md` (the index) plus the area file(s) the task touches, the fence, the size, and what is already decided. Record it in `.claude/state/in-flight.md`.
4. On completion, report PR URL, AC coverage, test counts, escalations. If the agent escalated, set the row `blocked` with the question and stop.
5. Suggest `/break <PR>` and `/review <PR>`, dispatched together, or `/review <PR>` alone on a review-only PR (`CLAUDE.md` DoD §4).

## Never
Run two implementers on the same module at once, or more than four or five agents in total (`CLAUDE.md` "Working on this machine"). Widen scope. Dispatch onto a branch that is not `task/TASK-NNN-<slug>` (the guard stays shut there). Paste spec or brief prose into the row — the cell is capped at 400 characters and `pnpm tasks:check` enforces it.
