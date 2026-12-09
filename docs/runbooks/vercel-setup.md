# Runbook — Vercel project setup (spec 001 AC-29, TASK-007)

> **Superseded** by `docs/runbooks/railway-cloudflare-setup.md` (spec 040, ADR-0018, TASK-104). Production runs on Railway behind Cloudflare and Vercel serves no traffic. The Vercel project stays linked only as the cold fallback until spec 040 §12's exit signal, when it is unlinked (§13 Q5; the checklist is the Railway runbook's "Exit signal and the Vercel unlink"). Set no variable in Vercel and follow none of the steps below for production.

> **The `preview` CI job no longer depends on any of this (2026-09-21, TASK-137).** It builds the
> app on the GitHub runner from the committed `.env.example` placeholders, serves it, gates on
> `/api/health` 200 and hands that origin to `e2e`, `visual` and `a11y`. Until then the three
> suites were `needs: preview` on the Vercel preview, whose `/api/health` answers 500 because
> this project is the cold fallback with an empty environment store — so **no Playwright suite
> had ever run in CI** (PRs 84, 85, 87). The steps below still describe how to make the AC-29
> evidence real; the `preview` job's last step probes whatever Vercel deployed for Deployment
> Protection, `fra1` and `noindex`, reports it in the step summary, and does not fail the job
> when the secret or the deployment is absent. The `Vercel` check itself still sits on every pull
> request and still means what it says.


