# TASK-537 — Cookie register and cookie page up to date

Row: `TASKS.md` → TASK-537. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-537`; keep it current by editing this file, not the row.

## Binding

Cookie register and cookie page up to date: the register in `docs/compliance/` and the cookies page source list `fo_basket`, `fo_checkout`, `fo_currency`, the buyer sign-in cookies, staff sessions and Stripe's cookies with their real status, so the page stops showing basket and currency as "Planned" (TASK-535 E3). Specs: `specs/004-design-system-layout.md` consent clause; compliance. Compliance: the register must match what the site sets today; the lawyer reviews before launch. Work order `.claude/state/wo-1208.md`; the key and row list for TASK-538 is in `.claude/state/orch-state.md` (12-08 lines with 'Copy batch').

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-08, lawyer review before launch (to the founder's lawyer, via the founder): open.** The
  cookie notice (0.4.0) and `docs/compliance/cookie-register.md` now list 26 rows, every one
  essential under the ePrivacy Art. 5(3) exemption except GA4's two. To confirm: (a) the staff
  sign-in cookies (`/admin`, `/vendor`) belong on the public notice; (b) Stripe's `__stripe_mid`
  (395 days) and `__stripe_sid` (30 minutes) lifetimes and their `third` party value, kept as
  declared since spec 004, against a live Stripe session (Stripe.js writes them on our domain);
  (c) `fo_checkout_echo` (typed checkout values for five minutes) as strictly necessary.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08 CK: red test `tests/unit/cookie-register-coverage.test.ts` (5 of 6 fail on main:
  7 names unregistered or `declared`), pushed.
- 2026-12-08 CK: register rows, prose, four purpose keys, cookie notice 0.4.0; touched tests green
  but the pre-existing review-queue failure (see Result).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #643. `src/config/cookies.ts` (the register the cookies page, the consent panel and the
compliance file all read) now has 26 rows: 24 `set` (every cookie name in `src/`, the sign-in
surfaces' derived names, and Stripe's two) and 2 `declared` (GA4). Rows added: `fo_checkout`,
`fo_checkout_echo`, `__Secure-fo-buyer.session-token`, `.csrf-token`, `.callback-url`, and the
same three for `__Secure-fo-admin` and `__Secure-fo-florist`. Changed to `set`: `fo_currency`
(server-written by the account details form, spec 018), `fo_basket` (server-written, holds the
count only), `__stripe_mid`, `__stripe_sid`. Removed: `fo_session`, `fo_csrf` (nothing writes
them). A flag that is off keeps its row `set`; the compliance prose names the flag. New `en` purpose
keys (orchestrator approval under the founder's delegation): `consent.cookies.basketCount.purpose`,
`consent.cookies.checkoutEcho.purpose`, `consent.cookies.signInReturn.purpose`,
`consent.cookies.staffSession.purpose` (de/pl carry the English as `consent.*` is never
machine-drafted). Cookie notice 0.4.0 changeLog line in en, de, pl. Tests: 1 new unit file
(6 cases, red on main), `cookies-config` updated. Clean-env build: see PR.

Carry-forwards: (1) `tests/unit/i18n-messages-schema.test.ts` "reviews the authored English" fails
on main already: 8 keys not mine (`consent.cookies.basket/csrf/currency/session.purpose`,
`consent.essentialLocked`, `product.excludes`, `product.seo.description`, `product.seo.title`) are
unreviewed but not in the queue (TASK-522's area). (2) `pnpm pages:check` fails on main with 9
banned-word hits in de/pl legal bodies (`Anbieter`, `dostawc`, `sieci`, `pośrednic`), none in
this diff. (3) Stripe lifetimes and party to verify live (Escalations b).
