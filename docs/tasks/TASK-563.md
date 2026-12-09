# TASK-563 — Admin blog editor cover picker: the visible cover field drawn in `docs/design/wireframes/admin-blog-edit-*.dc.html` (PR 717): choose an approved `context` or `brand` photo, its alt text field, and the two rule messages in their error states; PR 709 built the rules behind two hidden inputs only

Row: `TASKS.md` → TASK-563. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-563`; keep it current by editing this file, not the row.

## Binding

Build the admin blog editor's cover field exactly as `docs/design/wireframes/admin-blog-edit-desktop.dc.html` and `-mobile` draw it (PR 717's new band): pick an approved `context` or `brand` media asset with variants, edit its alt text, and show `admin.blog.rule.coverAsset` and `admin.blog.rule.coverAlt` in their error states. Reuse the rules PR 709 built (read `gh pr diff 709`); replace the two hidden inputs. Field labels are spec 044 §7's slots. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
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

- 2026-12-09: cover field (`cover-field.tsx`), its words (`blogCoverField` in `view.tsx`), the
  admin reads `blogCoverFacts`/`blogCoverChoices`, the picker at `/admin/media?attach=blog`
  (`cover-picker.tsx`), Remove via `coverRemove`, 21 new `admin.blog` keys; unit test green.
  Next: gates, integration run on a scratch Postgres, PR.
- 2026-12-09: rebased on main, query keys registered in `url-pii.test.ts`, cheap gates green,
  integration green on a scratch PG16 (7/7); PR 723 ready with `ci:full`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 723. The two hidden inputs are gone: the editor draws the cover field of the board's
"Cover field" band (`src/app/admin/(signed-in)/blog/cover-field.tsx`): "No cover" and "Attach a
photo" when empty; filled, the 3∶2 thumbnail (a square at 390) of the stored original with the
alt text as its alt, the review, depicts and source chips, "media 4c1e…9a07", the AI hint only
for an eligible `ai` cover, "Choose another photo", "Remove the cover", and the alt text box;
`blog/cover-asset` and `blog/cover-alt` (PR 709's rules and words) sit under their own field.
The words are `blogCoverField` in `view.tsx`; the reads are `blogCoverFacts` and
`blogCoverChoices` in `src/modules/content/blog/db/admin.ts`; the picker is
`/admin/media?attach=blog&post=<id>` (`cover-picker.tsx`), each card returning to the editor
with `?cover=<id>`. Tests: unit `tests/unit/blog-cover-field.test.tsx` (14), integration 2 new
in `tests/integration/blog-cover.test.ts` (7/7 on a scratch PG16), `url-pii.test.ts` entries
for `attach`, `cover`, `upload`. 21 new `admin.blog.*` keys (`field.coverMediaId`,
`field.coverAlt`, `cover.*`). No migration.

Carry-forwards:
- **The picker has no board.** `admin-blog-edit-*` links to `/admin/media?attach=blog` but no
  artboard draws that state; it is built minimally from the cover field's own thumbnail and
  chips, a title, an intro line and a back link. The designer should draw it.
- **Going to the picker leaves the editor unsaved**: typed, unsaved text is lost (the board draws
  a plain link). A later task could save before picking.
- **Remove the cover posts `coverRemove=yes`**, not the board's `name="coverMediaId" value=""`:
  `FormFieldsSchema` keeps a key's first value, so the board's button would keep the cover.
  Same look.
- **Alt text field notes**: `AdminField` draws the error above the hint (the system's order); the
  band draws the hint first.
- **The admin thumbnail reads the stored original** (`/admin/api/media/[id]/original`, as the
  media review page does), not a derived variant.
- **Main red, not this diff**: `tests/unit/zod-boundaries.test.ts` "every raw input…" fails on
  main at `src/app/[locale]/(checkout)/checkout/done/page.tsx:56` (`accountNudgeSentFrom`).
