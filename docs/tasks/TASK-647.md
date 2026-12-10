# TASK-647 — Container image builds with no reachable database again

Row: `TASKS.md` → TASK-647. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-647`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### BUILD-5: the container image no longer builds with no credentials (CI `container`, spec 040 AC-8)
- Hidden while admin-scans kept test-unit red; seen on run 48660511371 (TASK-644 head). Step "Build the image with no credential in the environment (AC-8)": `pnpm build` crashes with `getaddrinfo ENOTFOUND db.invalid` at `readDataAsOf (scripts/existence-manifest.ts:25)`. The job passes the deliberately fake build URL `postgres://…@db.invalid:5432/fo`; `readDataAsOf` returns null only for an empty URL, so it tries to connect. Came with TASK-530 (958945e3b). Fix so the image builds with no reachable database, as AC-8 requires, without changing what the manifest records when a real database is present at build (staging and production); prove with the container job green and a unit case for the placeholder URL. Launch blocker.

Launch blocker. Same manifest output when a real database is present at build.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: scripts/existence-manifest.ts, its unit test, the container job in .github/workflows/ci.yml only if its placeholder is itself wrong, `docs/tasks/TASK-647.md`, the TASK-647 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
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

- 2026-12-11: re-proved on main: `readDataAsOf` connects for any non-empty URL, so the `container` job's `db.invalid` sentinel crashes `pnpm build` (`readDataAsOf` was added by TASK-295, 7c7d9810c, not TASK-530). Fix: a `.invalid` host (RFC 6761 §6.4, never resolves) is a placeholder and answers `null` with no connection; any other URL connects and an unreachable database still fails the build. 6 unit cases in `tests/unit/existence.test.ts`, 2 red before. Next: PR, CI.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #873. BUILD-5 was real on main. `readDataAsOf` now answers `null`, with no connection, for a build login whose host is under `.invalid` (RFC 6761 §6.4: it never resolves, so it names no database). That is the `container` job's sentinel. Every other URL connects as before, so staging and production keep the same `now()` stamp, and an unreachable real database still fails the build.

We recognise the placeholder rather than treat an unreachable database as "no data", because the latter would ship `dataAsOf: null` on a real outage and silently skip AC-38's boot invalidation. Tests are unit only: 6 cases in `tests/unit/existence.test.ts` with the `postgres` driver mocked. 2 were red before the fix. 3 mutations were each caught. There was no local build, docker or Playwright run.

**Carry-forward (orchestrator):** the `container` job rebuilds the image only when a "container contract" path changes, and `scripts/` is not on that list, although `pnpm build` runs `scripts/*` inside `docker build`. The job may therefore skip the image on this PR. Adding `scripts` to that path list was outside this brief's "Only touch", so it was not done. The image build on `main` after merge is the proof of record for AC-8.
