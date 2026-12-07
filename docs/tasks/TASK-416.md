# TASK-416: Account emails and sign-in methods: "Your emails" on `account/details` (the sign-in address, up to three added ones, Remove), `addEmail` and `buyer_email_claim` with T19, the confirm page (`GET` consumes nothing, `POST` single use for one hour, `taken`), the orders of every linked customer in the list and detail, the relay card on the account home, "How you sign in" with Disconnect, their keys

Row: `TASKS.md` → TASK-416. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-416`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Specs 018, 013 and 010, each amended by §14 A-founder-2026-10-25a, approved by the founder on 2026-10-25 in his words: "whatever option you suggest is the best one and the most professional and premium one, and how others do it, go with it." Spec PR 416 and design PR 417 are merged; build from the spec text and the artboards on `main`.
- **Self-review (founder 2026-10-22).** No reviewer or breaker agent runs. Put `## Self-review` in the PR: every owned AC at file:line with its test, the mutation that turned each AC assertion red (assert the one value, never the set of reachable values), and, for the class below, the awkward cases tried and their results. CI green on the head SHA; paste the `pnpm gates:cheap` block.
- **Class (DoD §4):** keeps the breaker: auth, personal data, order ownership. Awkward cases at least: a token replayed or used after an hour, a `POST` from another user's session, an address already linked to another user, a redacted customer, the fourth address, special characters and an RTL address in the masked display.
- Countries are data and nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). New keys `reviewed: false`, never `reviewed: true`; no em dash in any key, text or comment. Database work only on a throwaway local Postgres 16 (never `.env.local`); a migration is numbered after the last merged one when the task starts and ships with its `.down.sql`.
- **AC-68 (T-68).** `addEmail({ email })` (Zod, session re-checked) refuses the sign-in address, an address already added, a fourth one and one under `invalid`, each with its visible message and no claim or mail; otherwise one `buyer_email_claim` and one T19 whose link `/{locale}/account/emails/confirm?t=` carries only the token, and the form shows `account.emails.sent`. `GET` consumes nothing: with the requester's session it renders "Add this email to your account?" with both addresses masked and one button; with no session or another user's, `account.emails.confirmSignIn` and a link to `/{locale}/account`, the token still valid. `POST` (that session only, single use, one hour, one transaction): links an unlinked non-redacted guest customer, or creates one with only `email_normalised` and `user_id`, or renders `account.emails.taken` and changes nothing. "Remove" sets that customer's `user_id` to null and nothing else.
- **AC-69 (T-69), C.4 as amended by S.4.** One primary `customer` per user (its email equals `users.email`) and at most three added. The order list and detail read every live order of every non-redacted customer whose `user_id` is the session's user, newest first; under the `customer` role another user reads none. Details, saved recipients, reminders and `buyerCheckoutProfile` stay on the primary. The relay card (`account.emails.relayCard`) renders at the top of the account home only for a relay account (`is_private_email`, or `privaterelay.appleid.com`) with no live order.
- **Explicit scope with no AC id (S.3 item 9, S.10).** "How you sign in" on `account/details`: the email link, each linked provider with its date, and a "Disconnect" submit per provider that deletes that `accounts` row; the email link always remains. Logs `account.email.claim_sent`, `added`, `refused`, `removed` and `account.provider.disconnected`, with no email in any line.
- **T19.** The add-email template under `emails/` with `emails.account.addEmail.subject`, `.body`, `.button`, reusing `emails.account.signIn.ignore`, sent through the core's mailer and limits.
- **AC-74, key set of this PR.** The `account.emails.*`, `account.signInMethods.*` and `emails.account.addEmail.*` keys of S.9 in four locales, `reviewed: false`. Axe and baselines are TASK-424's; export and erasure of added addresses are TASK-417's.
- **Design.** Match `account-details-*` ("Your emails", "How you sign in", the confirm page with and without the session, and the small states) and `account-orders-*` (the relay card above the empty state) pixel for pixel at 1440, 1280 and 390 px.

## Read

