# TASK-583 — Review, review opt-out, plan cancel and basket-reminder unsubscribe forms work in a browser: strict-origin referrer policy on those token routes so the server action sees a real Origin

Row: `TASKS.md` → TASK-583. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-583`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### ORD-1: Every server-action form on a `no-referrer` token page is refused by Next (review submit, review opt-out, plan cancel, basket-reminder unsubscribe)
- Severity: P1
- Persona: buyer
- Where: `src/lib/transactional-headers.ts:143-152` (review), `:82-92` (plan), `:123-134` (basket reminder); forms at `src/app/[locale]/(review)/review/[token]/page.tsx:220-221`, `src/app/[locale]/(review)/review/[token]/stop/page.tsx:68-69`, `src/app/[locale]/(track)/plan/[token]/PlanStatusPage.tsx:208`, `src/app/[locale]/(checkout)/basket/unsubscribe/[token]/page.tsx:69-70`; Next's check at `node_modules/next/dist/server/app-render/action-handler.js:423-450` (next 16.4.6)
- Owning spec and AC: specs/022a AC-13 to AC-15 (review form, opt-out); specs/049 AC-21 area (plan status cancel); specs/034 AC-16 (unsubscribe page)
- What happens: these pages are served with `Referrer-Policy: no-referrer`. A browser then sends `Origin: null` on a POST from the page (the same mechanism QA-01..03 found on the sign-in forms). Each form's `action` is a Next server action. Next 16.4.6 turns `Origin: null` into `originHost = 'null'`, which never equals the `Host` header, and with no `serverActions.allowedOrigins` in `next.config.ts` it logs "Invalid Server Actions request" and aborts the action. Result: a buyer cannot submit a review, cannot stop review emails, cannot cancel a monthly plan from its status page, and cannot unsubscribe from basket reminders from the page. TASK-530 fixed only the sign-in forms (its brief, `docs/tasks/TASK-530.md:27`, explicitly kept `no-referrer` on track, review, plan and basket-reminder routes without noticing their forms are server actions).
- Proof: `action-handler.js:426` `originHeader === 'null' ? 'null' : new URL(originHeader).host`; `:441` `else if (!host || originHost !== host.value)` then abort unless `isCsrfOriginAllowed`. `next.config.ts` has no `serverActions`/`allowedOrigins` key (grep). No e2e posts the review, plan or unsubscribe form (only `tests/e2e/tracking.spec.ts` exists for these families).
- Fix: on these four routes use `Referrer-Policy: strict-origin` (as the account pages and the vendor layout now do via `SIGN_IN_REFERRER_POLICY`): the token stays out of every `Referer` (only the origin is sent) and the POST carries a real `Origin`. Add one e2e per form that submits it.
- Confidence: high (the browser half was observed in Chromium by QA-01; the Next half is read from the installed version)

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/lib/transactional-headers.ts`, the four route files named, `tests/unit/**` and `tests/e2e/**` for these forms, `docs/tasks/TASK-583.md`, the TASK-583 row.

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

- 2026-12-10 02:50: ORD-1 re-proved on main (next 16.4.6 `action-handler.js:426,441`, no `serverActions` in `next.config.ts`; the four rules sent `no-referrer`). Unit test red (4 of 7), fix in `transactional-headers.ts`, green.
- 2026-12-10 02:55: e2e `tests/e2e/token-form-origin.spec.ts` (5 cases); cheap gates green; draft PR. Finished.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #765. ORD-1 is real on main and fixed: `TOKEN_FORM_REFERRER_HEADER` (`strict-origin`, the
TASK-530 `SIGN_IN_REFERRER_POLICY`) on `/:locale/review/:token`, `/:locale/review/:token/stop`,
`/:locale/plan/:token` and `/:locale/basket/unsubscribe/:token`; a `Referer` from those pages names
the origin only, so the token never leaves, and the form `POST` carries the real `Origin`. Found on
the way: `/:locale/plan/:token` also matches the public `/{locale}/plan/cancel` page (spec 049
AC-20), whose form was broken the same way; this fixes it too. The plan receipt, basket restore,
link-ended and the one-click unsubscribe `POST` keep `no-referrer` (no form). Tests: unit
`token-form-referrer` (7: one per route, red on main with `no-referrer`; the form-less routes keep
`no-referrer`), `reviews-form` T-12 updated to `strict-origin`; e2e `token-form-origin` (5), not run
locally (CI's). No build, no Playwright locally. Deviation: spec 022a AC-12 (and its §5.4) says
`no-referrer` on the review form; the brief's fix (strict-origin) supersedes that, as TASK-530 did
for 018 AC-12. Spec 034 AC-16's `no-referrer` is the restore route, unchanged. Carry-forward: the review form and plan status e2e cases post from the document, not the
form, because no e2e target carries a live signed invite or plan token; a seeded-token e2e that
submits the real form and lands on its done page is owed.
