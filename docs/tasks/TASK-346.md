# TASK-346 — Spec 018 gates and close, pass B (after launch): axe and keyboard on sign-in, account, order detail and privacy pages in `en-gb` and `pl`, T-25's log spy, RoPA and cookie register for the account, the accessibility statement line, spec 018 status

Row: `TASKS.md` → TASK-346. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-346`; keep it current by editing this file, not the row.

## Binding

Planned 2026-10-22 by `/plan-tasks` (work order `wo-1022-common.md`). Merges after: TASK-344, TASK-345, TASK-352, TASK-353 (amended 2026-10-22 (b): launch slice).
- Spec 018 §12 task 6, pass B. AC-32 (account half), AC-33 (account and privacy pages).
- **ACs owned:** AC-32 (account half, amended), AC-33 (account and privacy half, amended) (T-25 spy, T-32 account half, T-33 account half); spec 018 §14 A-founder-2026-10-22 C.16 binds the cookie and RoPA rows.
- **Class:** self-review (no checker agents; founder 2026-10-22). You are the reviewer and the breaker: put `## Self-review` in the PR (every AC with file:line and its test; the mutation and red run for each AC assertion; the awkward cases below with each result; carry-forwards) before `gh pr ready`.
- Presentation and records: no breaker class, but still mutate each AC's subject once before you claim it.
- **Founder rulings bind every line** (spec 016 and 018 §14): every payment is captured at placement; no buyer surface, email, PDF or copy key says or implies partners, a florist accepting, offers, re-routing or a held card (`RELAY_PATTERNS`, `RELAY_EXEMPT`, `relayMatches` in `src/config/honesty.ts`: use them, keep no list of your own); no refund or failure wording after payment except the cancellation and refund messages; no em dash in any copy.
- Order status only through spec 010's `orderService.transition` / `appendEvent` (ADR-0009); money as integer minor units with a currency; Zod at every boundary; no PII, token or address in logs, URLs, Sentry or analytics.
- Integration tests run on a throwaway local PG16 (`@embedded-postgres/darwin-arm64`, your own scratch subfolder, stopped by PID); never `.env.local`'s `DATABASE_URL*`. Vitest with `--maxWorkers=2`, only the files your diff touches; read `uptime` first.

## Read

- specs/018: §9 AC-32, AC-33, §10 T-25, T-32, §12 task 6
- `docs/codebase-map.md` (where everything lives); `.claude/state/wo-1022-common.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/plan-tasks` (b) (2026-10-22):** launch slice: AC-32 and AC-33 as amended (new pages, the spy over T-48, T-52, T-54, T-57, T-58), cookie register rows `__Secure-fo-buyer.*` replacing `fo_session`, RoPA rows for accounts, saved recipients and reminders, and a check that `docs/compliance/lia-saved-recipients.md` exists before `account.recipients` is on.

- **From the builder (2026-12-09, PR 690, one feature PR with TASK-343):**
  1. **T-52 and the confirmation nudge (AC-52):** not built (TASK-344 carry-forward 1), so its
     spy and its axe state are owed with it; AC-34's "no nudge" holds by absence.
  2. **Header "Account" and footer "Your account" links (AC-34, AC-51, §13 Q23):** not built
     (TASK-344 carry-forward 2); AC-34's link clauses hold by absence until they are.
  3. **Accessibility statement:** no such page exists yet (`docs/advice/2026-10-22-plan-gaps.md`
     row 9, spec 045's small pages). Its spec 018 lines (the tagged invoice PDF with the HTML
     equivalent in the order detail; the account pages at WCAG 2.1 AA) go in when it is written.
  4. **Axe on real data:** CI's preview has no database or flag, so the account pages are audited
     as the real views over fixtures (`/dev/components/spec-018/...`); the unsubscribe page is the
     real route. A pass on staging with a real session is owed once staging deploys again.
  5. **Keyboard:** each case proves the control is reached by Tab and Enter sends its post; the
     server's answer is T-30's and T-48's integration suites.
  6. RoPA row 47 still says "as the buyer account (row 45)"; the account row is now 52. Row 47 is
     TASK-423's, so it is left for its owner.
  7. The cookie register already lists the three `__Secure-fo-buyer.*` rows and says `fo_session`
     is gone (TASK-344, TASK-413), so it is unchanged here.
  8. Found by the gate and fixed here: the account shell read the referral flag through
     `referralsProgrammeOn()`, which rethrows a database error, so an unreadable flag made every
     account page a 500. `creditOpen()` now fails closed like its siblings. The account page's own
     `referralsProgrammeOn()` call (the credit card above the list) still rethrows; spec 050's
     owner may want the same rule there.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: built with TASK-343 in PR 690: the account fixture surfaces and their axe and
  keyboard cases, the spy over T-25/T-48, T-54, T-57 and T-58, the `account.open`-off unit test,
  the LIA check, RoPA rows 52 to 55, spec 018 status. Gates green.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 690](https://github.com/itsahmeds/flowers-overseas/pull/690), with TASK-343. **AC-33
(account and privacy):** `tests/a11y/spec-018.spec.ts` runs axe with zero violations in `en-gb`
and `pl` on sign-in (form and sent), the order list, order detail, details, saved recipients,
reminders, privacy (and its delete dialog) and the guest privacy request (the real views over
fixtures), and on the real reminders unsubscribe page; keyboard alone: sign-in, export, erase with
its confirm. **AC-32 (T-25, T-48, T-54, T-57, T-58):** the spy of
`tests/integration/support/logger-spy.ts` closes `auth-core-extension.test.ts`,
`buyer-account.test.ts` and `occasion-reminders.test.ts`, each also proving it saw the flow's own
line. **AC-34 (account):** `tests/unit/account-flag-off.test.ts` (19): nine account pages in
`en-gb` and `pl` throw Next's 404 with `account.open` off and get past the gate with it on; the
owner-session invoice link answers 404. `tests/unit/account-recipients-lia.test.ts` (3): the LIA
exists and states its status, no migration turns `account.recipients` on while it is unsigned, and
the registry points at it. RoPA rows 52 to 55 (account, saved recipients, reminders, preferences);
spec 018's status line. Integration run on a local PG16: 77 passed over the five spied files.
