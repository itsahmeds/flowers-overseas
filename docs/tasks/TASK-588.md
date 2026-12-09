# TASK-588 — Account 'Currency' preference: hide it and stop writing fo_currency until a reader exists, or wire the existing reader if spec 008 shipped one

Row: `TASKS.md` → TASK-588. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-588`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### SITE-2: The account "Currency" preference changes nothing: `fo_currency` is written and never read
- Severity: P2
- Persona: buyer
- Where: `src/app/[locale]/(account)/account/details/actions.ts:52`, `:95-101`; `src/app/[locale]/(account)/account/details/DetailsForm.tsx:180-186`; `src/config/cookies.ts:254-268`; `src/modules/catalog/pricing/project.ts:18-19`, `src/modules/catalog/types.ts:485-486`
- Owning spec and AC: spec 018 C.7.2, AC-53 (writes the cookie); the reader is described as "spec 008's repaint island"
- What happens: a signed-in buyer picks a currency on `/{locale}/account/details` and saves. The
  server stores `customer.preferred_currency` and sets `fo_currency`. No page, island, checkout step or
  email ever reads either: prices keep the locale's default currency. The comments in `project.ts` and
  `types.ts` say the cookie "is read by spec 008's repaint island", but no such island exists, and the
  site has no currency switcher at all (spec 018 C.7.2 offers "the currencies the site's currency
  switcher offers"). Also, setting the preference back to none leaves the old cookie in place (the
  action only sets it when the value is not null).
- Proof: `grep -rn "fo_currency\|CURRENCY_COOKIE" src` finds only the writer, the cookie register and
  comments; `grep -rln "repaint" src` finds only comments; `grep -rn "preferredCurrency" src` finds no
  reader outside the account, privacy export and the save query; the full list of `cookies().get(`
  reads in `src` has no currency cookie.
- Fix: either hide the currency control until the repaint island ships (and stop writing the cookie),
  or build the island that reads `fo_currency` over the cached HTML; clear the cookie when the
  preference is set to none.
- Confidence: high

Decide by reading spec 008 and the code: if no reader is built, hide the control (no dead settings for buyers) and record the spec 018 amendment need in ## Result; do not build a new currency repaint feature (launch first).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/app/[locale]/(account)/account/details/**`, `src/config/cookies.ts` only if the cookie stops being written, their tests, `docs/tasks/TASK-588.md`, the TASK-588 row.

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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
