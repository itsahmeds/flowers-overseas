# TASK-609 — Tracking page never answers 500 for a valid token

Row: `TASKS.md` → TASK-609. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-609`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-8: the buyer's tracking page answers 500 in the QA sweep
- Severity: P1
- Persona: buyer
- Where: `/{locale}/track/{token}` (`src/app/[locale]/(track)/track/[token]/`, `src/modules/tracking/` or the view it renders)
- Owning spec: 018 AC-3
- What happens: in qa-sweep run 48450573649 (TASK-601 branch, real Postgres, seeded, `next start`), a buyer who places a demo order and opens the tracking link from the lookup email gets HTTP 500 at `tests/e2e/qa/buyer.spec.ts:128`, en and de. The job log shows no server error text. It may be the page, a demo-order state the view does not handle, or a missing env in the sweep (R2 for the photo, for example); find out which.
- Fix: find the throw (read the view's data path for a demo order; if needed add the server error to the sweep's uploaded log), fix the app if the page breaks, or the workflow if it is the sweep's env. The page must never 500 for a valid token.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/app/[locale]/(track)/**`, `src/modules/tracking/**`, `.github/workflows/qa-sweep.yml` (logging only), `tests/unit/tracking/**`, `tests/e2e/qa/buyer.spec.ts`, `docs/tasks/TASK-609.md`, the TASK-609 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From the implementer (2026-12-10):** `src/app/[locale]/(track)/plan/[token]/page.tsx:93` and `plan/[token]/actions.ts:23` pass the signed plan token to `localePath` as a leaf segment, the pattern that threw here; a real plan token likely 500s too (spec 049). Not fixed in this PR: needs its own row.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: re-proved on run 48450573649's own artifact (`qa-journeys` → `qa-origin-3100.log`, already uploaded, so no workflow change): `Error: path segment \`eyJ…\` must be lowercase ASCII, hyphen-separated and slash-free (plan/02 §4)` from the `[token]` page chunk, after `tracking_view` succeeded, en and de. Cause: the page built its calendar and photo hrefs with `localePath(locale, "home", "track", token)`, whose leaf segments must be lowercase slugs; every real token (base64url, mixed case) threw. Red test `tests/unit/tracking/track-hrefs.test.ts` (2 of 2 red with the old call, same message), fix `track-hrefs.ts`, 2 of 2 green; cheap gates 0. Next: PR, `qa:sweep`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #783. Real and fixed in the app, not the sweep's env: run 48450573649's uploaded server log (`qa-origin-3100.log` in `qa-journeys`) showed `localePath` throwing `path segment ... must be lowercase ASCII` for the token, because `page.tsx` passed the base64url token as a `localePath` leaf segment. New `track-hrefs.ts` (`trackHrefs`) appends the token after `/{locale}/track`; `qa-sweep.yml` unchanged (its log already reaches the artifacts). Unit: `tests/unit/tracking/track-hrefs.test.ts`, 2 cases, red before, green after. Cheap gates 0. No build run locally. The `qa:sweep` result is in the PR. Handed on: the plan token page, carry-forward above.
