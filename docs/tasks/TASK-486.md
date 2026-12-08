# TASK-486 — Referral buyer surfaces: `/{locale}/invite/{code}` and its two cookies, the saved-offer note island, the ShareBlock (confirmation, account, B1 for consenting buyers), `/{locale}/account/credit`, the basket and step 4 lines, `formatMoney` `wholeAmount: 'short'`, robots disallow, keys in four locales

Row: `TASKS.md` → TASK-486. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-486`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 050 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- **ACs owned:** AC-5, AC-6, AC-7, AC-8, AC-9, AC-11, AC-12, AC-40 (route half), AC-41, AC-42, AC-45.
- **§14 A-orchestrator-2026-10-25 item 3 is binding:** promotional sentences render whole amounts via `formatMoney(..., { wholeAmount: 'short' })` (`trailingZeroDisplay: 'stripIfInteger'`); transaction amounts keep their minor digits.
- **Invite route** `GET /{locale}/invite/{code}`: 302 to `/{locale}` always; cookies only for an active code with the programme on (`fo_ref` HttpOnly, `fo_ref_n` readable, 30 days, Lax, Secure); `no-store, private`, `noindex, nofollow`, `Referrer-Policy: no-referrer`; logged path `/{locale}/invite/[redacted]`. `robots.txt` gets `Disallow: /*/invite/`.
- **Public cached pages stay byte-identical** with and without the cookies; the saved-offer note is a post-paint island (at most 512 B Brotli, no request, no layout shift). The ShareBlock island at most 1 024 B Brotli; JS off shows the read-only link and the WhatsApp link.
- **ShareBlock** on the paid confirmation states (after the account nudge, before the quiet cancel line, which stays last), the account, and B1 **only** for buyers with marketing consent (§13 Q10). No field for a friend's email or phone anywhere.
- **Account:** credit per currency on `/{locale}/account`, grants table on `/{locale}/account/credit`, no friend data.
- Keys in en, en-gb, de, pl with `reviewed: false`; `pl` plurals; `/ar-XB` logical properties only; axe at 390 and 1440 px.

## Read

- `specs/050-referrals.md`: `## 0. Index` first, then §2.2, §2.3; §5.3; §6; §7; §8 "Cookie basis"; §9 AC-5 to AC-12, AC-40 to AC-42, AC-45; §14; Appendix A
- `docs/codebase-map.md`: where everything lives
- `docs/design/wireframes/confirmation-*`, `account-credit-*`, `basket-*`, `checkout-*`, `email-buyer-*` (PR 426), `docs/design/flows/referral.dc.html`
- `src/config/cookies.ts`, `src/app/robots.ts`, spec 013's confirmation and spec 018's account pages

## Carry-forwards

One dated bullet per `/review`, newest last.

- **2026-12-01 (implementer):** AC-6's JavaScript-on half (Copy writes exactly the link and says "Link copied" once; Share only where `navigator.share` exists) has no automated test: the unit project has no DOM environment. Owed as a Playwright case before the flag goes on.
- **2026-12-01 (implementer):** AC-11's byte-identical HTML, note-after-LCP, zero requests and CLS, and AC-45's axe matrix at 390 and 1440 px are CI's (e2e, a11y, Lighthouse); no new e2e or a11y spec was added for the new states, and no `/ar-XB` visual baseline (AC-41). Owed before the flag goes on.
- **2026-12-01 (implementer):** the share block renders on `live` paid orders only, as `confirmation-*` draws it (absent in `demo` and `test`), so staging in `test` mode never shows it.
- **2026-12-01 (implementer):** the changed-total notice (AC-20) shows when the friend's offer or credit is in play and the total moved; when another tab took the offer or the credit first (`ReferralChangedError`, `CreditChangedError`, AC-21, AC-36), placement still returns to step 4 with the new total and no notice.
- **2026-12-01 (implementer):** "Credit lasts 6 months" is Appendix A's literal, while `referral_programme.credit_valid_months` is admin data; TASK-487 should make the sentence follow the setting or lock the setting.
- **2026-12-01 (implementer):** "Programme terms" links `/{locale}/legal/referral`, which TASK-487 publishes (AC-44); until then the link answers 404.
- **2026-12-01 (implementer):** the two cookie purposes read "It stores only …" instead of Appendix A's "It holds only …": the copy check refuses "holds" (card-hold language).
- **2026-12-01 (implementer):** reds already on `main`, untouched here: `deferred-set` "every other client module" (three client modules of other tasks), `basket-view` de/pl document titles, `i18n-review-scope` registry list (`planStatus`, `planCancel`, the email entry).

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: invite route and cookies, robots line, path redaction, saved-offer note island (deferred after paint), ShareBlock with ShareActions, store credit page and account card, keys in four locales.
- 2026-12-01: basket offer note with Remove offer, step 4 reduction lines, keep or use credit, the other-currency and first-order notes, the changed-total notice; B1 block for consenting buyers; unit tests; clean-env build and client JS budget in the slot.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #578. `GET /{locale}/invite/{code}` answers 302 home with `no-store, private`, `noindex, nofollow`, `no-referrer`, and `fo_ref` (HttpOnly) plus `fo_ref_n` only for an active code with the programme on; `robots.txt` disallows `/*/invite/` and Sentry paths read `/invite/[redacted]`. The saved-offer note is a deferred island (after the LCP paint, 0 requests, fixed); the ShareBlock renders on paid `live` confirmations (after spec 018's block, before the cancel line), on the account home, and in B1 for buyers with marketing consent; `/{locale}/account/credit` lists grants with use-by the UTC day before expiry; the basket shows the offer note with Remove offer; step 4 shows "Welcome offer from a friend" and "Store credit" lines, keep or use credit, the first-order, one-offer, add-more and other-currency notes, and the changed-total notice. `formatMoney` gained `wholeAmount: 'short'`. 47 keys in en, de, pl, `reviewed: false` (`.claude/state/record-approval-486.py --check` passes). Tests: unit `referral-surfaces` (25), `email-buyer` B1 block (2), updated `cookies-config`, `seo-robots`, `i18n-review-scope`, `deferred-set`, `payment-confirmation`, `basket-view`. Clean-env build exit 0; `budget:client-js` within budget on every measured URL.
