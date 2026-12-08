# TASK-455 — Spec 046 admin feeds pages and the e2e parity test: `/admin/feeds` and `/admin/feeds/[feedKey]` (URLs, gates, served and preview counts, exclusions, last runs), `feeds.view`, `admin.feeds.*` keys, runbook `google-merchant-center.md`

Row: `TASKS.md` → TASK-455. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-455`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 046 approved by the founder 2026-10-24 ("specs ok", every open-question default: destination-country targeting only, native-currency locales only, real photographs only, default size only, public feed URL).
- **Blocked on design.** Spec 046 §5.3 asks for `admin-feeds` and `admin-feed-detail` artboards (1440 and 390, v2 admin system, `[internal]` block) and none are in `docs/design/` yet. Run `/design 046`, merge it, then set this row `todo`.
- **Owns** AC-18, AC-22, AC-23.
- **Pages** `/admin/feeds` and `/admin/feeds/[feedKey]` (§5.3), `requirePermission('feeds.view')` first (admin, content, ops; finance 403), read-only, server components, the preview label on every view, the feed URL with a copy control, gate states, served and preview counts, exclusions in plain words, the last 14 runs. Keys only under `admin.feeds` in `messages/admin/en.json`.
- **E2e parity (AC-18):** visits every item `link` of the e2e preview feed and asserts canonical and visible price; fails when the preview is empty.
- **Runbook** `docs/runbooks/google-merchant-center.md`: the founder's account steps (§12 1 to 9), gates G1 to G5, the weekly disapproval check, rollback. Founder only signs in to Merchant Center; no Google key is created.
- **Checks: self-review only (founder 2026-10-22 and 2026-11-02).** No reviewer, breaker or advisor agent runs and no mutation proof is asked for. The PR description carries `## Self-review`: every owned AC id with the file:line and the test that covers it, and the pasted `pnpm gates:cheap` block. Anything left unfixed goes under Carry-forwards here.
- **House rules.** Migrations are named `NNNN_...` here and numbered after the last merged one when the task starts, each with its `.down.sql`; database work only on a throwaway local Postgres 16. Money is integer minor units beside an ISO currency. New message keys `reviewed: false`, no em dash anywhere. Countries are data; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). No PII in logs, URLs or analytics.

## Read

- `specs/046-google-merchant-feed.md`: `## 0. Index` first, then §2, §5, §5.3, §12 (founder steps, gates)
- `src/app/admin/(signed-in)/`, `src/modules/admin/permissions.ts`
- `docs/codebase-map.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-01, AC-18 cannot pass yet (to the orchestrator; `open`).** On a migrated, seeded
  insert-only database (the e2e job's own steps, run locally on Postgres 16) `previewGoogleFeed('pl-pl')`
  returns 0 items and 84 exclusions, every one `not_indexable`: no product page is indexable in any
  environment, because `PHASE_0_REVIEWED_COPY` is the constant `false`
  (`src/modules/catalog/read.ts:529`), and flipping it alone locally still left all 84
  `not_indexable` (a second term, most likely the `pl` catalogue's unreviewed share in
  `isLocaleIndexable`, also holds). Every seed photo is also `source = 'ai'`, so `no_real_photo`
  would follow. The parity test is therefore written (`tests/e2e/merchant-feed-parity.spec.ts`)
  but **not wired into CI**: wired, it fails by design on every pull request (it must fail on an
  empty preview). It also means the production feed and gate G4 stay empty until reviewed copy is
  data. Question: which task makes product indexability data (replaces `PHASE_0_REVIEWED_COPY`), and
  should the e2e seed then give one product a `photo` primary (T-18's fixture)? When it lands, add
  to the "Migrate and seed the checkout database" step of `e2e-shard` in `.github/workflows/ci.yml`:

  ```bash
  uid=$(cat /proc/sys/kernel/random/uuid)
  token="admin.$(openssl rand -hex 32)"
  echo "::add-mask::$token"
  PGPASSWORD=postgres psql -h localhost -U postgres -d fo_e2e -v ON_ERROR_STOP=1 -c "
    INSERT INTO users (id, email) VALUES ('$uid', 'feeds-e2e@example.test');
    INSERT INTO admin_profile (user_id, display_name) VALUES ('$uid', 'Feeds e2e');
    INSERT INTO user_role (user_id, role) VALUES ('$uid', 'admin');
    INSERT INTO sessions (session_token, user_id, expires) VALUES ('$token', '$uid', now() + interval '2 hours');"
  echo "ADMIN_E2E_SESSION_TOKEN=$token" >> "$GITHUB_ENV"
  ```

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: started on `task/TASK-455-feeds-admin`; boards `admin-feeds-*` and `admin-feed-detail-*` merged in PR 587, so the row moved from `blocked` to `in_progress`.
- 2026-12-01: both pages, `feeds.view`, the nav entry (`admin.feeds.navLabel`), `admin.feeds.*` keys, `CopyField`, `formatLanguageName`; unit test `tests/unit/admin-feeds.test.tsx` (29 green).
- 2026-12-01: runbook extended (setup, G1 to G5, weekly check, rollback, log); parity e2e written; AC-18 escalated (empty preview by construction, see Escalations).

## Result

PR https://github.com/itsahmeds/flowers-overseas/pull/590. `/admin/feeds` and
`/admin/feeds/[feedKey]` (server components, `requireAdminPage('feeds.view')` first; admin, content,
ops; finance 403), drawn from the boards: the indexing banner, per-row gate chips with the Flags link
for `flags.toggle`, served and preview counts (Preview chip on every preview count, the head, the
banner, the tile and the items caption), exclusions in plain words with codes, the last 14 runs with
failed-run mismatches on blush rows and error codes, a Copy island with a polite status, 390 card
layouts. Reads in `src/modules/admin/feeds.ts` (runs parsed with Zod, `FeedMismatchSchema`) and
`adminGoogleFeed()` in `src/lib/merchant-feed.ts`. Keys only under `admin.feeds` (navLabel included).
Tests: unit 29 (`tests/unit/admin-feeds.test.tsx`), plus the pinned lists in
`admin-permissions.test.ts` and `i18n-barrel.test.ts`; e2e `merchant-feed-parity.spec.ts` written,
not wired (AC-18 escalated above). Runbook `docs/runbooks/google-merchant-center.md` completed. One
clean-env build ran in the build slot (a new route needed compiling once). Handed on: AC-18's CI
wiring once product pages can be indexable; the a11y (axe) run of the two pages needs the same
signed-in, database-backed origin and is part of that wiring (T-23).
