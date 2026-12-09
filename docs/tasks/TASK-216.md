# TASK-216 — Spec 011 close-out: the staging end-to-end path, axe and keyboard runs, visual baselines, RoPA rows, the cookie register, `R2_PRIVATE_BUCKET` and `FLORIST_APPLICATIONS_NOTIFY_EMAIL` in `config/railway.json` and the env checks, `docs/runbooks/florists.md`, codebase map, README

Row: `TASKS.md` → TASK-216. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-216`; keep it current by editing this file, not the row.

## Binding

- `specs/011-for-florists-vendor-inbox.md` §12 task 8, the one gates task of spec 011. Owns **AC-34, AC-36, AC-37**; tests **T-34, T-36, T-37**.
- **Gates:** axe on the templates AC-34 lists at 390 and 1440 px; keyboard-only runs of the application and of accept → delivered with photo; visual baselines for those templates; on staging, AC-37's full path with the event types equal to the fixture sequence exactly.
- **Records:** the four RoPA rows of §8; the florist uses on spec 012's Resend processor row (ruling R10: TASK-223 owns the row; whichever of the two merges second extends the other's); the three florist cookies in `src/config/cookies.ts` (`pnpm cookies:check`); `R2_PRIVATE_BUCKET` and `FLORIST_APPLICATIONS_NOTIFY_EMAIL` in `config/railway.json` (TASK-215 and TASK-213 already declared them in `.env.example` and `src/lib/env.schema.ts`; AC-36 asserts all three files; `pnpm env:check`, `pnpm railway:check`); `docs/runbooks/florists.md` in the runbook index (demo members, a demo call including telling the florist that photos are deleted with the demo order after 30 days, applications, retention, the Cloudflare edge rate-limit rule as a founder action, moving the mount point in spec 026); `pnpm codebase:map --check`; README scripts.
- **Class:** not review-only (`CLAUDE.md` DoD §4): env and Railway declarations, compliance records and CI gates. `/review` and `/break` both run.

## Read

- `specs/011-for-florists-vendor-inbox.md`: `## 0. Index`; §8; §11; §12 (environments, keys, founder prerequisites); §9 AC-34, AC-36, AC-37; Appendix B.
- `specs/012-admin-v0.md` §8 item 2 (the Resend row).
- Baselines follow the merged spec 011 boards (`docs/design/audits/2026-10-05-specs-011-012.md`): `docs/design/wireframes/for-florists-*`, `docs/design/wireframes/for-florists-walkthrough-*`, `docs/design/wireframes/for-florists-apply-*`, `docs/design/wireframes/florist-sign-in-*`, `docs/design/wireframes/florist-inbox-*`.

## Carry-forwards

One dated bullet per `/review`, newest last.