**Owner:** founder (account-level actions; the repository half is merged with TASK-007).
**When:** once, before the `preview` CI job can pass on any PR.
**Time:** ~20 minutes.
**Outcome:** the GitHub repo `flowers-overseas` deploys production from `main` (preview
deployments are turned off since 2026-10-03, decisions log: the Hobby plan's daily build limit), and functions run in `fra1`. While previews were on, they required authentication and CI
could bypass it with a secret; the steps below that set this up stay for the day previews return. After step 7, re-run CI on the open TASK-007 PR: the `preview` job
turns green and the reviewer records T-30.

Facts this runbook assumes (spec 001 §5 "Hosting", §13 Q1/Q9, ADR-0012):

| Thing | Value |
| --- | --- |
| Vercel scope (team/account slug) | `ahmedsheikh2654-6252s-projects` |
| Vercel project name | `flowers-overseas` |
| GitHub repo | private `flowers-overseas` under the founder's personal account |
| Production branch | `main` |
| Function region | `fra1` (committed in `vercel.json`; do not set it in the dashboard) |
| Node version | 24 (matches `.node-version` / `engines.node`) |
| Preview protection | Vercel Authentication (Q9) |
| Plan | Hobby (as set up 2026-09-07). Vercel Authentication on previews **is** available on Hobby; Password Protection is not — see step 8 |

Prerequisites: `vercel` CLI (`pnpm dlx vercel@latest --version`), logged in (`vercel login`),
`gh` authenticated with access to the repo, a clean checkout of `main`.

---

## 1. Link the repository to the Vercel project

From the repository root:

```bash
vercel link --yes --project flowers-overseas --scope ahmedsheikh2654-6252s-projects
```

Creates the project if it does not exist and writes `.vercel/` (git-ignored, AC-32). Verify:

```bash
vercel project ls --scope ahmedsheikh2654-6252s-projects
```

The framework preset and the `fra1` region come from the committed `vercel.json`
(`framework: nextjs`, `regions: ["fra1"]`) — nothing to click.

## 2. Connect the Git integration

```bash
vercel git connect --scope ahmedsheikh2654-6252s-projects
```

Confirm the detected GitHub remote. Then in the dashboard
(Project → Settings → Git), check:

- **Production Branch** = `main`.
- **Preview Deployments**: enabled for all branches (default) — the `preview` CI job's evidence
  step looks for the GitHub Deployment that this integration creates for the PR head SHA (a
  30-second look since TASK-137, not a 15-minute wait, and an absence is recorded rather than
  failed).
- Deploy hooks: none needed.

## 3. Build and runtime settings

Project → Settings → Build & Deployment:

- **Framework Preset**: Next.js (already implied by `vercel.json`).
- **Node.js Version**: **24** — must match `.node-version`; a mismatch is the most common cause of
  a preview that builds locally and fails on Vercel.
- **Install Command**: leave the default (Vercel detects pnpm from `packageManager`).
- **Automatically expose System Environment Variables**: **on**. This is what supplies `VERCEL_ENV`
  and `VERCEL_GIT_COMMIT_SHA` (read by `src/lib/env.schema.ts` and by the Sentry release) *and*
  their framework-prefixed mirrors `NEXT_PUBLIC_VERCEL_ENV` and
  `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA`, which are the only way the browser bundle can know the
  release. All four stay blank in `.env.example` and must **not** be created by hand in step 6.

## 4. Deployment Protection on previews (Q9)

Project → Settings → Deployment Protection:

- **Vercel Authentication**: **Standard Protection** (all preview deployments; production stays
  public). This is available on the Hobby plan and satisfies Q9's default for previews.
- What a protected preview actually answers: **not** `401`/`403` to a plain request. Vercel
  Authentication replies **`HTTP 302` with `location: https://vercel.com/sso-api?url=…`** and a
  `_vercel_sso_nonce` cookie (a browser follows it to the Vercel login screen). AC-29 and the
  `preview` CI job therefore accept 401, 403, **or** a redirect whose location is
  `https://vercel.com/sso-api…`; a `200`, or a redirect to anywhere else, fails.
- **Password Protection**: not available on Hobby, and not configured in 001 anyway. Q9's shared
  password is for a `staging` environment that does not exist yet (no `staging` branch in 001); add
  it in the spec that introduces florist-facing staging — that is the point at which the plan may
  have to move to Pro.

## 5. Protection Bypass for Automation + GitHub secret

Same settings page → **Protection Bypass for Automation** → generate the secret and copy it.
Then, from the repository root (never paste the value into a shell history-visible command or a
workflow file):

```bash
# reads the value from a prompt, not from argv
gh secret set VERCEL_AUTOMATION_BYPASS_SECRET
```

CI sends it as the `x-vercel-protection-bypass` header (see the `preview` job in
`.github/workflows/ci.yml`). It is also the secret Playwright and Lighthouse will use from
TASK-008 onwards.

## 6. Environment variables for `preview` and `production`

The key set is exactly the keys of `.env.example`; `pnpm env:check` guarantees the file and the zod
schema agree (spec 001 AC-11, spec 002 AC-1). **Since spec 002 (TASK-013) the committed placeholders
are refused in every deployed environment and there is no escape hatch** — the key that used to
suspend the rule is deleted from the schema, so every key below must carry a real value in both
`preview` and `production`:

| Key | Where the real value comes from |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | the environment's own origin, `https://…` |
| `DATABASE_URL` | Neon → project `old-moon-05172629` (Frankfurt) → connection string, **pooled** |
| `DATABASE_URL_UNPOOLED` | the same dialog, **direct** connection string |
| `INTERNAL_CRON_SECRET` | generate: `openssl rand -hex 32` |
| `R2_ACCOUNT_ID`, `R2_S3_ENDPOINT` | Cloudflare → R2 → account details (the endpoint carries the id) |
| `R2_BUCKET`, `R2_BACKUPS_BUCKET` | `flowersoverseas-media`, `flowersoverseas-backups` |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | the scoped `flowersoverseas-app` R2 API token (shown once) |
| `R2_PUBLIC_BASE_URL` | R2 → the media bucket → Public access (the `pub-….r2.dev` URL until a CDN hostname exists) |
| `NEON_API_KEY`, `NEON_PROJECT_ID`, `NEON_BRANCH` | optional; the usage probe degrades to one `info` line without them |
| `SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `NEXT_PUBLIC_SENTRY_DSN` | optional; blank ⇒ Sentry is a no-op |
| `LOG_LEVEL`, `CSP_REPORT_ONLY` | as in `.env.example` |
| `ENABLE_PSEUDO_LOCALES`, `ENABLE_DEV_UI` | `true` on `preview` only; the schema refuses `true` in production |

Add each value on stdin so nothing is echoed or stored in shell history:

```bash
# one key at a time; repeat per target (preview, production)
printf %s '<value>' | vercel env add DATABASE_URL production \
  --scope ahmedsheikh2654-6252s-projects --force
```

Platform-injected keys (`VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA`, `NEXT_PUBLIC_VERCEL_ENV`,
`NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA`) must stay unset: Vercel provides them itself (step 3).

Notes:

- **Delete every variable that is not in the table above** from both environments, in the same
  pass: the spec 001 placeholder escape hatch (the one that used to let `.env.example` values
  through in a deployed environment) and the three Supabase variables ADR-0015 removed from the
  stack. The exact names are in the TASK-013 pull-request body and `docs/tasks/TASK-013.md`; the
  mechanical procedure is a diff against the contract:

  ```bash
  # keys Vercel holds that the contract no longer knows
  for target in preview production; do
    vercel env ls "$target" --scope ahmedsheikh2654-6252s-projects
  done            # compare with the key list of .env.example, then:
  vercel env rm <KEY> <target> --scope ahmedsheikh2654-6252s-projects --yes
  ```

  The schema no longer knows those keys; leaving them set is misleading, and the build now fails on
  any placeholder value, naming the offending keys and printing none of their values.
- Verify the result without printing values: `vercel env ls --scope ahmedsheikh2654-6252s-projects`.
  `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` will not appear there — it is injected at build time by
  step 3's toggle. Confirm it on a deployed preview instead: the Sentry release is set only when
  it is present, and the build log lists the exposed system variables.
- If a value needs changing later, `vercel env rm KEY target` then add it again.

## 7. Verify (T-30 evidence for the PR)

```bash
# 1. Pick the preview URL of the open PR (the GitHub Deployment the integration created)
gh pr checks           # the `preview` CI job prints the URL in its step summary
PREVIEW_URL=https://<deployment>.vercel.app

# 2. Without the bypass: Deployment Protection must refuse
curl -sI "$PREVIEW_URL/api/health" | grep -iE '^(HTTP|location)'
# expect either HTTP 401/403, or HTTP 302 + `location: https://vercel.com/sso-api?url=...`
# (the redirect is what Vercel Authentication actually sends). A 200 means previews are public.

# 3. With the bypass: 200, fra1, noindex
curl -sI "$PREVIEW_URL/api/health" \
  -H "x-vercel-protection-bypass: $VERCEL_AUTOMATION_BYPASS_SECRET" \
  -H "x-vercel-set-bypass-cookie: false" \
  | grep -iE '^(HTTP|x-vercel-id|x-robots-tag)'
# expect: 200 · X-Robots-Tag: noindex...
# x-vercel-id is `<cdn-node>::<function-region>::<id>`: the first segment is the edge node that
# took your request (e.g. `bom1`), so check that `fra1` is *one of* the `::` segments, not the
# prefix.

# 4. Open the preview URL in a fresh browser profile → Vercel Authentication prompt
```

Then re-run CI on the TASK-007 PR (`gh pr checks --watch`, or push an empty commit): the `preview`
job performs the same three assertions automatically and writes them to the step summary. Paste the
output of steps 2–4 into the PR as the T-30 record and move the task out of `blocked`.

## 8. Plan notes (Hobby vs Pro)

Verified on the live project 2026-09-07: on **Hobby**, Deployment Protection → **Vercel
Authentication** is available and Standard Protection can be enabled, so AC-29 and Q9's preview
default are satisfied without upgrading. **Password Protection** is Pro-only; it is not used in 001
(see step 4).

ADR-0012 still prices Vercel Pro as the hosting line item — the trigger to upgrade is the
florist-facing staging environment (Q9's shared password) or Pro-only limits, not AC-29.

If preview protection is ever unavailable, the only acceptable route is a recorded deviation:
previews stay public but every response already carries `X-Robots-Tag: noindex` (AC-15) and Phase 0
contains no real data. Record it in the PR and in a `docs/decisions/` file (collected into `docs/decisions-log.md`), open a follow-up before
spec 002 puts real data anywhere, and leave the `preview` CI assertion in place — it is the
tripwire.

Nothing in the repository changes in either case.

## Rollback

`rm -rf .vercel`, disconnect the Git integration in the dashboard, delete the project. Nothing is
stateful: no data, no migrations (spec 001 §12).
