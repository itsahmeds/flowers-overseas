# TASK-324 — Spec 044 cover image

Row: `TASKS.md` → TASK-324. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-324`; keep it current by editing this file, not the row.

## Binding

**2026-12-09:** the open question that blocked this task is settled by the delegated ruling A-orchestrator-2026-12-09e (PR 698). Read that amendment first; where it and anything below disagree, the amendment wins.

Spec 044 §12 slice A task 4. Founder approval 2026-10-21: "044 defaults" (every §13 default) and "blog ok" (Appendix A's ten labels); advisor fixes 1 to 5 of `docs/advice/2026-10-21-044-blog.md` applied. The spec is PR 312 and the design PR 319 (`docs/design-044-blog`); dispatch only after both are merged.
- **ACs owned:** AC-18; test T-18 and T-22's cover variants (`blog-post` and `blog-index` with a cover at 1440 and 390).
- Depends on TASK-322, TASK-323 and TASK-299 (the photo upload route, provenance and attach).
- **Review class: review-only** (presentation); the reviewer may call the breaker and that binds.
- Only a `media_asset` with `review_state = 'approved'` and `depicts` in (`context`, `brand`) attaches; alt text per revision, non-empty and not a file name, in the hash. On the post the cover is the only `priority` image with a preload, at most 200 KB above the fold on the mobile profile; on the index a lazy thumbnail. A post without a cover renders no image block and no `image` in `BlogPosting`.
- **Blocked on a founder copy slot.** Spec 006's visible note (`media.provenance.aiExample`, "Example arrangement · our florist hand-makes each one") describes a bouquet, so it cannot caption an AI cover of a place. The founder supplies the final text of the note for such a cover; the task adds one new key, shipped `reviewed: false`, and the founder records approval (copy headroom is zero). Unblocking: set the row `todo` once the text is recorded in `docs/decisions-log.md`. A non-AI cover needs no new text.

## Read

- `specs/044-blog.md`: `## 0. Index`, then §2.9, §5.3, §9 AC-18, §10 T-18, §13 Q10
- `specs/006-seed-catalogue-import-imagery-pipeline.md` (AC-17, the provenance note), `specs/012b-cms.md` §2.7
- `docs/codebase-map.md`; `src/modules/ui` `MediaAsset`, the post template from TASK-322

## Carry-forwards

One dated bullet per `/review`, newest last.


- **From `/plan-tasks` (orchestrator, 2026-10-21):** the seed needs one approved `context` or `brand` asset for the with-cover fixture; add it to the seed fixtures here if TASK-321 did not, never in production.
- **From TASK-324 (implementer, 2026-12-09), open:**
  1. **Seed cover fixture not added.** The seed writes no `media_asset` row today, and the only committed brand ladders are `home-hero` (served from the site origin under its own id, so a cover row under a new id would point the R2 loader at objects that may not exist) and the 384 px occasion tiles. A fixture cover needs one uploaded `context` photo derived by `media.derive_variants`. It has no consumer until a CI build reads a database (TASK-322's browser-halves escalation), so it moves there.
  2. **Admin cover picker not built: no board.** `admin-blog-edit` draws the cover field's empty state only ("No cover", "Attach a photo" to `/admin/media?attach=blog`); the attached state (thumbnail, alt text input, remove) and the media library's attach mode are not drawn. The server side is done: the form already posts `coverMediaId` and `coverAlt`, the hash covers both, and `blog/cover-asset` and `blog/cover-alt` refuse at save, approval and publish. Needs a designer pass, then a row.
  3. **Index AI-note state not on the board.** §14 A-orchestrator-2026-12-09e ruling 5 asks the designer to add the index thumbnail with its note to `blog-index` before TASK-324 merges. Built with the post's `.prov` treatment under the thumbnail, no new layout; the board state is still missing.
  4. **Browser halves** of T-18 (one preload, 200 KB above the fold on the mobile profile, Lighthouse) and T-22/T-24 (cover baselines at 1440 and 390, the JavaScript-off check) need a build that reads a database, as TASK-322's escalation says.
  5. **`tests/unit/i18n-messages-schema.test.ts` is red on main** (not this diff): `AWAITING_FOUNDER_REVIEW` still lists the two TASK-406 keys and lacks TASK-555's `confirmation.postPurchase.*`, `footer.link.account`, `nav.account.link`.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: cover read (public and preview), view model, rules, figure and thumbnail with the AI note, copy key recorded, unit and integration tests green on scratch PG16; PR 709. Next: build, ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 709. A cover is an approved, public `context` or `brand` `media_asset` with variants: the public read and the admin preview read return its source and ladder (`COVER_ASSET_SQL`, parsed by `BlogCoverAssetSchema`), and `blogCoverView()` renders it only where spec 006's resolver would (alt not empty, not a file name). The post shows it as the page's one `priority` image with its preload, 16:9 (new `Photo` ratio `wide`, the system's lead slot), full bleed on the phone; the index as a lazy thumbnail. A cover with `source = 'ai'` carries `media.provenance.aiIllustration` ("Picture made with AI, not a photograph.") as its `<figcaption>`, chosen by source, never by depicts; `BlogPosting.image` is the rendered cover's URL. Hard rules `blog/cover-asset` and `blog/cover-alt` refuse at save, approval and publish. Copy: one public key (en recorded as delegated approval in `seed/data/attestations.json` by `record-approval-324.py`, de and pl drafts unreviewed) and two admin keys (`admin.blog.rule.coverAsset`, `admin.blog.rule.coverAlt`). Tests: unit `blog-cover.test.tsx` (27) and two cases in `blog-rules.test.ts`; integration `blog-cover.test.ts` (5). Carry-forwards above (seed fixture, admin picker board, index note board state, browser halves).
