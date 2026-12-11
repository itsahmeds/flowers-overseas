# TASK-653 — Referral code test asserts what the generator promises, with no chance failure

Row: `TASKS.md` → TASK-653. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-653`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### FLAKE-2: `tests/unit/referrals-rules.test.ts:43` "10 000 codes match the pattern and hold no part of the fixture's name or email" fails about 4.7% of runs
- Run 48689767310 (TASK-645 head, unrelated diff). A random 8-character code contains `ANNA` with chance about 4.8e-6, so 10 000 draws hit it in about 4.7% of runs. Decide what the rule really is (does the generator itself avoid name fragments? then test that with a seeded or forced draw; if it does not, the test asserts something the code never promised). Never retry or loosen to hide it. Found by: TASK-645 (PR 877).

Never retry or loosen to hide it.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: tests/unit/referrals-rules.test.ts and, only if the rule really is that codes avoid name fragments, the code generator it tests, `docs/tasks/TASK-653.md`, the TASK-653 row.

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

- 2026-12-11: finding re-proved on main (a forced legal draw `0ANNA000` at draw 5 000 turns the old test red). Spec read: §2.2 promises an opaque code, "nothing derived from a name or email"; §5.2 gives `generateReferralCode(random)` no input but randomness, so the generator cannot and need not avoid name fragments. Generator unchanged; the test now draws 10 000 codes from a seeded SHA-256 byte stream and asserts each is exactly what its 8 bytes spell, plus an exhaustive 256-byte uniformity check. Next: gates, PR, CI.
- 2026-12-11: gates green locally (typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check, tasks:check, the unit file); PR #882 opened, row in_review.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #882. FLAKE-2 was real: a uniform 8-character code contains `ANNA` with chance 5 x 32^-4, about 4.8e-6, so 10 000 draws from `crypto.randomBytes` hit it in about 4.7 % of runs, and a forced legal draw (`0ANNA000`) turns the old test red every time. Spec 050 §2.2 promises an opaque code with "nothing derived from a name or email" and §5.2 fixes the generator's signature as `generateReferralCode(random)`, so the rule is non-derivation, not avoidance; AC-4's "contain no substring of the fixture's email local part or name" cannot hold literally (every single letter of "anna" is a substring) and is read as §2.2 states it. The generator is unchanged. `tests/unit/referrals-rules.test.ts` (unit, 21 to 22 tests in the file): the 10 000-code scan now draws from a seeded SHA-256 byte stream (same bytes every run) and asserts each code asks for exactly 8 bytes, matches `^[0-9A-HJKMNP-TV-Z]{8}$`, and equals what its bytes spell in Crockford base32 written out in the test, so nothing but the random bytes reaches the code; a new exhaustive test maps all 256 byte values and finds each of the 32 characters drawn by exactly 8 of them. Mutations (modulo 31, `Math.random`, a fixed "AN" prefix, asking for 9 bytes, a changed alphabet) each turn at least one of these red. Handed on: AC-4's wording ("no substring of ... name") could be amended to §2.2's "nothing derived from a name or email" by the spec owner; this task's scope does not include the spec.
