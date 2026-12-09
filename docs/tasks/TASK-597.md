# TASK-597 — Admin daily-use fixes: photo picker shows thumbnails and searches all photos, a refused review reply keeps its text and shows its own error, find an order by its reference from the orders desk

Row: `TASKS.md` → TASK-597. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-597`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### ADM-7: Product photo "Attach" picker lists photos by an 8-character id only, with no thumbnail, and at most 100
- Severity: P2
- Persona: owner, content
- Where: `src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx:733-758` (a `<select name="assetId">` whose options are `adminT("admin.catalogue.photos.option", { id: asset.shortId, state })`); `messages/admin/en.json:3557` (`"{id}… · {state}"`); `src/modules/admin/media.ts:966-972` (`ORDER BY a.created_at DESC LIMIT 100`)
- Owning spec and AC: specs/012b §2.7 ("Attach to a product")
- What happens: to give a bouquet its photo, the owner picks from a dropdown of strings like `3f9a2c1b… · Approved`, with nothing to show which image each one is. TASK-250 already records three products showing the wrong photo, and this picker makes that easy to repeat. With the 31 approved images plus the 144 waiting to be staged, any photo older than the newest 100 never appears in the list, and nowhere else in admin attaches a photo to a product.
- Proof: as quoted above.
- Fix: replace the select with a thumbnail grid (the `/admin/api/media/[id]/thumb` route already exists), or add an "Attach to product" control on `/admin/media/[id]`, where the photo is visible. Drop the 100 cap or add a search by SKU.
- Confidence: high

#### ADM-10: A refused review reply loses the typed text and shows another form's error
- Severity: P2
- Persona: staff, owner
- Where: `src/app/admin/(signed-in)/reviews/[id]/page.tsx:250-256`; `src/modules/reviews/moderate.ts:63-68`; `src/app/admin/(signed-in)/reviews/actions.ts:65-66`; `messages/admin/en.json` key `admin.reviews.result.refused`
- Owning spec and AC: specs/022a AC-17
- What happens: a reply over 2,000 characters, or one that is only spaces, fails `z.string().trim().min(1).max(2000)`. The page reloads with `?result=refused` and the text is gone. The message shown is the moderation form's ("choose a reason from the list, and write a note for a removal"). The reply box has no `maxLength`.
- Proof: as quoted; the limit is `REVIEW_TEXT_MAX_CHARACTERS = 2000` (`src/config/reviews.ts:22`).
- Fix: put `maxLength={REVIEW_TEXT_MAX_CHARACTERS}` on the reply box and give replies their own refusal code and message.
- Confidence: high

#### ADM-12: No way to find an order by its reference
- Severity: P2
- Persona: owner, staff
- Where: `src/modules/admin/orders.ts:28-37`; `src/app/admin/(signed-in)/orders/page.tsx:96-150`; `src/modules/orders/service/reference.ts:17-23`
- Owning spec and AC: specs/012 §2.6. The spec does not require a search; this is a UX gap.
- What happens: a buyer writes "where is FO-XXXXXXXX?" on a peak morning. The queue filters only by status, country and dates, 50 a page. The reference is derived from the order's uuid, so it cannot be typed into the URL either. The owner has to page through the queue.
- Proof: `ORDER_QUEUE_QUERY_KEYS = ["status","country","deliveryFrom","deliveryTo","placedFrom","placedTo","page","since"]`
- Fix: add a `ref` field that turns the reference back into its uuid prefix and goes straight to the matching order.
- Confidence: high

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the product photo attach picker, the review reply form, the admin orders list page and its query, their message keys and tests, `docs/tasks/TASK-597.md`, the TASK-597 row.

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
