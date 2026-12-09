# TASK-568 — Admin blog cover follow-ups and one main red: opening the photo picker leaves the editor and loses unsaved text; the alt text error shows above its hint, the reverse of the board; the admin thumbnail loads the full-size original; and `tests/unit/zod-boundaries.test.ts` fails on `checkout/done/page.tsx:56` (TASK-556)

Row: `TASKS.md` → TASK-568. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-568`; keep it current by editing this file, not the row.

## Binding

Fix four things, each with a test red before the fix: (1) choosing a cover must not lose the editor's unsaved fields (save a draft first, or keep the state across the picker round trip); (2) the alt text field shows hint then error, as `docs/design/wireframes/admin-blog-edit-*.dc.html` draws it; (3) the admin cover thumbnail uses a small variant, not the original; (4) `tests/unit/zod-boundaries.test.ts` passes: parse the input at `src/app/[locale]/(checkout)/checkout/done/page.tsx:56` with Zod (TASK-556 added it). No copy changes. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From the implementer (2026-12-09), for a later task:** (a) the picker's "Back" link is the shared `AdminBackLink`, a plain `<a>`, so going back *without* choosing a photo is a full page load and the unsaved text is not restored (choosing a photo is a client-side `Link` and is); (b) with JavaScript off the picker links are plain navigations and the text is lost, as before; (c) the round trip has no Playwright test yet (unit only: stash, take once, revision check, restore, both links wired); (d) `tests/unit/admin-scans.test.ts` is red on main, unrelated to this diff: `src/config/cookies.ts` names `/admin` and `fo-admin` in literals (last touched by TASK-556, PR 697); (e) the cover picker at `/admin/media?attach=blog` still has no board of its own (the designer's note from the row).

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: (4) nudge query parsed with zod, (3) `/admin/api/media/[id]/thumb`, (2) alt hint above error, (1) page-memory stash across the picker; each red first, pushed. Next: none.

## Result

PR https://github.com/itsahmeds/flowers-overseas/pull/733. (1) "Attach a photo" and "Choose another photo" are now client-side `Link`s that stash the form's typed fields in page memory (`src/app/admin/(signed-in)/blog/cover-draft.ts`; no Web Storage, no cookie); the editor takes the stash once on mount, only at the same revision (`expectedUpdatedAt`), and writes it back; the post id, revision and chosen cover always come from the server. (2) The alt text field renders hint, then error, as the board draws it. (3) The cover field and the picker cards load `/admin/api/media/[id]/thumb`, a WebP whose shortest side is 336 px (`adminThumbnail`, never enlarged; same `media.review` guard and headers as `/original`). (4) `accountNudgeSentFrom` parses with `AccountNudgeQuerySchema.safeParse` and is a listed parser in `tests/unit/zod-boundaries.test.ts`. Tests, unit only: `tests/unit/blog-cover-draft.test.ts` (6, new), `blog-cover-field.test.tsx` (+1, thumb URLs changed), `admin-media-upload.test.ts` (+2), `catalogue-cms-permissions.test.ts` (thumb route bound to `media.review` for every role), `zod-boundaries.test.ts` (green again). No copy keys added or changed. No build was run locally. Carry-forwards above.
