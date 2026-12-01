# TASK-419: Spec 010 checkout touchpoints for accounts (A-founder-2026-10-22b, approved and drawn, never planned): R1's "Have an account? Sign in" on step 3, R2's signed-in prefill with "Not you? Sign out" (`signOutFromCheckout`), R3's saved recipients for the line's country (`useSavedRecipient`) and the unticked save box, placement on the session's customer, the six keys

Row: `TASKS.md` → TASK-419. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-419`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 010 §14 A-founder-2026-10-22b, approved on 2026-10-22 as a consequence of the founder's approval of spec 018 §14 A-founder-2026-10-22 ("specs ok"). Its row was never planned: the 2026-10-22 plan said the touchpoints needed this amendment first, and none followed when it merged. Planned on 2026-10-25 because AC-107 (TASK-420) builds on it. Read it with spec 010 §14 A-founder-2026-10-25a item 1: "the buyer's screen" is step 3 "Your details".
- **Self-review (founder 2026-10-22).** No reviewer or breaker agent runs. Put `## Self-review` in the PR: every owned AC at file:line with its test, the mutation that turned each AC assertion red (assert the one value, never the set of reachable values), and, for the class below, the awkward cases tried and their results. CI green on the head SHA; paste the `pnpm gates:cheap` block.
- **Class (DoD §4):** keeps the breaker: auth, personal data, order ownership. Awkward cases at least: a session that ends between the last save and placement, a crafted POST with another email, a saved-recipient id of another customer or another country, a ticked box for a hospital, the 20-recipient limit, sign-out on a shared device.
- **Feature PR.** TASK-419 and TASK-420 are one feature PR by one frontend agent on branch `task/TASK-419-checkout-accounts`.
- Countries are data and nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). New keys `reviewed: false`, never `reviewed: true`; no em dash in any key, text or comment. Database work only on a throwaway local Postgres 16 (never `.env.local`); a migration is numbered after the last merged one when the task starts and ships with its `.down.sql`.
- **Items 1 to 11 of the 22b entry** and its ACs: AC-80 as amended by A-founder-2026-10-25a (the link renders on step 3 only), AC-81, AC-82, AC-83, AC-84, AC-85, and AC-86 whole (keys, axe, keyboard run, 44 px, baselines), as that entry's §15 assigns (T-80 to T-86).
- **Seams.** The `(checkout)` page and actions call only spec 018's `buyerCheckoutProfile`, `saveRecipient` and the buyer surface's sign-out; nothing under `src/modules/checkout` reads a cookie or an account table (AC-85's source scan). No password, account creation, profile write or opt-in anywhere in checkout. A `demo` checkout ignores any session.
- **Dependencies to check before starting.** TASK-344 ships item 3's `return=checkout` mapping in its sign-in form and a sign-out callable from checkout; TASK-352 ships `buyerCheckoutProfile` and `saveRecipient`. If either lacks them, stop and report.
- TASK-204 keeps AC-12 as rewritten by 22b (its guest assertions); TASK-418 and TASK-420 own its 2026-10-25 readings.
- **Design.** Artboards in PR 336 (the guest link, the signed-in screen with "Not you? Sign out", saved recipients, the box hidden for a hospital) and PR 417 (step 3 after the split, signed in). Match pixel for pixel at 1440, 1280 and 390 px.

## Read

- `specs/010-checkout.md`: `## 0. Index` first, then §14 A-founder-2026-10-22b and A-founder-2026-10-25a items 1 and 3
- `docs/codebase-map.md`
- `specs/018-tracking-account.md` C.7.2, C.7.3, C.8, C.12, AC-36, AC-50, AC-54, AC-61
- `docs/design/wireframes/checkout-desktop.dc.html`, `docs/design/wireframes/checkout-mobile.dc.html`, `docs/design/system/components.dc.html`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From the feature PR #601 (2026-12-02): not built here.** The Playwright halves of T-80 to T-86 (the sign-in round trip with the capturing mailer, the keyboard-only run, axe in four locales, the 44 px measurement, the computed-style hiding of the box, the 390 px input counts of nine and eight, visual baselines in `en-gb`, `pl` and `/ar-XB`), and T-85's signed-in two-locale journey under the capture logger and the scrubbed `beforeSend` fixture. TASK-424 owns the axe and baselines of these states. AC-85's source scan covers auth imports and `saved_recipient`; `express.ts` (TASK-421) still reads the `customer` table for the express payer's profile and should take `CheckoutAccess.profile` instead.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **Dependency gap (builder, 2026-12-02): closed in this PR.** TASK-344's account page accepted only a path as `?return=`, not item 3's symbol `checkout`. The page now reads `return=checkout` as `/{locale}/checkout` (a C.4 target the surface already admits); any other value is dropped as before.
- **"Use" writes through the echo (builder, 2026-12-02): deviation, open to the orchestrator.** Item 6 says "Use" copies into the line's `recipient`, but the stored recipient requires a place kind and item 6 leaves it empty, so a partial row would break placement's types. "Use" sets `last_used_at` through the seam and draws step 1 filled (the echo of a refused post, every field editable); the line's `recipient` is written, with `fromSaved: true`, when the buyer saves step 1. Nothing else differs from AC-83.

## Copy awaiting approval

New `en` text (de and pl machine drafts, no review fields; the orchestrator records approval), spec 010 §14 A-founder-2026-10-22b item 10 verbatim:

- `checkout.account.signIn` "Have an account? Sign in"; `checkout.account.notYou` "Not you? Sign out".
- `checkout.recipient.savedHeading` "Your saved recipients"; `checkout.recipient.use` "Use"; `checkout.recipient.useLabel` "Use {name}, {city}"; `checkout.recipient.saveForNextTime` "Save this recipient's name, phone and address for next time.".
- Reused: `account.recipients.saveHint`, `auth.account.continueGoogle`, `auth.account.continueApple`, `checkout.buyer.email` (review scope widened to `AccountTouchpoints.tsx`).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: module seam `src/modules/checkout/account.ts` (registered `CheckoutAccess`, `signedInFor`, `accountScreen`, `savedRecipientValues`), runners (`runUseSavedRecipient`, `runSignOutFromCheckout`, email override, save marks), placement on the session's customer and post-commit saves, `clearDraftDetails`, route group source `account-source.ts`, `signOutFromCheckout`, views `AccountTouchpoints.tsx`, keys. Integration 8 + unit 24 green, mutations red. Next: clean-env build in the slot, PR ready.

## Result

PR [#601](https://github.com/itsahmeds/flowers-overseas/pull/601), with TASK-420. Accounts at checkout through one registered seam: the route group's `account-source.ts` reads the flags, the providers on offer, the buyer session and spec 018's `buyerCheckoutProfile`, and hands the checkout module a `CheckoutAccess` (`src/modules/checkout/account.ts`); nothing under `src/modules/checkout` imports the sign-in surface any more. Step 3: the guest row (AC-80's link, TASK-420's provider forms) or the signed-in email with "Not you? Sign out" and the prefill; the account's email stored and snapshotted whatever was posted; placement on the session's customer without `upsertGuestCustomer`; a session gone by placement takes the guest path. Step 1: saved recipients of the line's country, "Use" (id in the POST body), the unticked save box hidden for the three place kinds; ticked lines saved after commit, refusals logged as `checkout.recipient_save_skipped`. Sign-out clears the buyer, recipients, cards and reminder consent and keeps the bouquets. `demo` ignores any session. Tests: unit `checkout-accounts.test.tsx` 24, integration `checkout-accounts.test.ts` 8; ten mutations each watched red. Clean-env build green; `budget:client-js` within budget (no new client code: every new element is server-rendered HTML).

**Not built (row stays `in_review`):** the browser halves listed in Carry-forwards.