- **2026-12-09, AC-37 (T-37), the staging end-to-end path: not run, owed.** Staging is behind
  main (stuck on PR 596, the founder's Railway step), so the path was not driven there. Once
  `https://staging.flowersoverseas.com/api/health` reports a commit at or after this PR's merge,
  run it by hand on a phone-sized browser:
  1. `pnpm florists:demo-member add --email <your address> --partner demo-pl-1 --language en`
     over staging's `DATABASE_URL_UNPOOLED`.
  2. Open `https://staging.flowersoverseas.com/vendor/sign-in`, request the link, open it, press
     Continue. The inbox opens.
  3. Press **Send a test order**; the order must appear under "Waiting for your answer" within
     5 seconds without a reload. Note its id from the URL when you open it
     (`/vendor/orders/<assignmentId>`).
  4. **Accept**, **Out for delivery**, **Delivered, add the photo**, choose a JPEG, **Send the
     photo**. The order page must show "Photo received" and the photo.
  5. Over the same database: `SELECT e.type FROM order_event e JOIN order_assignment a ON
     a.order_id = e.order_id WHERE a.id = '<assignmentId>' ORDER BY e.seq;` must return exactly
     these ten rows, in this order: `order.placed`, `order.authorised`, `order.routed`,
     `assignment.offered`, `assignment.accepted`, `order.captured`, `order.in_production`,
     `order.out_for_delivery`, `order.delivered`, `order.photo_uploaded` (the placement four of
     `tests/integration/admin-orders.test.ts` and the florist six of
     `tests/integration/florist-actions.test.ts`).
  6. `pnpm florists:demo-member remove --email <your address> --partner demo-pl-1`.
  An automated version needs a target with the capturing mailer (a PR environment) and a
  read-only connection for step 5; no suite of that shape exists yet.
- **2026-12-09, `pnpm railway:check --env staging` and `--env production` (AC-36, the live
  half): not run.** They need `RAILWAY_API_TOKEN`, `RAILWAY_PROJECT_ID` and
  `RAILWAY_ENVIRONMENT_ID` (the founder's). Expected: no missing key on either environment once
  `FLORIST_APPLICATIONS_NOTIFY_EMAIL` is set there; the declared contract is asserted offline by
  `tests/unit/florists-records.test.ts`.
- **2026-12-09, the Linux visual baselines** for `tests/visual/spec-011.spec.ts` are rendered by
  the `visual:baselines` label and committed from its artifact (`docs/runbooks/visual-baselines.md`
  §1.2); if they are not on the PR when it merges, the `visual` job is red until they are.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-09, AC-36's "`config/railway.json` declares" the two keys, to the orchestrator:
  `open` (not blocking).** `config/railway.json` is Railway's config-as-code file and has no
  variables section (its schema in `src/lib/railway.ts` is `build` and `deploy` only); its
  variable contract is `src/lib/railway.ts`, which `railway:check` enforces. There
  `FLORIST_APPLICATIONS_NOTIFY_EMAIL` is a contract key (required on every environment, from
  `ENV_KEYS`) and `R2_PRIVATE_BUCKET` is an allowed absent-means-off switch on `staging` and
  `production`, by TASK-082's design (it is read by `src/lib/storage-r2.ts`, not by
  `src/lib/env.schema.ts`, and is commented in `.env.example`). Spec 011 §12 calls it "required
  where the inbox runs"; making it required on `staging` would turn `railway:check` red until the
  founder creates the private bucket. Built as the code stands; asserted by
  `tests/unit/florists-records.test.ts`. Ruling wanted: keep it optional, or require it on
  `staging` once the bucket exists.
- **2026-12-09, the "demo photos are deleted after 30 days" line, to the founder: `open`.** Spec
  011 asks the runbook to tell florists on a demo call that their photos go with the demo order
  after 30 days. The `demo_order` retention row is still TASK-211's open escalation (`order_event`
  is append-only), so today a demo photo is deleted by the 2-year rule. The runbook says so and
  tells the founder not to promise 30 days; RoPA row 60 records the same.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: the inbox, order and photo pages' bodies are views (`InboxView`, `OrderView`,
  `PhotoView`) shared with the fixture route `/dev/components/spec-011/{surface}`; the axe,
  keyboard and visual suites (`tests/a11y/spec-011.spec.ts`, `tests/visual/spec-011.spec.ts`)
  run over the real public routes and those fixtures. Keyboard run found the photo field's focus
  ring invisible (sr-only input); the label now draws the system ring.
- 2026-12-09: RoPA rows 57 to 60 and row 42's alert half, `docs/runbooks/florists.md` indexed,
  `tests/unit/florists-records.test.ts` (T-36). Next: the slot build and a local a11y run, then
  ready and `ci:full`, and the `visual:baselines` label.
- 2026-12-09: slot build (clean env, staging) green; the local axe run found no `<main>` on the
  four public florist pages, so the site chrome's skip link pointed nowhere (the boards draw
  `<main id="main">`). Fixed in `FloristsLanding`, `FloristsWalkthrough`, `ApplyPage`, `SentPage`;
  the a11y suite now asserts it (red on the old build, green on the new).

## Result

[PR 719](https://github.com/itsahmeds/flowers-overseas/pull/719). **AC-34:** the inbox list, order
and photo pages' bodies became views (`src/app/vendor/InboxView.tsx`,
`orders/[assignmentId]/OrderView.tsx`, `photo/PhotoView.tsx`) shared with a fixture route,
`/dev/components/spec-011/{surface}` (six surfaces, `ENABLE_DEV_UI` only), because the preview has
no database; `tests/a11y/spec-011.spec.ts` (24 tests: axe zero serious or critical on 11 templates
at 390 and 1440 px, the main landmark on the four site pages, the two keyboard runs) and
`tests/visual/spec-011.spec.ts` (24 baselines, Linux set from the `visual:baselines` label). Two
defects found and fixed: the photo field's invisible focus ring, and the missing main landmark on
the four public pages. **AC-36:** RoPA rows 57 to 60 and row 42's application alert;
`docs/runbooks/florists.md`, indexed; `tests/unit/florists-records.test.ts` (8 tests);
`cookies:check`, `env:check`, `codebase:map --check` green; `tests/unit/florist-surface.test.ts`'s
cookie-reader list gained `src/config/cookies.ts` (red on main). Local slot run: the clean-env
staging build, then `next start` with `.env.example`: a11y 24/24 passed, visual 24/24 rendered
(darwin, not committed). **AC-37** and the live `railway:check` are carry-forwards above; two
escalations are open above. No new copy keys.
