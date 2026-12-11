# TASK-663 — Waiting list on a guide-only guide: the block, the first-screen jump link, "Waiting list open", the picker path, the RoPA and VAT lists

Row: `TASKS.md` → TASK-663. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-663`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **ACs owned:** AC-16, AC-17, AC-18, AC-22.
- **The block** renders where, and only where, `notLiveTarget(locale, [], iso2)` would accept the post and `infoPageExists("privacy", locale)` holds. It is the existing `WaitlistForm` unchanged (one email field, one unticked box labelled `waitlist.consent` with the privacy link, `waitlist.submit`, a hidden `country`, posting to `waitlistJoinPath()` with an empty `next`), inside a full-bleed `--color-paper-2` band on the 4fr:7fr grid with `corridor.waitlist.heading` and `.body` (Appendix A), placed after the delivery facts (board order). A shop-set guide renders no block; a guide-only guide renders no shop entry.
- **First screen:** the state line says "Waiting list open" (TASK-658's key) and the `corridor.waitlist.jump` link sits beside it after a middle dot, an in-page anchor to `#waitlist`, inside the first viewport at 390 × 844 and 1440 × 900. Spec 007 AC-31's first screen otherwise unchanged.
- No cookie read, no `Set-Cookie`, no `Vary`, no script: the HTML is byte-identical with and without `fo_dest` and `fo_consent`.
- **Do not change** `WaitlistForm.tsx`, the waitlist route or `notLiveTarget()`; AC-17 is proved against the route as it is (T-17, integration with mail capture, red with the route skipping `notLiveTarget()`).
- **AC-18:** `docs/compliance/ropa.md` row 31 names destination guides as a collection point; `docs/compliance/vat-rates.md` lists the 21 with "no rate: no supply".
- **AC-22:** picker buttons unchanged (shop set), datalist 28 names, choosing Sweden answers the not-live page (200, `noindex`) with the form and, where the guide exists in the locale, a link to it (T-22).
- No new guide is published yet: tests use a fixture guide-only destination with `guidePublished: true` and fixture content.
- **Board** `docs/design/wireframes/corridor-country-{desktop,mobile}.dc.html`, `d051` block, and `flows/buyer-journey.dc.html` branch W. Same agent as TASK-662.
- **Only touch:** `src/modules/geo/corridor.ts`, `src/modules/geo/ui/CorridorPage.tsx`, `src/modules/geo/ui/CorridorFirstScreen.tsx`, a new `src/modules/geo/ui/CorridorWaitlist.tsx`, `src/modules/geo/ui/labels.ts`, `messages/{en,en-gb,de,pl}.json` (`corridor.waitlist.*`), `docs/compliance/ropa.md`, `docs/compliance/vat-rates.md`, corridor unit tests, `tests/integration/waitlist.test.ts`, `tests/e2e/corridor.spec.ts`, `tests/e2e/country-chooser.spec.ts`, fixtures under `tests/fixtures/`, the codebase map, `docs/tasks/TASK-663.md`, the TASK-663 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §2.4, §5.3, §5.4, §8, §9 AC-16 to AC-18, AC-22, §10 T-16 to T-18, T-22, Appendix A
- the `d051` blocks named above
- `docs/codebase-map.md`, then only the area file the task touches
- `src/modules/geo/corridor.ts`, `src/modules/geo/ui/CorridorPage.tsx`, `src/modules/ui/shop/WaitlistForm.tsx` (read only)

## Carry-forwards

One dated bullet per `/review`, newest last.

_None recorded._

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
