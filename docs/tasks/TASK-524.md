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

- **2026-11-28 (implementer):** (1) **Surfaces that resolve without awaiting the catalogue** read the manifest last installed in their process: checkout and confirmation thumbnails (`src/app/[locale]/(checkout)/_views/`), the basket line (`line-display.ts`), the florist portal, the mega menu, and search's `hasCardPhoto()`. Right after a server boots, before any catalogue page has rendered, they show the seed photos. Cards, the PDP gallery and schema `image` always await `catalogPhotos()`. Fix in a later task by awaiting it in those views, or by priming at boot the way `primeCountryRegistry()` does. (2) **Alt text is shown as the editor saved it.** Saving alt un-reviews that locale's product copy (TASK-299), but the shop does not gate alt on that review, and it does not gate product copy on it either. (3) `tests/unit/ui-barrel.test.ts` and `tests/unit/home-round2.test.tsx` (one case each) are red on main `7a264126e` without this change; left as found.

## Escalations

_None recorded._

## Progress

- 2026-11-28 implementer: branch `task/TASK-524-public-photos` from main `6e6bd5d59`; row `in_progress`. Media provider seam (`mediaProviderFor()`, static and `db/media.ts`), `catalogPhotos()` threaded through `photoFor()`/`galleryFor()`, schema `image` from the gallery. No migration. Next: derive-job invalidation, tests.
- 2026-11-28 implementer: derive-job invalidation, unit (16) and integration (5) tests, barrel list, `pdp-live.json` with `image`, map regenerated; rebased on `7a264126e`; row `in_review`. Next: clean-env build in the slot, `gh pr ready`.

## Result

PR [#553](https://github.com/itsahmeds/flowers-overseas/pull/553). No migration. The catalogue gets a media provider seam (`MediaProvider`, `mediaProviderFor()` in `providers.ts`). It reads the seed media file (`staticMediaProvider`) unless `catalogSourceFor()` names the database (a database environment with the build login), so the clean-env build renders exactly the committed photos. With the database on, `dbMediaProvider` (`db/media.ts`) runs one query per request. It reads attached product photos that are `approved` (only `attest()` sets that), `public`, and have at least one variant, along with their variants and their alt text per locale. `withUploadedPhotos()` (`uploaded-photos.ts`) then puts a product's uploads in place of its seed photos. `catalogPhotos()` (`photos.ts`) installs that manifest as the one in force (now a `globalThis` slot, so every bundle reads the same copy). `photoFor()` and `galleryFor()` take it as a parameter, so the card, the related row, the home cards, "our order", the PDP gallery, `MediaAsset` and the loader all read one source. Product JSON-LD gains `image`: the `src` the gallery renders, through the same `resolveMedia()` call (`galleryImageSources()`). Public bytes: uploads are re-encoded without metadata at upload (TASK-299), and variants are derived from that clean original. `media.derive_variants` now invalidates the photo's products once it writes variants (`derivedPhotoTags()`). Tests: unit `catalog-uploaded-photos` (14), `media-derive-invalidate` (2), and integration `catalog-media-provider` (5, on PG16). Updated: `catalog-barrel` (the new files), `catalog-empty-hubs` (the new `photoFor` parameter), and the `pdp-live.json` fixture (now with `image`).
