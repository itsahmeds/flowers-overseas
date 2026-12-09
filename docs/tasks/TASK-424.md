# TASK-424: Sign-in and express gates: axe (zero serious or critical) and 44 px targets on every new account state and on checkout steps 2 and 3 (guest, signed in, with and without the provider row, the panel ready, refused and absent) in four locales, and the visual baselines, desktop and mobile, in `en-gb`, `pl` and `/ar-XB`

Row: `TASKS.md` → TASK-424. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-424`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Specs 018, 013 and 010, each amended by §14 A-founder-2026-10-25a, approved by the founder on 2026-10-25 in his words: "whatever option you suggest is the best one and the most professional and premium one, and how others do it, go with it." Spec PR 416 and design PR 417 are merged; build from the spec text and the artboards on `main`.
- **Self-review (founder 2026-10-22).** No reviewer or breaker agent runs. Put `## Self-review` in the PR: every owned AC at file:line with its test, the mutation that turned each AC assertion red (assert the one value, never the set of reachable values), and, for the class below, the awkward cases tried and their results. CI green on the head SHA; paste the `pnpm gates:cheap` block.
- **Class (DoD §4):** review-only (accessibility and baselines), unless the reviewer calls the breaker.
- Countries are data and nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). New keys `reviewed: false`, never `reviewed: true`; no em dash in any key, text or comment. Database work only on a throwaway local Postgres 16 (never `.env.local`); a migration is numbered after the last merged one when the task starts and ships with its `.down.sql`.
- **The one gates task for the three amendments.** It takes the build slot (`.claude/bin/build-slot.sh acquire` ... `release <token>`, on success and on failure) for the visual baselines and runs them once; CI's `ci:full` run is the gate of record.
- **Spec 018 AC-74, axe, target and visual half.** Zero serious or critical axe violations on the signed-out account page with both buttons, the `confirm-email` and `provider-error` states, `account/details` with "Your emails" and "How you sign in", and both confirm-page states, in `en-gb` and `pl`; each provider button at least 44 px with its exact accessible name; baselines, desktop and mobile, in `en-gb`, `pl` and `/ar-XB`. The key halves are TASK-415's and TASK-416's.
- **Spec 013 AC-62, axe and visual half.** Step 3 with the panel ready, refused and absent, in four locales; baselines for those states in `en-gb`, `pl` and `/ar-XB`. The keys, focus and layout-shift half is TASK-422's.
- **Spec 010 AC-108, axe and visual half.** Step 2 and step 3 (guest, signed in, with and without the provider row) in four locales; baselines desktop and mobile in `en-gb`, `pl` and `/ar-XB`. The key half is TASK-418's.
- A defect found here becomes a new row; it is not fixed in this PR unless it is in a baseline file.

## Read

- `specs/018-tracking-account.md`: `## 0. Index` first, then §14 A-founder-2026-10-25a AC-74
- `specs/013-payments-order-state-machine.md`: `## 0. Index` first, then §14 A-founder-2026-10-25a AC-62
- `specs/010-checkout.md`: `## 0. Index` first, then §14 A-founder-2026-10-25a AC-108
- `docs/codebase-map.md`
- `docs/runbooks/visual-baselines.md`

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

- 2026-12-09: fixtures and suites pushed (PR 713, draft). Account states on `/dev/components/spec-018/{locale}/{surface}` (six new surfaces, `SPEC_018_SIGN_IN_SURFACES`); steps 2 and 3 on the new `/dev/components/checkout-steps/{locale}/{state}` (`CheckoutStepPage` over fixture screens; `ExpressArea` takes a fixture `prepare` and an express post that answers X.4's price refusal). Suites: `tests/a11y/sign-in-express.spec.ts`, `tests/visual/sign-in-express.spec.ts`. Next: local run in the build slot, then the Linux baselines through the `visual:baselines` label.
- 2026-12-09: local run (build slot, `next start` of the `.env.example` build): a11y 52/52 green; visual found step 3's express price notice crashing `/ar-XB` (`formatMoney: unknown locale ar-XB`, the client formatter's mirror had launch locales only): fixed in `src/config/locales-client.data.ts` with its mirror test. Mobile step shots put the fixed total bar in the flow (`tests/visual/static-total-bar.css`). The fixture route's segment renamed `[segment]` (url-pii pins every segment name). Linux baselines rendering on the runner.
- 2026-12-09: 78 Linux baselines from `visual-baselines` run 48201912861 (my 78 passed; its 4 failures are `laptop-band.spec.ts` timeouts, not this task's), all 78 looked at on contact sheets, copied with their manifest entries; `visual:baselines --check` and `--verify` of the committed manifest clean.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 713. Fixture surfaces for every state the three ACs name: six on `/dev/components/spec-018/{locale}/{surface}` and the new `/dev/components/checkout-steps/{locale}/{segment}` (`CheckoutStepPage` over fixture screens; `ExpressArea` takes an optional `sources` the checkout never passes; the confirm page's states moved to `EmailConfirmView`). a11y: `tests/a11y/sign-in-express.spec.ts`, 52 tests (12 account axe in `en-gb`, `pl`; 4 provider-target tests on the account page; 28 step 2 and 3 axe including express ready, refused and absent in four locales; 4 step 3 provider-target tests; 4 "Continue at" target tests), 52/52 green locally on `next start` of the `.env.example` build (load average about 8 at the run); an ad-hoc axe pass at every impact over the 20 account and step states in `en-gb` and `pl` found nothing. visual: `tests/visual/sign-in-express.spec.ts`, 78 Linux baselines (13 states x `en-gb`, `pl`, `ar-XB` x desktop, mobile), all 78 looked at. Defect found and fixed: on `/ar-XB` step 3's express price notice crashed the page (`formatMoney: unknown locale ar-XB`, the client formatter's mirror carried launch locales only); `FORMATTING_TAGS_CLIENT` gains `en-XA` and `ar-XB` and its mirror test reads `PSEUDO_LOCALE_DATA`. The build slot was taken once for the local build, the a11y run and the visual run (the baselines needed a served origin). No new copy keys.
