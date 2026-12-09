# Work order template

The orchestrator fills this in for **every** agent it dispatches: implementer, breaker, reviewer,
finisher, spec writer, advisor, designer or auditor. It is the whole of what the agent is told about its task. The agent cannot see the
orchestrator's conversation. Everything that is true for every task lives in `CLAUDE.md` and the
agent's own definition, and is **not** repeated here.

How to fill it in:
- **Aim for one page of task-specific content** (roughly 300–600 words). Give paths, not pasted
  content: no spec prose, no logs, no diffs.
- Write what to do, in plain sentences, not shouted MUSTs.
- Leave a field out only when it truly does not apply, and write `none` rather than deleting it.
- Copy everything from `---` to the end of the last role section that applies. Parts 1–5 always go
  in; add the role section for the agent you are sending.

Before sending, the orchestrator has checked the **Ready** list. A work order that fails one is
not sent:
- every task this one depends on is `done` in `origin/main:TASKS.md` after a `git fetch` — not in
  the checkout you happen to be standing in, and not assumed;
- every dependency the brief names **produces what this task needs**: read what it delivers, not
  only its status (a task told to wait for one that will never produce its input waits forever);
- the brief `docs/tasks/TASK-NNN.md` is filled in on the branch the agent will read, not a template;
- the brief's blockers are current (re-read, not remembered);
- the spec is `approved`, and every founder decision the task needs has been taken;
- the task does not share files with anything in the main checkout's `.claude/state/in-flight.md`,
  or the overlap is named under "Who else is working" with an owner for each shared file. **A
  missing in-flight file fails this check**; it does not pass it;
