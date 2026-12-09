# TASK-584 — Delivery photos: wire the private photo store into the buyer tracking photo route, include photos in the 2-year retention sweep, and say 'choose a photo' when the florist sends none

Row: `TASKS.md` → TASK-584. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-584`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### ORD-2: The buyer's delivery photo on the tracking page is always a broken image
- Severity: P1
- Persona: buyer
- Where: `src/app/[locale]/(track)/track/[token]/photo/route.ts:20,27`; `src/app/[locale]/(track)/track/[token]/tracking-routes.ts` `photoResponse` (`dependencies.storage === undefined` → 404); `src/app/[locale]/(track)/track/[token]/TrackingPageView.tsx:409-426`
- Owning spec and AC: specs/018 AC-6
- What happens: once the florist uploads the photo, `getTrackingView` reports `photoState.kind = "available"` and the page draws `<img src="/{locale}/track/{token}/photo">`. The photo route passes `storage: PRIVATE_STORAGE`, a constant hard-coded to `undefined` "until the R2 adapter exists (TASK-082)". TASK-082 is done and the R2 private store is used elsewhere (`privatePhotoStoreFrom()` in the vendor photo route, the B4 email in `src/jobs/handlers.ts:427-430`, the admin evidence route), but this constant was never wired. Every photo request answers 404, so the tracking page's main proof of delivery is a broken image with alt text, on every delivered order.
- Proof: `const PRIVATE_STORAGE: Storage | undefined = undefined;` (route.ts:20); `photoResponse`: `if (location === null || dependencies.storage === undefined) return trackNotFound();`
- Fix: pass `privatePhotoStoreFrom().storage` (catching `StoragePlacementError` to 404 as the vendor GET does) instead of the constant.
- Confidence: high. Note: recorded as a carry-forward in `docs/tasks/TASK-338.md:35` ("Wiring it is that one constant") but no task row picked it up after TASK-082 closed.

#### ORD-3: The retention sweep never deletes delivery photos (2-year rule is dead)
- Severity: P2
- Persona: owner (compliance)
- Where: `src/jobs/handlers.ts:881-903` (no `storage` passed to `runRetentionSweep`); `src/jobs/retention.ts:429-466` (`deliveryPhoto` returns `storage_unavailable` when `storage` is undefined); stale comment at `src/jobs/handlers.ts:854-857`
- Owning spec and AC: specs/002 retention policy `delivery_photo` (2 years after upload); RoPA retention statement
- What happens: the `retention.sweep` handler passes `contractStorage` and `privateStore` but never `storage`. The `delivery_photo` policy therefore reports every due photo as `storage_unavailable` and deletes nothing, forever. No harm until the first photo is two years old (late 2028), then the stated retention is breached silently (the run "succeeds").
- Proof: handler call `runRetentionSweep(db, { now, dryRun, log, contractStorage?, privateStore?, alert, onReviewsRedacted })`; `deliveryPhoto`: `if (storage === undefined) { return { status: "storage_unavailable", ... } }`.
- Fix: pass `storage: privateStore?.storage` (the delivery photos live in the private bucket and each row carries its own `bucket`), and drop the stale "No storage yet" comment.
- Confidence: high

#### ORD-5: Pressing "Send" on the photo step without choosing a photo says "This file is not a photo we can use"
- Severity: P2
- Persona: florist
- Where: `src/modules/partners/ui/inbox/PhotoField.tsx:38-47` (no `required`); `src/modules/orders/photo/process.ts` `readPhotoUpload` (throws `DeliveryPhotoRefused("missing")`); `src/app/vendor/api/orders/[assignmentId]/photo/route.ts:76-81`
- Owning spec and AC: specs/011 §2 "The delivery photo", AC-30
- What happens: the file input has no `required`, so a florist in a hurry can submit the empty form. The server raises `missing`, and the route maps every reason other than `too_large` to `wrong_type`, so the florist is told the file is the wrong type when there is no file. On a phone in a busy shop this reads as "my photo is broken".
- Proof: `error.reason === "too_large" ? "too_large" : "wrong_type"`; `PHOTO_ERRORS = ["wrong_type", "too_large"]` in `PhotoView.tsx:26`.
- Fix: add `required` to the input, and add a `missing` error code with its own message ("Choose or take a photo first").
- Confidence: high

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the tracking photo route files, the retention sweep job, the vendor photo action and its message keys, their tests, `docs/tasks/TASK-584.md`, the TASK-584 row.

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

- 2026-12-10 (paused, battery): read and confirmed all three findings on main, no code changed yet. Next: ORD-2 add `trackingPhotoStorage()` in `tracking-routes.ts` (`privatePhotoStoreFrom().storage`, `StoragePlacementError` gives `undefined` so the route answers 404) and use it in `photo/route.ts`; ORD-3 pass `storage: privateStore?.storage` in the `retention.sweep` handler (`src/jobs/handlers.ts`), drop the stale comment, and test it in `tests/unit/retention-handler.test.ts` by mocking `optionalPrivateStore`; ORD-5 add `required` to `PhotoField`, a `missing` code in `PHOTO_ERRORS` (`PhotoView.tsx`) and the vendor route, plus the en message key "Choose or take a photo first".

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
