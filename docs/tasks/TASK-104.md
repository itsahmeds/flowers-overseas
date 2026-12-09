# TASK-104 — Cutover, runbook and compliance: `docs/runbooks/railway-cloudflare-setup.md` superseding `vercel-setup.md`, rollback runbook section, RoPA row 2 (Railway + Cloudflare with the §8 categories, basis, retention, transfer text), `docs/compliance/dpa-railway.md` + `dpa-cloudflare.md` filed **before** cutover, production apex/`www` pointed at the Railway production service (§12 step 6 — `noindex` stays; the indexing flip is TASK-096 and is never bundled here), §12 exit-signal checklist; Vercel unlink deferred to the exit signal (§13 Q5)

Row: `TASKS.md` → TASK-104. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-104`; keep it current by editing this file, not the row.

## Binding

Spec 040 AC-33 (RoPA row 2 with the §8 categories, basis, retention and transfer text; both DPA
records filed **before** the production cutover), §12 steps 6 and 7 (cutover with `noindex` kept;
Vercel unlinked only at the exit signal, §13 Q5), the §12 exit-signal checklist, and T-33 (a docs
test). AC-43: the domain points only at a production `web` whose trigger is `release`, with
`pnpm railway:check` exiting 0 before the DNS change.

## Read

- `specs/040-hosting-railway-cloudflare.md` `## 0. Index`, then §8, §9 AC-33, §10 T-33, §11, §12
- `docs/runbooks/railway-cloudflare-setup.md`, `docs/runbooks/vercel-setup.md`, `docs/runbooks/rollback.md`
- `docs/compliance/ropa.md` (row 2 and "DPAs still to be filed")

## Carry-forwards

- **Spec 040 §14 A3 AC-43 (2026-09-28):** the cutover points the domain only at a production `web` whose trigger is `release`, and `pnpm railway:check` exits 0 before the DNS change.

- **From `/review 82` (2026-09-18, TASK-135):** the Vercel check has failed on every PR for days and was briefed to reviewers as "not a finding" — which is how a build-breaking `ENOENT` that froze the demo URL sat in a red check nobody read. At the spec 040 §12 exit signal, **unlink Vercel** rather than leaving a permanently-red check that trains everyone to ignore it; if the cold fallback is kept instead, give it a dummy env store so red means red and make the deployment gate distinguish "no env" from "build failed". Either way, no reviewer is briefed to ignore a deployment check again.
One dated bullet per `/review`, newest last.

- **From `/review 80` (2026-09-18, TASK-098):** at the Vercel unlink (spec 040 §13 Q5) delete `VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA` and their two `NEXT_PUBLIC_` mirrors from the Railway contract so declared == required == 24 and the platform-injected special case disappears.
- **From `/break 104` round 3 (2026-09-28):** once production `web` exists with its trigger on `release`, paste the exit-0 output of `pnpm railway:check` into this brief's `## Result`. Spec 040 T-44 moved that proof here from TASK-157.

- **From `/review 115` (2026-09-29):** T-43, the rollback rehearsal with the founder (spec 040 AC-39), is owed once production `web` exists: after this task creates `web` on `release`, the founder does step 1 as a dashboard redeploy (image redeploy under five minutes) and runs `pnpm release:rollback` from their own terminal; `release:status` clean; production `commit` = `release`. Record it in `TASKS.md`.
- **From `/review` round 1 and round 2 of PR 210 (2026-10-14), for spec 040.** The runtime `DATABASE_URL` login must not be a member of `app_owner`. `0001` grants the migration login both `app_web` and `app_owner`, so with a login that holds both, `SET ROLE app_owner` works from `app_web` and a SQL injection becomes `RESET ROLE`; T-18 passes only under an `app_web`-only login. Create the Railway runtime login with `app_web` alone, and have `pnpm railway:check` or the runbook say so. If this task does not create that login, the task that does carries this clause.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

- 2026-12-10: probed production from outside (apex served by Railway production through
  Cloudflare, `www` 301 at the edge, `noindex` on, `release` = production commit); DPA records,
  RoPA row 2 and T-33 committed (PR 748).
- 2026-12-10: runbook completed (live state, production, R2 buckets, health and uptime, cutover
  checklist, exit signal, rollback R1 to R4); `vercel-setup.md` marked superseded.

## Result

**Partial by design: everything that needs no founder action is done; the rest is the founder's
list below.** PR [#748](https://github.com/itsahmeds/flowers-overseas/pull/748).

- **Runbook** `docs/runbooks/railway-cloudflare-setup.md` now supersedes `vercel-setup.md` and
  adds: what is live today (read with `curl`/`dig` on 2026-12-10), the production `web` on
  `release` with `release:promote`, the three R2 buckets incl. `R2_PRIVATE_BUCKET`, the health
  endpoint and uptime monitor, the cutover checklist, the exit-signal table with the Vercel unlink,
  and a rollback section with four exact routes (R1 image, R2 `release`, R3 proxy off, R4 Vercel).
- **Compliance**: RoPA row 2 rewritten to spec 040 §8 (Railway deployment id and `cf-ray`;
  compute only in `europe-west4`; US transfer under SCCs and/or DPF; no DLS, no personal data in
  cache; DPAs stated as not filed); `docs/compliance/dpa-railway.md` and `dpa-cloudflare.md`
  record what to accept and where, read from the providers' published DPA pages, and say plainly
  they are **not filed**; the counterparty question is on the lawyer list (clause 7d).
- **Tests**: unit 1 file, 16 tests (`tests/unit/hosting-compliance-docs.test.ts`, T-33); touched
  neighbours `legal-pages`, `company-identity`, `cookies-config` green (114 tests). Seven
  mutations (row 2 category, basis, Filed without PDF, missing DPA file, `noindex` line, R3
  heading, Vercel banner) each turned the file red.
- **Found, not caused here**: the DNS cutover already happened before the DPAs were filed, against
  spec 040 §8. Recorded in the runbook, the RoPA and both DPA records rather than glossed.
- **No build** run: docs and one docs test only.

**Founder steps left** (runbook "Cutover checklist" and "Exit signal"):
1. File both DPAs (Railway by DocuSign once the lawyer names the customer; Cloudflare in its
   dashboard), save the PDFs, flip the two Status lines.
2. Paste `pnpm railway:check` output here (AC-43, T-44): exit 0, or exit 1 with only the TASK-103
   `EXPECTED RED` line.
3. Confirm production `DATABASE_URL` uses an `app_web`-only login.
4. Create `flowersoverseas-private` if missing, give the R2 token access, set `R2_PRIVATE_BUCKET` on
   staging and production (releases PR 730).
5. Confirm the C1 cache rule and no leftover GoDaddy record; send `pnpm cloudflare:check` output,
   then the orchestrator flips `cutover.state` to `done` in a new row.
6. Create the uptime monitor (AC-31) and record it here.
7. Rollback rehearsal T-43 (R1 then R2), recorded in `TASKS.md`.
8. Exit signal X1 to X5, then the Vercel unlink and its code row (delete the four `VERCEL_*` keys).

`noindex` stays; lifting it is TASK-096.