- starting this agent keeps the fleet at four or five agents at most (`CLAUDE.md` "Working on this
  machine").

---

## 1. The job

**Task:** TASK-NNN — <title> (or the spec / PR / decision for a role with no task) · **Role:**
implementer | breaker (round N) | reviewer (round N) | finisher | spec writer | advisor | designer |
SEO auditor | launch ·
**Size:** S | M | L · **Class:** full (breaker + reviewer: money, orders, payments, dates, auth, migrations, legal) | review-only (everything else; `CLAUDE.md` DoD §4 "Light")
**Brief:** `docs/tasks/TASK-NNN.md` (on branch `task/TASK-NNN-<slug>`)
**Spec:** `specs/NNN-<slug>.md` — read `## 0. Index`, then only: <§ anchors for the AC ids owned>
**Map:** `docs/codebase-map.md` (the index), then only: <`docs/codebase-map/<area>.md` for the area(s) this task touches>

**Why it matters:** <one or two sentences: what this protects or unlocks, and what "good" means
when something comes up that this order did not foresee>

**Done when:** <one line per AC id: the exact check that proves it, and what breaking it on
purpose looks like>
- AC-n — <check> · broken on purpose by <mutation> → <which case goes red>
- The cheap gates in `CLAUDE.md` "Definition of done" §2 exit 0, read one by one.
- CI green on your **head SHA** (not an earlier one).

## 2. The fence

**Only touch:** <files or directories this task owns>
**Do not touch:** <nearby files that belong to someone else, or that look tempting but are out of
scope> · no "while I'm here" changes anywhere.
**Who else is working right now:** <task → files, from `.claude/state/in-flight.md`; for every shared
file, who owns it and what you may do to it> | none

## 3. What we already know

**Already decided — do not reopen:** <rulings, founder decisions and measured facts, each with
where it is recorded> | none
**Known traps:** <what earlier attempts or review rounds found, what was ruled out, which
carry-forwards in the brief apply> | none

## 4. Rules of the road

What you may do depends on your role. **Your role section below overrides anything here.**

**Writing roles** (implementer, finisher, designer) may, without asking: read
anything · run the cheap gates and the tests your diff touches · commit · push your own branch ·
open a **draft** PR · add `ci:full` to your own PR once it is ready, and toggle it (remove, then
add) to re-run CI · add `no-task` to your own PR when it has no task ID · update your brief's
`## Progress`, `## Result` and `## Escalations`.

**The spec writer** has no shell: it writes its one spec file and nothing else. The orchestrator
commits that file, pushes it and runs `pnpm specs:index` for it.

**Read-only roles** (breaker, reviewer, advisor, SEO auditor) may: read anything · run tests and
checks · make temporary mutations **inside their own detached worktree** · post **one** PR comment
per round with `gh pr review <n> --comment --body-file <file>`. The advisor also writes its one
memo file, and the orchestrator commits it. They commit, push and label nothing.

**No role ever:** merges · triggers workflows (`gh workflow run`) · pushes to `main` or to anyone
else's branch · marks any copy `reviewed` · edits an ADR · changes another task's row or brief ·
starts a second task · edits a spec, unless it is the spec writer writing its own draft.

**Stop and hand back — report `blocked`, don't push on — when:**
- the spec or brief is ambiguous or silent on something you would have to decide;
- the work needs a file outside "Only touch";
- a gate goes red for a reason your diff did not cause;
- a founder decision is needed, or following the order would break a rule in `CLAUDE.md` or an ADR;
- <task-specific trigger, e.g. "the budget is still missed after the change: stop, don't tune">.

**Time:** S = 45 min · M = 90 min · L = 180 min · reviewer and breaker = 30 min per round ·
advisor = 30 min · spec writer, designer, SEO auditor and launch take the size limit. At the limit, don't start a
new step:
- **writing roles:** commit, push, write `## Progress`, and report `partial` with what is left;
- **spec writer:** save the spec file as it stands and report `partial` with what is left; the
  orchestrator commits it;
- **read-only roles:** restore every mutation, remove your worktree, and report `partial` with
  what you did and did not check. Never commit or push anything.

## 5. Coming back

**As you go (writing roles):** after each coherent step, commit and push, and add one line to `## Progress` in the
brief (add the section above `## Result` if an older brief lacks it; a `no-task` PR has no brief,
so keep `## Progress` in the PR description: read the current body first with
`gh pr view <n> --json body`, change only its `## Progress` section, then `gh pr edit <n> --body-file`,
so nothing the orchestrator recorded there is lost): what is done, what is next, and anything a replacement agent must know. Someone else may
have to finish from exactly where you stop. Read-only roles keep no progress file: their round
is short, and their report is the record.

**Report** — these boxes, in this order, with proof rather than claims:
1. **Status:** `done` | `partial` | `blocked` | `declined`, with a one-line reason.
2. **PR:** URL, head SHA, and CI state *on that SHA*, with a link to the run.
3. **AC by AC:** for each id, the evidence (test name, command and exit code, URL, screenshot path)
   and what went red when you broke it on purpose.
4. **Changed:** the files, and anything outside "Only touch" together with why.
5. **Found vs suggested:** what you observed, kept separate from what you recommend.
6. **Escalations:** each question, already written into the brief's `## Escalations` (writing
   roles), or listed here for the orchestrator to record (read-only roles).
7. **Clean-up:** the processes you started and confirmation that each is stopped, the build slot
   released; writing roles: the branch pushed, and `task.sh clear` run only if you ran `task.sh set`
   in the main checkout (a `task/TASK-NNN-<slug>` worktree has nothing to clear); read-only roles: every
   mutation restored and your worktree removed (`git worktree list`).
8. **Time taken** against the size limit.

Keep the report under about 400 words. Detail belongs in the brief and the PR, not the report.

---

## Role: implementer

- Work in the worktree on branch `task/TASK-NNN-<slug>`: the task comes from the branch, so there is
  nothing to set or clear; do not touch `.claude/state/active-task`. Write the tests first, and push
  and open the draft PR at the first coherent commit.
