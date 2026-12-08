# TASK-544 — Main's remaining red unit checks: `zod-boundaries` (156 findings), `order-integrity`, `merchant-feed` term 6, `checkout-referrals` AC-20; fix the code each names, or record a check that is wrong as a spec amendment. Not `consent-bootstrap` (awaits the founder's CSP ruling) and not the de/pl legal text (awaits the lawyer)

Row: `TASKS.md` → TASK-544. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-544`; keep it current by editing this file, not the row.

## Binding

The unit checks still red on main after TASK-539: `zod-boundaries` (156 findings: a boundary that reads input without a Zod parse), `order-integrity`, `merchant-feed` term 6, `checkout-referrals` AC-20. For each, read the check and the spec it cites; fix the code, or, if the check is wrong, stop and tell the orchestrator with the spec text (no check is weakened to pass). Out of scope: `consent-bootstrap` (the founder's CSP ruling) and the de/pl legal text banned words (the lawyer). Money and orders: order status only through `orderService.transition`. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-08, zod in the browser (orchestrator, open):** three findings are client code on public
  routes: `src/modules/ui/search/SearchSuggest.tsx:138` (`.json()`),
  `src/modules/ui/shop/remembered-country.ts:153` (`.json()` with `as`) and
  `src/modules/analytics/location.ts:47` (`new URL(location.href).searchParams`). Spec 001 AC-53's
  scan wants a Zod parse; spec 004 AC-25 says "the browser Sentry SDK and zod are absent from every
  public route's client bundle (asserted from the build output)". The two ACs conflict here. Needs a
  ruling: an AC-53 exemption for public client code (and a hand-check), or `zod/mini` allowed there.
- **2026-12-08, merchant-feed term 6 (orchestrator, open):** with the fixture fixed (now 6 Mar 2027
  15:00 Warsaw, so Women's Day is preselected; the old 8 Mar 09:00 was past its order-by), the feed
  emits the item at 264.00 PLN, the surcharge included. Spec 046 §8 and T-10: "a view whose
  preselected date carries a surcharge yields no item (`no_offer`)"; Q8 deferred the policy to spec
  009 "before 1 February 2027". Spec 024 AC-11 (later): "On a PDP whose preselected date is a peak
  date, `Offer.price` equals the visible total including the surcharge", and the feed copies the
  Offer (spec 046 AC-10). Code follows 024; the test follows 046. Ruling: amend 046 T-10 (item at
  the surcharged total) or withhold the Offer again.
- **2026-12-08, checkout-referrals AC-20 (orchestrator, open):** the test expects `placeOrderAction`
  to redirect to `/pl/checkout?step=review`; the code renders `{ status: "reductions_changed", old,
  new }` (old 144.00, new 149.00 PLN). Spec 050 AC-20: "`placeOrderAction` writes no purchase,
  order, referral, reduction or movement and **renders the price-changed notice with both totals**;
  after confirming, the purchase places at the new total." The code matches the spec; the test
  (TASK-484) predates the notice (TASK-486). Not changed here, per the brief: approve the test
  amendment to assert the rendered notice.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: zod-boundaries 156 to 3 (`src/lib/boundary.ts` shared schemas, four PARSERS entries).
- 2026-12-08: merchant-feed term 6 fixture fixed, still red on a spec conflict (escalated).
- 2026-12-08: checkout-referrals AC-20 run on scratch PG16: test stale against spec 050 (escalated).
- 2026-12-08: order-integrity 29 to 25 lines (fixture `createdAt`, `recipientSnapshot`); rest is a
  carry-forward with an inventory.

## Carry-forwards from the build

- **order-integrity (spec 002 AC-36), 25 lines left.** Each needs its fixture rebuilt through a legal
  path, file by file on a scratch PG16: `business-enquiry:229` (`updated_at` backdate: insert the
  row with it), `catalog-db-providers:501` and `catalogue-cms-schema:6,83,383` (`0044` price guard,
  country flip guard: write through admin context), `catalogue-import-apply:207,231`,
  `finance-balance-030b:1068` (immutable `payment_balance_txn`: a fresh database instead of DELETE),
  `florist-access:355`, `occasion-reminders:510,512`, `partners-contract-reminders-030b:119,122,252`
  and `partners-contracts-030b:130,134` (offboarding and contract immutability),
  `payouts-admin-read:252,254,319,324` (`walkOrderTo` for `delivered`; backdated `paid_at` and
  event time need an injected clock), `risk-prepay:864,879` (refund rows with random FKs: real
  payment rows), `routing-no-partner:392` (backdated `order_event`), and `support/scratch-db.ts:273,283`
  (`withoutTriggers`, still used by `admin-coverage`, `seed-insert-only`, `catalog-cms`, which must
  move off it before it is deleted). Suggested as its own task (L).
- Not this task, red on main and seen in the touched-file run: `catalog-barrel`
  (`dateSurchargeLabelKey` exported, not in the pinned list) and `referral-surfaces` AC-41
  (`checkout.referral.firstOrderOnly` marked reviewed in `en`).

## Result

PR #663. **zod-boundaries:** 156 findings to 3; the 3 left are public client code and are escalated
(spec 004 AC-25 forbids zod in public bundles). New `src/lib/boundary.ts` holds the shared shapes:
`FormFieldsSchema`, `FormListsSchema`, `UploadFormSchema`, `PostedFormSchema`, `SearchParamsSchema`,
`UrlQuerySchema` (keeps `.get("key")` visible to the AC-55 URL-key scan), `BoundLocaleSchema`,
`BoundTokenSchema`, `FormAttemptSchema`, `TextBodySchema`, `JsonTextSchema`, `UrlEncodedSchema`,
`BytesSchema`. PARSERS grows by four (`blogFormInput`, `calendarDayInputOf`, `businessEntries`,
`applicationPost`), each now calling `parse`/`safeParse` in its own body; the pinned list is 34.
**merchant-feed term 6:** fixture fixed and the arrangement asserted; still red on a spec conflict
(escalated). **checkout-referrals AC-20:** test stale against spec 050 AC-20 (escalated, not
edited). **order-integrity:** 29 to 25 (carry-forward above). No migration, no order status write,
no money change. Gates: typecheck 0, lint 0, format:check 0, i18n:check 0, check:no-db 0,
codebase:map --check 0; 49 touched unit/contract files: 1253 pass, 5 fail (the four above plus
`catalog-barrel`/`referral-surfaces`, red on main); on a scratch PG16 `account-emails`, `buyer-account`,
`order-integrity`, `payouts-admin-read`, `routing-no-partner` green after the fixture change;
clean-env staging `pnpm build` 0 in the build slot (app code changed, about 80 files).
