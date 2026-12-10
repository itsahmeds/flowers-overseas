# TASK-612 — Monthly plan page builds links without slug-checking the token

Row: `TASKS.md` → TASK-612. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-612`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-8b: the monthly plan page throws for every real plan token, the same as tracking did
- Severity: P1
- Persona: buyer with a monthly plan
- Where: `src/app/[locale]/(track)/plan/[token]/page.tsx:93` and `actions.ts:23` pass the token to `localePath(locale, "home", "plan", token)`. `localePath` throws on any segment that is not lowercase letters, digits and hyphens; a real token is base64url with mixed case and a dot.
- Owning spec: 049 (gift subscriptions)
- Fix: build the plan hrefs the way PR 783 (TASK-609) built the tracking hrefs (`src/app/[locale]/(track)/track/[token]/track-hrefs.ts`): reuse or share that helper, encode the token after the localised base path. Unit test with a real-shaped token, red before and green after.
- Found by: TASK-609 fixer, carry-forward.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/app/[locale]/(track)/plan/**`, `src/app/[locale]/(track)/track/[token]/track-hrefs.ts`, `tests/unit/tracking/**`, `tests/unit/plan*`, `docs/tasks/TASK-612.md`, the TASK-612 row.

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

- 2026-12-10: re-proved by code: `subscriptions/token.ts` mints the plan token with `signed-link`'s `sign("plan", ...)` (`base64url(payload).base64url(mac)`, mixed case and a dot) and `localePath` rejects any leaf segment not matching `/^[a-z0-9]+(?:-[a-z0-9]+)*$/`. Red test `tests/unit/plan-token-hrefs.test.ts` 3 of 3 red with the old calls (`path segment ... must be lowercase ASCII`); fix shares `tokenPath` from `track-hrefs.ts`; 3 of 3 green. Next: PR.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #806. Real, fixed. `track-hrefs.ts` now exports `tokenPath(locale, root, token)` (`/{locale}/{root}/{encoded token}`); `trackHrefs` uses it, and the plan page's `cancelHref` and `confirmPlanCancel`'s redirect use it instead of passing the token as a `localePath` leaf segment. No second copy of the helper; the track page is unchanged. The `?cancel=` literals stay in `page.tsx` and `actions.ts` so the url-pii allowlist still matches. Unit: `tests/unit/plan-token-hrefs.test.ts`, 3 cases (page href en and de, action redirect), red before, green after; `track-hrefs` and `url-pii` tests still green (20 of 20). Gates: typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check all 0 (map regenerated for the unit file count). No build run locally. Carry-forward: none; `track-hrefs.ts` keeps its `@purpose` line though it now also serves the plan page (changing it would regenerate a map area file outside this task's list).