- Fix the code, not the tests: a test bent to go green is a defect, not progress.
- Before `gh pr ready`: rebase on `origin/main` and push. After it: add `ci:full`.
- **You are the reviewer and the breaker** (CLAUDE.md DoD §4): no checker agent follows you, and
  the orchestrator merges on your `## Self-review` plus green CI. Before `gh pr ready`, write
  `## Self-review` into the PR description: every AC id with file:line and its test; for each AC
  assertion, the mutation you made to its subject and the red run you saw; in money, order,
  payment, date, auth, migration or legal code, the awkward cases you tried and their results.
  Read your own full diff once as a hostile reviewer would before you write it.

## Role: reviewer

- Confirm the work order's **Class** against the diff and state it in your verdict. If a review-only
  PR is not review-only (`CLAUDE.md` DoD §4), ask for a breaker; that binds the merge.
- Read-only. Work in your **own** detached worktree: `git fetch origin` then
  `git worktree add ../fo-review-<PR> <head-sha>` (remove a leftover from an interrupted round
  first). Your only writes are temporary mutations there, restored before you finish; remove the
  worktree at the end. Never mutate the implementer's worktree or the main checkout.
- Round <N>: <round 1: full checklist | round 2+: scoped to `git diff <last-reviewed-sha> <head>`;
  do not re-read what earlier rounds passed>.
- Read CI on the head SHA; don't re-run what CI ran green. If the browser jobs did not run on
  the head: `FAIL — CI not run on head`.
- If the breaker reported `HOLES`, rule on each one: either it is a required change, or post
  `HOLE <n> ACCEPTABLE: <reason>` in your comment. Only you can accept a hole; the orchestrator
  never does. If the breaker's report for this head is not on the PR yet, say so; your PASS then
  does not cover holes.
- Verdict first (`VERDICT: PASS | FAIL`), posted with
  `gh pr review <n> --comment --body-file <file>`. The orchestrator copies your required changes
  and any accepted holes into the brief's `## Carry-forwards` (for a `no-task` PR, into the PR
  description); you write nothing to the repository.

## Role: finisher (picking up someone else's run)

- **Start from:** branch `<branch>`, head `<sha>`. Commits already made: <list, one line each>.
- **This branch is yours for this run:** commit and push to it. The agent you replace has stopped.
- **Already done — do not redo:** <from the brief's `## Progress`>.
- **Left to do:** <only the remaining steps>.
- If the worktree has uncommitted changes you did not make, stop and report them. Don't commit
  or discard them.

## Role: SEO auditor

- Read-only. Target: <env / URL set / page types> · sample sizes as the agent definition says.
- A local Lighthouse run goes inside the build slot and reports the load average.
- Write the report at <absolute path of the checkout to write in>/`docs/audits/YYYY-MM-DD-<env>.md`;
  that file is your one write, and the orchestrator commits it.

## Role: launch

- Target: `staging` | `production`. Scope: <the tasks merged to `main` since the last release>.
  Every gate runs against one named SHA: staging's `/api/health` `commit`, read at the start and
  again at the end. The orchestrator pushes nothing to `main` until visit 1 reports.
- Visit: **gates** | **watch** (production only). Production takes two dispatches, because the
  promotion is the orchestrator's `pnpm release:promote` and cannot happen while you are running:
  1. **gates:** run every pre-deploy gate against the named SHA and report
     `RELEASE: READY <40-char sha> (release at <old-sha>)` or `RELEASE: HALTED <sha>: <gate>`;
  2. the orchestrator runs `pnpm release:promote --sha <sha> --expect <old-sha>` with the SHAs of
     your READY line, which moves `release` to exactly that commit;
  3. **watch:** the orchestrator sends you back. Confirm production runs the SHA, watch for 15
     minutes, run post-deploy verification, roll back on a failure, and report
     `RELEASE: PROMOTED | ROLLED BACK`.

  Staging is one visit, because `main` already deployed it: gates, verify, and report
  `RELEASE: VERIFIED | HALTED`.
