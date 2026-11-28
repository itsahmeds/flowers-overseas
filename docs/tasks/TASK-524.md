# TASK-524 — Uploaded photos on the public site

Row: `TASKS.md` → TASK-524. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-524`; keep it current by editing this file, not the row.

## Binding

Spec 012b (photos, publishing) and TASK-299/301 results: approved photos uploaded in admin must reach the public shop. The catalogue's media provider selects approved uploaded media and their variants (R2) when the database source is on (`DATABASE_BUILD_URL` set), else the seed media file, so a clean-env build with no database still passes. Only attested photos render; schema `image` equals the visible image; alt text comes from the editor; no PII or EXIF reaches the public bytes.

## Read

- `docs/tasks/TASK-299.md`, `docs/tasks/TASK-301.md` (results)
- `specs/012b-cms.md` `## 0. Index` and the photo and publishing sections
- `docs/codebase-map.md`

## Carry-forwards

_None recorded._

## Escalations

_None recorded._

## Progress

- 2026-11-28 implementer: branch `task/TASK-524-public-photos` from main `6e6bd5d59`; row `in_progress`. Media provider seam (`mediaProviderFor()`, static and `db/media.ts`), `catalogPhotos()` threaded through `photoFor()`/`galleryFor()`, schema `image` from the gallery. No migration. Next: derive-job invalidation, tests.

## Result

_Not started._