- `specs/018-tracking-account.md`: `## 0. Index` first, then §14 A-founder-2026-10-25a S.3 item 9, S.4, S.9, S.10; C.4, C.7, C.11
- `docs/codebase-map.md`
- `docs/design/wireframes/account-details-desktop.dc.html`, `account-details-mobile.dc.html`, `account-orders-desktop.dc.html`, `account-orders-mobile.dc.html`
- the account pages and `buyerCheckoutProfile` from TASK-344 and TASK-352

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **Copy slots (design PR 417, 2026-10-25).** S.9 has no key for: the "Linked {date}" and "Added {date}" lines, the line under "How you sign in", the refusals for the sign-in address and for an address already added, "Disconnected", the labels of the two masked addresses, and the heading and link of the confirm page without a session. Default as drawn: `[slot]`s. Add each as a key `reviewed: false` with a proposed English line listed in the PR for the founder's copy batch. Open with the founder.
- **"Added {date}" has no data (2026-12-02, implementer, PR #621).** No column records when an address joined the account: `buyer_email_claim` rows are swept one day after they expire (S.7), and `customer.created_at` is the guest's first order, not the link. Rendering a date needs a column (`customer.linked_at` or similar) that S.7 does not list, so the added rows show the address and Remove only. Question to the founder: add the column in a follow-up task, or drop the line from the board? **Resolved (2026-12-02) by the orchestrator under founder delegation** ("you have my approval, just do it", 2026-10-31; recorded as delegated, not founder words): add the smallest correct source. No confirmed claim row survives its sweep, so migration `0067_customer_user_linked_at` adds a nullable `customer.user_linked_at`, set by `confirmEmailClaim` in the transaction that sets `user_id`, cleared by Remove and by erasure's pseudonymisation. A link made before 0067 has no date and renders without the line, never a made-up one. New key `account.emails.addedOn` ("Added {date}") in en, de, pl, unreviewed, for the founder's copy batch. PR #624.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: `account-emails.ts` module, details sections, confirm page and action, relay card, T19, keys (en, de, pl), primary-first buyer context; integration and unit tests green, mutations red. PR #621.
- 2026-12-02: carry-forwards (PR #624): the export of an account's primary holds the orders, invoices and refunds of every non-redacted added customer; "Added {date}" from the new `customer.user_linked_at` (0067). Left: T-68's browser half only, which belongs to the parked test pass; the row stays `in_review` for it.
- 2026-12-08: the export's `addedEmails` became `{ email, addedAt }` (the link time, `null` before 0067), so the Art. 15 copy carries the added date too; rebased on main, typecheck, db:check (0067 up, full down, up), touched tests and the clean-env build run. PR #624 ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #621 (one feature PR with TASK-417, no migration: 0059 already holds `buyer_email_claim`). `src/modules/customers/account-emails.ts` holds `requestAddEmail` (refuses the sign-in address, an address already added, a fourth, one under `invalid` and a malformed one, writing nothing; else one claim of the token's SHA-256 for one hour), `readEmailClaim` (the `GET`, consumes nothing), `confirmEmailClaim` (the `POST`: requester only, single use, one hour; links an unlinked non-redacted customer, creates one with only the address and user, or `taken` when another account holds the address as a customer or as its sign-in address, changing nothing), `removeAddedEmail` (only `user_id`, never the primary), `disconnectProvider`. Pages: "Your emails" and "How you sign in" on `account/details` (`EmailsSections.tsx`, `email-actions.ts`), `/{locale}/account/emails/confirm` (page, action, header), the relay card on the account home. `resolveBuyerContext` now picks the primary customer, so details, recipients, reminders and the checkout profile stay on it. T19 (`account-add-email.ts`, tag `account_add_email`) goes through the core's send counter (scope `add_email`, 5 an hour per address) and the global ceiling; the answer is `sent` either way. Logs carry state codes and the provider only. Keys: 34 new (`account.emails.*`, `account.signInMethods.*`, `emails.account.addEmail.*`) in en, de, pl, unreviewed. Tests: integration 15 in `tests/integration/account-emails.test.ts`, unit 10 in `tests/unit/account-add-email.test.ts`. Carry-forwards: T-68's e2e half (the browser journey through the confirm page) is not written; axe and baselines are TASK-424's; the "Added {date}" line waits on the escalation above.

PR #624 (carry-forwards). Export: `buildPrivacyExport` (`src/modules/customers/privacy.ts`) reads the orders, invoices and refunds of the primary and of each non-redacted customer whose `user_id` is the account, with the same fields (TASK-417's hole); `addedEmails` lists `{ email, addedAt }`, `addedAt` the link time or `null` for a link made before 0067; a guest export of an added address alone is unchanged. "Added {date}": migration `0067_customer_user_linked_at` (+ `.down.sql`, up/down/up checked on a fresh PG16; `db:check` snapshot regenerated, unchanged since it records no columns), `AddedEmail.linkedAt`, the line in `EmailsSections.tsx` only when the date is known, key `account.emails.addedOn` in en, de, pl, unreviewed. Tests: integration 1 new in `privacy-requests.test.ts` (both orders exported; another user's added customer and a redacted one never; the exact `addedEmails` rows, one dated and one `null`; dropping the date turns both export tests red), 1 new in `account-emails.test.ts` (an old link reads no date), 4 extended (link time set on link and create, not restamped by a replay, cleared by Remove and by both erasure paths); unit 1 new `tests/unit/account-emails-sections.test.tsx`. Still open: T-68's e2e half (the browser journey through the confirm page), parked with the test pass; axe and baselines are TASK-424's.