- **May**, and only as `.claude/agents/launch.md` sets out, gate by gate: halt, and roll
  production back by redeploying the previous image on a failed post-deploy check. The launch
  agent never moves `release`: the promotion is the orchestrator's `pnpm release:promote`, and
  rollback step 2, `pnpm release:rollback`, is the orchestrator's or the founder's (the guard
  denies both, and every push to `release`, inside a subagent). Never skip or reorder a gate;
  halt instead.
- Gate 5 (the SEO audit): dispatch `seo-auditor` with this work order's **SEO auditor** role filled
  in, writing into your checkout. List its report path next to the release note.
- Write the release note at <absolute path of the checkout to write in>/`docs/releases/…` on every
  outcome, `HALTED` included; the orchestrator commits it together with the audit report after
  every visit. You commit, push, label and merge nothing.

## Role: breaker

- Your job is to make this PR fail. You win when you find a hole, so look for one.
- Work in your **own** detached worktree at the head SHA: `git fetch origin`, remove any leftover
  `../fo-break-<PR>` from an interrupted round, then `git worktree add ../fo-break-<PR> <head-sha>`.
  Never use the implementer's or the reviewer's. Remove it when you finish.
- Round <N>: <round 1: the whole diff | round 2+: only `git diff <last-broken-sha> <head>` (after a
  rebase, what `git range-diff` shows changed instead), plus
  every hole you reported last round. A hole is **closed** only when you break the same thing
  again and the new test goes red, or — where no check reads the text — when you replay the scenario
  against the new text and it fails, citing the line>.
- Areas to attack: <from the diff — money, dates and cutoffs, order status, SEO gates, security,
  i18n; or "docs only: break whatever check reads the changed files">.
- Verdict first: `BREAKER: HOLDS | HOLES on <head-sha>`, posted with
  `gh pr review <n> --comment --body-file <file>`. The orchestrator copies each hole into the
  brief's `## Carry-forwards` (for a `no-task` PR, into the PR description); you write nothing.

## Role: spec writer

- Number `<NNN>` and slug `<slug>` (reserved in `plan/09`, or next free).
- Plan sections to read: <list>. Existing specs that overlap: <list> | none.
- Founder inputs already given: <answers, decisions> | none.
- Stop at `Status: draft` with the open questions in §13. The advisor reads it next.
- Write `specs/<NNN>-<slug>.md` and nothing else. You have no shell, so you commit, push and index
  nothing: the orchestrator commits the file, pushes it and runs `pnpm specs:index`.

## Role: advisor

- Subject: <`specs/NNN-<slug>.md` at `Status: draft` | the decision in `docs/adr/…` or in plain words>.
- What the founder is weighing: <the options as the founder sees them> | the whole spec.
- Opinion only. Write the memo at <absolute path of the checkout to write in, on the spec's branch
  or a `no-task` docs branch>/`docs/advice/…`; the orchestrator commits it. Open the memo with `ADVISOR: GO | GO WITH FIXES | NO-GO`, write it to
  `docs/advice/YYYY-MM-DD-<subject>.md`, and change nothing else.

## Role: designer

- Spec: `specs/NNN-<slug>.md` (`approved`). Page types and journeys it changes: <list>.
- Existing artboards to extend: <files in `docs/design/wireframes/` and `flows/`> | none.
- Registry copy that already exists: <paths in `messages/` or `src/config/`> | none.
- Write only under `docs/design/`. Open a draft PR with the `no-task` label (a design PR has no
  task ID). `scripts/pr-policy.ts` honours that label only when every changed path is on its
  `NO_TASK_ALLOWED` list (`docs/ specs/ plan/ .claude/agents/ .claude/skills/ .claude/templates/
  CLAUDE.md README.md TASKS.md LICENSE`), so any other path fails the check. The list allows all
  of `docs/`, so staying inside `docs/design/` is still your rule to keep. The founder looks at the
  canvas before `/plan-tasks`.

