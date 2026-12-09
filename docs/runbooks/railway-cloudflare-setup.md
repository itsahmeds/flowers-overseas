# Runbook — Railway + Cloudflare setup (spec 040, ADR-0018)

> **This is the hosting runbook.** It supersedes `docs/runbooks/vercel-setup.md` (spec 040 §12,
> TASK-104). Steps 1 to 8 set up the **staging `web` service** (TASK-098); "Release branch" makes
> production deploy only from `release`; "Cloudflare zone settings" and "Founder steps in the
> Cloudflare and Railway dashboards" are the edge (TASK-100, TASK-101). TASK-104 adds what is
> live today, production, the R2 buckets, the health endpoint, the cutover checklist, the exit
> signal and the rollback, at the end of this file.

## What is live today (read from outside on 2026-12-10)

Read with `curl` and `dig` from a laptop, no credential. What only a dashboard shows is marked
"founder confirms".

| Thing | What was seen | How to read it again |
|---|---|---|
| Name servers | `flowersoverseas.com` is on Cloudflare | `dig +short NS flowersoverseas.com` |
| Apex | served through Cloudflare (`server: cloudflare`, a `cf-ray` header) by Railway **production**: `/api/health` answers 200 with `"appEnv":"production"` and a `europe-west4` region | `curl -s https://flowersoverseas.com/api/health` |
| `www` | `301` to the same path on the apex, at the edge (founder step C2) | `curl -sI https://www.flowersoverseas.com/api/health` |
| Production commit | `/api/health` `commit` equals the tip of `release`; `main` is far ahead of it, because only `release:promote` moves production | `pnpm release:status` |
| `noindex` | production answers `x-robots-tag: noindex`, `robots.txt` is `Disallow: /`, pages carry `<meta name="robots" content="noindex,nofollow">` | the "Cutover checklist" verify block below |
| Staging | `staging.flowersoverseas.com` resolves to Cloudflare; its deploys have been stuck since PR 596 (orchestrator's record), which is the founder's to look at in Railway | `curl -s https://staging.flowersoverseas.com/api/health` |
| DPAs | **Not filed** for Railway or Cloudflare (`docs/compliance/dpa-railway.md`, `dpa-cloudflare.md`) | those two files' Status line |
| Production `worker`, staging `worker` | founder confirms; TASK-103 creates staging's | `pnpm railway:check` |
| `fo: cache documents` (C1) | founder confirms: a document answered `cf-cache-status: DYNAMIC` on the probe | `curl -sI https://flowersoverseas.com/en \| grep -i cf-cache-status`, twice |

So the DNS half of the cutover (spec 040 §12 step 6) has happened, and two of its preconditions
have not: the DPAs were not filed first, and `pnpm railway:check` exiting 0 is not yet recorded.
The "Cutover checklist" below lists what is still owed, in order.

## Staging: before you start (TASK-098)

**Owner:** founder — every step below is a click or a paste in a dashboard the agents have no
credential for, by ruling (2026-09-16): variable values and `STAGING_BASIC_AUTH` are pasted by the
founder, never by an agent and never into a file in this repository.
**When:** once, after the PR of TASK-098 merges. `APP_ENV` (TASK-097) is already on `main`, which
ADR-0018 makes the precondition for any Railway deploy.
**Time:** ~30 minutes.
**Outcome:** `staging` runs the committed image in Amsterdam, single replica, answers
`/api/health` with `status`/`commit`/`appEnv`/`region`, is behind a 401 wall for everything else,
and reports to Sentry as `environment: staging` with the commit SHA as the release.

Facts this runbook assumes:

| Thing | Value |
| --- | --- |
| Railway project | `flowers-overseas`, in **Grovant's workspace** (founder is a member; 2026-09-16 ruling, reversing spec 040 §13 Q2) |
| Environments | `production`, `staging` (both already exist) |
| Region | `europe-west4` (Amsterdam) — ADR-0018 |
| Replicas on `web` | **1, pinned.** A second replica serves a second, divergent ISR cache; raising it needs the shared cache handler of §13 Q4 |
| Build | the committed `Dockerfile` (Node 24, non-root), config-as-code `config/railway.json` |
| Healthcheck | `GET /api/health`, the one path exempt from the 401 wall |
| Database | Neon **staging** branch, seeded |
| Node | 24, from the image — nothing to select in the dashboard |

---

## 1. Create the `web` service on `staging`

Railway dashboard → project `flowers-overseas` → environment **`staging`** → **New** → **GitHub
Repo** → `flowers-overseas`, branch `main`.

Then Service → **Settings**:

1. **Service name**: `web` (exactly — `pnpm railway:check` looks the service up by this name).
2. **Config as code**: path `config/railway.json`. Save. The region, replica count, healthcheck
   path, restart policy, builder and start command all come from that file; do not set them by
   hand in the dashboard, or the next `railway:check` will report drift against the repository.
3. **Region**: confirm it shows `europe-west4 (Amsterdam)` after the first deploy.
4. **Public networking**: generate the Railway domain for now (`…up.railway.app`). The
   `staging.flowersoverseas.com` custom domain and record are steps E1 and E2 of "Founder
   steps in the Cloudflare and Railway dashboards" below.
5. **Resources**: 1 GB memory / 1 vCPU (sharp OOMs at 512 MB — spec 040 §5.3).

Do **not** create the `worker` service here: it is TASK-103's seat, at zero replicas.

## 2. Paste the variables (`staging`)

Service → **Variables** → **Raw Editor** and paste the block below in one go, filling each value.
The key set is exactly the 29 keys of `.env.example`; `pnpm env:check` keeps that file and the zod
schemas in step, and `pnpm railway:check --env staging` (step 6) verifies the live key set — key
**names** only, never a value.

```dotenv
APP_ENV=staging
NEXT_PUBLIC_APP_ENV=staging
NEXT_PUBLIC_SITE_URL=https://<the Railway domain from step 1, https, no trailing slash>
DATABASE_URL=<Neon → branch `staging` → pooled connection string>
DATABASE_URL_UNPOOLED=<the same dialog, direct connection string>
INTERNAL_CRON_SECRET=<openssl rand -hex 32>
QUOTE_SIGNING_SECRET=<openssl rand -hex 32, a different value per environment>
SIGNED_LINK_SECRET=<openssl rand -hex 32, a different value per environment (spec 018 §12)>
LOG_LEVEL=info
CSP_REPORT_ONLY=true
ENABLE_PSEUDO_LOCALES=false
ENABLE_DEV_UI=false
R2_ACCOUNT_ID=<Cloudflare → R2 → account details>
R2_S3_ENDPOINT=<https://<account-id>.eu.r2.cloudflarestorage.com>
R2_BUCKET=flowersoverseas-media
R2_BACKUPS_BUCKET=flowersoverseas-backups
R2_ACCESS_KEY_ID=<scoped R2 token>
R2_SECRET_ACCESS_KEY=<scoped R2 token, shown once>
R2_PUBLIC_BASE_URL=<R2 → media bucket → public access URL, no trailing slash>
NEON_API_KEY=
NEON_PROJECT_ID=
NEON_BRANCH=staging
SENTRY_DSN=<EU-org DSN, or blank>
SENTRY_AUTH_TOKEN=
NEXT_PUBLIC_SENTRY_DSN=<EU-org DSN, or blank>
NEXT_PUBLIC_GA4_MEASUREMENT_ID=
```

Two rules that are easy to get wrong:

- **`ENABLE_PSEUDO_LOCALES` and `ENABLE_DEV_UI` must not be `true` on `staging`** — the zod schema
  refuses them there, naming the key (spec 040 AC-5). Since TASK-135 the refusal happens at server
  start rather than at build time: the deployment fails its healthcheck and never turns `● Active`.
  `staging` is shown to florists.
- The four Vercel keys (`VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA`, `NEXT_PUBLIC_VERCEL_ENV`,
  `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA`) are **not** pasted here. They are part of the declared
  contract but are platform-injected on Vercel only; `railway:check` allows them to be absent and
  `src/lib/railway.ts` says why.

## 3. Switch on the access wall

Still in **Variables**, add one more:

```dotenv
STAGING_BASIC_AUTH=<a user name>:<a long random password>
```

That single variable is the wall (spec 040 AC-25): every document request to `staging` answers
`401` with a browser prompt until the credential is given, and **`/api/health` stays open** so the
Railway healthcheck, the uptime monitor and CI can reach it. Absent means off — `production` never
gets this variable, and `railway:check --env production` reports it as an unexpected key if it
ever appears there.

Give the credential to the florists you demo to; do not put it in the repository, in an issue or
in a PR description.

**`FX_REFRESH_AT` appears on its own.** The weekday FX rebuild (`.github/workflows/fx-refresh.yml`,
spec 005 §14 A7; `docs/runbooks/pricing.md` §4.1) sets this variable on `web` in `staging` and
`production` to the run's timestamp before each rebuild. It is the `Dockerfile`'s cache-breaker
build argument, not part of the env contract and not a secret: do not paste it, delete it or add it
to `.env.example`. `railway:check` accepts it on those two environments and still reports it as
unexpected on a PR environment, which the job never rebuilds.

## 4. Deploy, and watch the first build

Deployments → **Deploy**. The build runs the committed `Dockerfile`: `pnpm install
--frozen-lockfile`, `pnpm build` (standalone), then a runtime stage that copies `.next/standalone`,
`.next/static` and `public/`, plus the one-file migration runner and `db/migrations/` (below), and
runs as the unprivileged `node` user.

**The build sees no credential, by design** (spec 001 §14 A17, spec 040 §14 A1; TASK-135). Railway
passes a service variable to a build only when the `Dockerfile` declares an `ARG` for it, and the
image declares one for `APP_ENV` and the `NEXT_PUBLIC_*` keys only — a build argument would survive
in the image's layer history. `next.config.ts` therefore asserts exactly those keys; `DATABASE_URL`,
the `R2_*` keys and `INTERNAL_CRON_SECRET` are asserted when the **server starts** and on every
`/api/health`.

What that changes for you when something is wrong:

| symptom | where to look |
|---|---|
| the build fails naming `NEXT_PUBLIC_*` or `APP_ENV` | the variable is missing or malformed in the service's variables; fix and redeploy |
| the build succeeds, the deploy never turns `● Active`, and the deploy log shows `Invalid environment (staging). N problem(s)` with server keys | a server variable is missing or still a `.env.example` placeholder; paste the real value — no rebuild is needed, only a redeploy |
| `/api/health` answers 500 | the same thing, seen from the outside: the report names keys and never prints a value |

The deploy is healthy when Railway's healthcheck gets a 200 from `/api/health` inside the grace
window.

### Migrations apply on every deploy (spec 002 §14 A-orchestrator-2026-11-08c; TASK-505)

Every deploy of `web`, on staging and on production, migrates the database before the new release
takes traffic. Nothing in a dashboard sets this up: `config/railway.json` declares
`deploy.preDeployCommand` as `["node scripts/db-migrate.mjs"]`, and Railway runs that command in
the image it just built, in a separate container with the service's variables. The image carries
the runner as one bundled file (the Dockerfile's `migrate` stage builds it from
`scripts/db-migrate.ts`) and `db/migrations/`. The runner connects with `DATABASE_URL_UNPOOLED`
(the owner role), applies every file not yet recorded in `public.schema_migrations`, one
transaction per file, in version order, and stops at the first failure.

- **Exit 0**: the deploy goes on to start `node server.js` and the healthcheck.
- **Non-zero exit**: Railway fails the deploy and does not retry it. The previous release keeps
  serving, against a database still at the last version that applied cleanly (the failing file's
  transaction is rolled back; earlier files in the same run stay applied).

**Reading the pre-deploy log.** Deployments → the deploy → **Deploy Logs**; the pre-deploy lines come
before the server's first line. A healthy deploy with new files reads:

```
db:migrate: apply 2 migration(s)
  0037_example.sql
  0038_example.sql
  ok 0037_example.sql
  ok 0038_example.sql
db:migrate: database at 0038 (38 applied)
```

and a deploy with nothing new reads `db:migrate: nothing to apply` then the same closing
`database at <version>` line. No line ever prints a URL or a password.

| the log says | meaning, and what to do |
|---|---|
| `DATABASE_URL_UNPOOLED is missing or is not a postgres:// connection string` | the variable is absent or malformed on this service; paste the Neon direct (unpooled) URL, then redeploy |
| `connect ECONNREFUSED …`, `getaddrinfo ENOTFOUND …`, `password authentication failed …` | the URL points at the wrong host or holds a stale password; fix the variable, then redeploy |
| `<file> failed, rolled back: <Postgres message>` | that migration does not apply to this database; fix it in a PR (a new file, never an edit of an applied one), merge, and the next deploy applies it |
| `the migration set is inconsistent; run pnpm db:check` | the image's `db/migrations/` breaks the pairing or numbering rules; `pnpm db:check` on the commit names the file |

To confirm afterwards from outside: `GET /api/internal/db-health` with the
`x-internal-cron-secret` header reports `latest_migration`, which must equal the version on the
log's closing line.

**Rolling a migration back (by hand, never by the deploy).** Each `NNNN_name.sql` has a checked-in
`NNNN_name.down.sql`. From a laptop with the repository at the deployed commit:

1. Put the environment's `DATABASE_URL_UNPOOLED` in your shell for this one command only (never in a
   committed file, never echoed): `export DATABASE_URL_UNPOOLED='…'`.
2. Dry run first: `pnpm db:rollback --to <version to keep> --dry-run` lists the `.down.sql` files
   it would run, newest first.
3. `pnpm db:rollback --to <version to keep>`; it closes with `db:rollback: database at <version>`.
4. Redeploy the release that matches that version (Deployments → that deploy → **Redeploy**). Do
   not redeploy a release whose `db/migrations/` holds the rolled-back files, or its pre-deploy step
   applies them again; revert the migration's PR on `main` first.
5. `unset DATABASE_URL_UNPOOLED`.

## 5. Verify by hand (5 minutes)

With `DOMAIN` = the Railway domain from step 1 and `CRED` = the `STAGING_BASIC_AUTH` value:

```bash
# 1. health is open, and reports the right four fields (AC-31)
curl -s "https://$DOMAIN/api/health" | tee /dev/stderr | grep -q '"appEnv":"staging"'
#    expect: {"status":"ok","version":"<sha>","env":"staging","commit":"<sha>","appEnv":"staging","region":"europe-west4"}

# 2. health is fast: under 200 ms, and it makes no database call by construction
curl -s -o /dev/null -w '%{time_total}\n' "https://$DOMAIN/api/health"

# 3. a document is walled (AC-25)
curl -s -o /dev/null -w '%{http_code}\n' "https://$DOMAIN/en"          # expect 401
curl -s -o /dev/null -w '%{http_code}\n' -u "$CRED" "https://$DOMAIN/en"  # expect 200

# 4. staging is never indexable (AC-4)
curl -sI -u "$CRED" "https://$DOMAIN/en" | grep -i x-robots-tag        # expect: noindex
```

If (1) reports `"appEnv":"development"`, `APP_ENV` did not reach the runtime: fix the variable
rather than anything in the code — unset is *meant* to fail closed to `noindex`.

## 6. Run the drift gate

From a clean checkout of `main`, with a Railway **workspace token** for Grovant's workspace
exported in your shell only. A project token does not work here: it is scoped to one environment
and Railway expects it in a different header from the one the scripts send. "Release branch" → F5
below says how to create the right one.

```bash
export RAILWAY_API_TOKEN='<workspace token>'
export RAILWAY_PROJECT_ID='<project id>'

pnpm railway:check                 # trigger branches only (spec 040 AC-34)

export RAILWAY_ENVIRONMENT_ID='<the staging environment id>'
pnpm railway:check                 # triggers, plus the four AC-9 values of `web` against config/railway.json
pnpm railway:check --env staging   # all of that, plus the key set: missing or unexpected keys, names only
```

Every run checks the **trigger branches** of every environment against
`config/deploy-triggers.json` (spec 040 AC-34). Production's `web` and `worker` must trigger on
`release`, staging's services on `main`, and no other environment on `release`. A `worker` with no
repository source is not checked. `RAILWAY_ENVIRONMENT_ID` is **optional**: it enables the service
check (AC-9), and `--env` needs it. A red run prints one line per difference, such as
`production · web · triggers on main, declared release`, on stdout, and a verdict on stderr.

**The expected red, until TASK-104 and TASK-103.** While production has no `web` service
(TASK-104 creates it, on `release`), or staging has no `worker` service (TASK-103 creates it), a
run with `RAILWAY_ENVIRONMENT_ID` unset exits **1** (spec 040 AC-42, AC-44). Its stdout is exactly
the `production · <service> · triggers on none, declared release` lines for the production services
that do not exist, and `staging · worker · triggers on none, declared main` while staging has no
`worker`. Its stderr is exactly one of these three lines, depending on which of the two is missing:

```text
railway:check: EXPECTED RED until TASK-104 creates production `web` on `release` (spec 040 AC-42, T-44): every failure above is a declared production service that does not exist yet. Once production `web` exists, this output is a real failure.
railway:check: EXPECTED RED until TASK-103 creates staging `worker` (spec 040 AC-44, T-45): every failure above is staging's `worker`, which does not exist yet. Once staging `worker` exists, this output is a real failure.
railway:check: EXPECTED RED until TASK-104 creates production `web` on `release` and TASK-103 creates staging `worker` (spec 040 AC-42, AC-44, T-44, T-45): every failure above is a declared production service or staging's `worker`, none of which exists yet. Once both exist, this output is a real failure.
```

The first is for production missing, the second for staging's `worker` missing, and the third for
both. A missing production service counts only while production's `web` is missing too. A label
appears only when every failure is one of those cases and every other check on the run passed. Any
other red carries no label and is a real failure, including a missing staging `web`, a staging
`worker` that exists with no trigger or on another branch, and a missing production `worker` while
production `web` exists. Once TASK-104 and TASK-103 have both run, every run must exit 0.

Otherwise every run must exit 0. `railway:check` prints key names and configuration values only; it
never reads a variable value, which is why it is safe to paste its output into a PR.

## 7. The verification that is still outstanding

Spec 040 §12 step 2 asks for the **full Playwright + LHCI suite against the staging URL**,
origin-direct (no Cloudflare yet). That needs the live URL and the credential, so it is yours:

```bash
export PLAYWRIGHT_BASE_URL="https://$DOMAIN"
export STAGING_BASIC_AUTH='<the same credential>'   # the auth spec skips without it
pnpm test:e2e
pnpm test:a11y
pnpm lighthouse
```

Record the result in `docs/tasks/TASK-098.md` `## Result` (spec 040 AC-30: while GitHub Actions is
billing-blocked, the local/manual gate run is the evidence). Nothing in this repository claims that
run has happened.

## 8. What must not be done here

- **No production deploy from here.** Production deploys only from `release`, which only
  `pnpm release:promote` moves ("Production" below).
- **No second `web` replica** without the shared ISR cache handler (§13 Q4).
- **No lifting of `noindex`.** The indexing flip is spec 007 §12 / TASK-096, on the founder's word,
  and must not be bundled with a hosting change.
- **No `STAGING_BASIC_AUTH` on `production`** — AC-25: the public site has no auth wall.

## Release branch (spec 040 §14 A3: F1–F6)

**Why.** Production no longer deploys on every merge. It deploys only from a branch called
`release`, which only `pnpm release:promote` moves, after `/launch production` has passed every
gate on that exact commit. `main` deploys to `staging`. Six settings make that true, and only you
can change them: you are Admin in Grovant's Railway workspace and the only writer on GitHub.
**Owner:** founder (F1–F6); the orchestrator only pushes `release` in F1 and runs the checks.
**When:** now. F4 needs CI to run on every push to `main`, which is on `main` already (TASK-155).
**Time:** about 20 minutes.

| # | What | Who | The command that proves it |
|---|---|---|---|
| F1 | `release` exists; production `web` (and `worker`, if it has a source) deploys from it | orchestrator (branch), founder (trigger) | `git ls-remote origin refs/heads/release`, `pnpm release:status`, `pnpm railway:check` |
| F2 | staging `web` and `worker` deploy from `main` | founder | `pnpm railway:check` |
| F3 | PR environments still fork from `staging`, and none follows `release` | founder | `pnpm railway:check` (plus a look at the screen) |
| F4 | staging `web` waits for CI | founder | `gh run list --workflow ci --branch main --event push --limit 1`, staging `/api/health`, `pnpm railway:check` |
| F5 | the token `railway:check` uses can read every environment's triggers | founder | `pnpm railway:check` prints exactly what "What the checks print today" shows |
| F6 | a ruleset stops `release` being deleted, and nothing else | founder | `gh api repos/itsahmeds/flowers-overseas/rules/branches/release --jq '[.[].type]'` |

Do them in the order below: F5 first, because every other check needs its token.

Railway's dashboard is renamed from time to time. If a label below does not match your screen,
the setting is the one Railway's docs call by the name in _italics_, and the check after each step
tells you whether it took. Every check prints names and branches, never a secret.

Before you start, in a terminal in your checkout (`cd ~/dev/flowers-overseas`, then `git pull`):

```bash
export RAILWAY_API_TOKEN='<the workspace token from F5>'   # F5 first if you have none
export RAILWAY_PROJECT_ID='<project id: Railway → the project → Settings → General → Project ID>'
unset RAILWAY_ENVIRONMENT_ID    # these checks read triggers only
```

### F5 — the token `railway:check` uses can read deployment triggers

Do this one first: every other check needs it.

1. In Railway, click your avatar (top right) → **Account Settings** → **Tokens**.
2. Under _workspace token_, give it the name `railway-check` and choose **Grovant's workspace**
   as its workspace. Click **Create**. Copy the token once; Railway shows it only now.
3. Paste it into your shell as `RAILWAY_API_TOKEN` (above), and into your password manager. Never
   into a file in this repository, an issue, or a PR.

A project token (Project → Settings → Tokens) is **not** the right one: it can see only one
environment, so it cannot read `production` and `staging` together.

**Proof:**

```bash
pnpm railway:check; echo "exit $?"
```

Today, while production has no `web` service, you should see **exactly** the output under "What
the checks print today" at the end of this section, and `exit 1`. That output may or may not
include the `staging · worker · triggers on none, declared main` line: it is there while staging has
no `worker` (until TASK-103), and either way is right. A red run prints only the lines that fail,
so seeing no `staging · web` line is right. How to read anything else:

- `exit 2`: the token or the project id is not set in this shell.
- An error that says not authorised: Railway refused the token. Make a new one in step 2 and
  check the workspace you chose.
- A `staging · web · …` line: the token cannot see `staging`. Railway reports an environment it
  hides as having no services. Make a new token in step 2.
- No `EXPECTED RED` line on stderr. Only **this** output means the token cannot see
  `production` (Railway left production out of its answer, so the check cannot label it), with or
  without the third line, which is there while staging has no `worker`:

  ```text
  production · web · triggers on none, declared release
  production · worker · triggers on none, declared release
  staging · worker · triggers on none, declared main
  ```

  and on stderr exactly `railway:check failed: the lines above name each difference.` For that
  output, and only that one, make a new token in step 2 and run the proof again. Any other
  unlabelled output, such as a single `production · web` line, or `production · worker` with
  `staging · worker` but no `production · web` line, is a fault a token cannot fix. Stop, do not
  change the token, and paste the output as it is to the orchestrator. Do the same if a new token
  prints the output above again.

Once TASK-104 has created production `web`, the same command prints every row, `production ·`
and `staging ·` lines alike, and `exit 0`.

### F1 — `release` exists, and production follows it

**Part 1, the branch (the orchestrator's).** If production is already running a commit, the
orchestrator creates `release` once at that commit, read from production's `/api/health`
`commit`. If production has never deployed, nothing is created now: the first
`/launch production` creates `release` with `pnpm release:promote --create` at the commit it
gates. (The shell guard now refuses every direct push to `release`, so `release:promote` is the
only way in either case.)

**Part 2, the trigger (yours).**

1. Railway → the `flowers-overseas` project. In the environment switcher at the top, choose
   **production**.
2. Click the **web** service → **Settings**.
3. Find **Source**, near the top. It shows the GitHub repository and the branch this environment
   deploys from (Railway's docs: _trigger branch_).
4. Change the branch to `release` and save. Type the name exactly: `release`, lower case.
5. You should now see `release` as the branch. Nothing deploys yet if `release` has not moved.
6. Click the **worker** service and do the same, **only if** its Source section shows a
   repository. A `worker` with no repository has no branch to set; leave it.

**If production has no `web` service yet** (the state today, until TASK-104): part 2 does not
apply now. TASK-104 creates `web` with `release` as its branch from the start, never with `main`,
and only once `release` exists, so production never follows a missing branch.

**Proof:**

```bash
git ls-remote origin refs/heads/release     # one line, <sha>  refs/heads/release (nothing yet if production never deployed)
pnpm release:status; echo "exit $?"         # once release exists: invariant: ok
pnpm railway:check; echo "exit $?"          # once TASK-104 has created web: production · web · triggers on release, declared release
```

### F2 — staging follows `main`

1. Environment switcher → **staging**.
2. **web** → **Settings** → **Source**: the branch reads `main`. If it reads anything else,
   change it to `main` and save.
3. **worker** (if it exists and its Source section shows a repository): the same, `main`.

**Proof:** `pnpm railway:check` prints `staging · web · triggers on main, declared main` on a
green run, and no `staging · web` line on a red one.

### F3 — PR environments still fork from `staging`

1. Railway → the project → **Settings** (the project's, not a service's) → **Environments**.
2. _PR environments_ stay on. Where the screen names the environment they are copied from (the
   _base environment_), it reads `staging`. Change nothing else.
3. If the screen shows no base-environment choice, tell the orchestrator what it does show.

**Proof:** `pnpm railway:check` prints no `triggers on release` line for any environment other
than `production`: AC-34 fails the run if a PR environment follows `release`. The base
environment itself has no command that reads it; your look at the screen in step 2 is the record.

### F4 — staging waits for CI

1. Environment switcher → **staging** → **web** → **Settings** → **Source**.
2. Turn on **Wait for CI**. Railway then waits for the GitHub Actions run of each commit on `main`
   before it deploys it, so a red `main` never reaches staging or the florist demos.

**Proof:** after the next merge to `main`:

```bash
gh run list --workflow ci --branch main --event push --limit 1 --json headSha,status,conclusion
curl -s -u "$CRED" "https://$DOMAIN/api/health"    # DOMAIN and CRED as in step 5 above
```

While the run's `status` is not `completed`, staging's `commit` is still the previous one, and
Railway shows the new deployment as waiting. Once the run concludes `success`, staging's
`commit` becomes the run's `headSha`. Then run `pnpm railway:check` again: the same result as
after F1–F3.

### F6 — `release` cannot be deleted

On GitHub, in the repository:

1. **Settings** → **Rules** → **Rulesets** → **New ruleset** → **New branch ruleset**.
2. **Ruleset name:** `release`. **Enforcement status:** **Active**. **Bypass list:** leave empty.
3. **Target branches** → **Add target** → **Include by pattern** → type `release` → **Add
   Inclusion pattern**.
4. **Branch rules:** tick **Restrict deletions** only. **Untick Block force pushes**, which GitHub
   ticks by default: a rollback moves `release` backwards, and that rule would stop it. Leave
   every other rule unticked.
5. **Create**.

Rulesets apply only while the repository is public on GitHub Free. If it goes private, this
protection silently stops.

**Proof:**

```bash
gh api repos/itsahmeds/flowers-overseas/rules/branches/release --jq '[.[].type]'
```

It prints exactly `["deletion"]`. `[]` means the ruleset is not active or does not match
`release`; anything with `non_fast_forward` in it means **Block force pushes** is still ticked.

### What the checks print today

While production has no `web` service (until TASK-104), `pnpm railway:check` after F1–F3, with
`RAILWAY_ENVIRONMENT_ID` unset, exits **1**, and that is the expected result. Its stdout has one
line per production service that does not exist, the staging `worker` line while staging has no
`worker` service (until TASK-103), and no other line:

```text
production · web · triggers on none, declared release
production · worker · triggers on none, declared release
staging · worker · triggers on none, declared main
```

(The production `worker` line is there only while production has no `worker` service at all, and
the `staging · worker` line only while staging has none.) Its stderr is exactly one line. With the
`staging · worker` line on stdout, it is:

```text
railway:check: EXPECTED RED until TASK-104 creates production `web` on `release` and TASK-103 creates staging `worker` (spec 040 AC-42, AC-44, T-44, T-45): every failure above is a declared production service or staging's `worker`, none of which exists yet. Once both exist, this output is a real failure.
```

Without the `staging · worker` line, it is:

```text
railway:check: EXPECTED RED until TASK-104 creates production `web` on `release` (spec 040 AC-42, T-44): every failure above is a declared production service that does not exist yet. Once production `web` exists, this output is a real failure.
```

TASK-164 taught the check to label the missing staging `worker` (spec 040 AC-44), so this run is
labelled whether or not staging has a `worker` yet. Paste the output into `docs/tasks/TASK-157.md`.
Once TASK-104 has created `web` on `release`, the same command must exit 0 (TASK-104 runs after
TASK-103, so staging has its `worker` by then); that run is recorded in TASK-104's brief, before
the DNS change.

## Cloudflare zone settings (spec 040 §5.4, §12 step 4; TASK-100)

**Why.** Cloudflare sits in front of the whole site. A zone feature switched on by mistake —
Rocket Loader, Auto Minify, Email Obfuscation, Bot Fight Mode, AI-crawler blocking — silently
breaks the inline-script hash (ADR-0016), `robots.txt` or crawling. `config/cloudflare/zone-settings.json`
declares every setting spec 040 §5.4 pins, each with its reason. Two commands read it:

- `pnpm cloudflare:check` only reads. It prints one line per setting that differs, as
  `setting · declared · live · feature`, and exits 1 if there is any.
- `pnpm cloudflare:apply` writes the differences it can, and prints `cloudflare:apply: N changes`.
  Run it twice: the second run must print `cloudflare:apply: 0 changes`.

The zone settings are applied while the zone still points at nothing (§12 step 4). DNS records,
cache rules, the redirect and the rate limit are declared in `config/cloudflare/edge.json`
(TASK-101): the same two commands read them, and "Founder steps in the Cloudflare and Railway
dashboards" below is how they are made.

### Z1 — create the token (Cloudflare dashboard, 3 minutes)

1. Log in at `dash.cloudflare.com`. Click the person icon (top right) → **My Profile** →
   **API Tokens** → **Create Token**. Next to _Create Custom Token_, click **Get started**.
2. **Token name:** `flowersoverseas-zone`.
3. **Permissions.** Add one row for each line below: choose the three values from the dropdowns,
   then click **+ Add more** for the next row.

   | first dropdown | second dropdown | third dropdown |
   |---|---|---|
   | Zone | Zone Settings | Edit |
   | Zone | DNS | Edit |
   | Zone | Cache Purge | Purge |
   | Zone | Zone | Read |
   | Zone | Bot Management | Read |

   The last row is read-only. Only with it can the check see Bot Fight Mode, the managed
   `robots.txt` and the AI-crawler switches (spec 040 §14 A5 adds it to AC-24's list). Without
   it, the check stops with `the token is missing scope Zone → Bot Management → Read`. Never
   choose Bot Management **Edit**: the scripts only read it.
4. **Zone Resources:** `Include` · `Specific zone` · `flowersoverseas.com`. Choose nothing else:
   no "All zones", and **no Account row of any kind**.
5. Leave _Client IP Address Filtering_ and _TTL_ empty. Click **Continue to summary**, check that
   the summary shows only `flowersoverseas.com`, then click **Create Token**.
6. Copy the token now: Cloudflare shows it only once. Put it in your password manager. Never
   paste it into a file in the repository, a PR or a chat.

### Z2 — find the zone id

In the dashboard, click **flowersoverseas.com** → **Overview**. In the right-hand column, under
**API**, click the copy button next to **Zone ID**. It is 32 letters and digits. It is not a
secret, but it goes where the token goes.

### Z3 — the first apply, from your shell

From a clean checkout of `main`:

```bash
export CLOUDFLARE_API_TOKEN='<the token from Z1>'
export CLOUDFLARE_ZONE_ID='<the zone id from Z2>'
pnpm cloudflare:check; echo "exit $?"     # read-only: lists what differs today
pnpm cloudflare:apply; echo "exit $?"     # writes it: ends with "cloudflare:apply: N changes"
pnpm cloudflare:apply; echo "exit $?"     # must end with "cloudflare:apply: 0 changes" and exit 0
pnpm cloudflare:check; echo "exit $?"     # must print "… declared values match …" and exit 0
unset CLOUDFLARE_API_TOKEN CLOUDFLARE_ZONE_ID
```

Paste the output of all four commands, as they are, into `docs/tasks/TASK-100.md` `## Escalations`
(or send it to the orchestrator). The token never appears in it: the scripts print setting names
and values only.

**What the output can say, and what to do:**

- `skipped: no token`: one of the two `export` lines did not run in this shell. Run them again.
- `exit 2` naming a variable: that variable is empty in this shell.
- `exit 2`, `… holds a line break, a space or another invisible character (N lines)`: the value
  was saved with more than the token or zone id, often a second line or a trailing return. In
  the shell, `export` it again with the value alone; in CI, save the repository secret again
  (Z4). The value is never printed.
- `exit 3`, `the token is missing scope X`: the token lacks row X of the Z1 table. Edit the token
  (My Profile → API Tokens → the `…` menu → **Edit**), add the row, and run again.
- `exit 3`, `answered 401`: Cloudflare refused the token. Make a new one (Z1).
- `zone · declared flowersoverseas.com · live …`: the zone id belongs to another zone. Copy it
  again (Z2).
- A line starting `manual:`: the script does not switch this on or off itself. Search the
  dashboard for the name after the last `·` (for example `Bot Fight Mode`), and switch it to the
  declared value. **Under Attack mode** is only ever switched on by you, during an incident;
  switch it off when the incident is over. Then run `pnpm cloudflare:check` again.
- `mirage · retired by Cloudflare … · counts as off`: expected. Cloudflare has removed Mirage.
- `tls_1_3 · declared "zrt"`: expected once, on a zone where 0-RTT is off. `zrt` is Cloudflare's
  value for TLS 1.3 **with** 0-RTT; `tls_1_3` and `0rtt` are one switch, so the apply writes both
  and the second apply prints `0 changes`.

### Z4 — the two repository secrets, for the `cloudflare-check` CI job

The CI job `cloudflare-check` runs the same check on every push to `main`, every night at 03:17
UTC, and on pull requests that change `config/cloudflare/` or carry `ci:full`. It reads two
repository secrets. **Without them it fails** and names them. It never passes on `skipped`.

1. GitHub → `itsahmeds/flowers-overseas` → **Settings** → **Secrets and variables** →
   **Actions** → **New repository secret**.
2. Name `CLOUDFLARE_API_TOKEN`, value: the token from Z1, on one line, with nothing before or
   after it (no second line, no trailing return). Click **Add secret**. To replace a secret,
   click its name, then **Update secret**.
3. Again: name `CLOUDFLARE_ZONE_ID`, value: the zone id from Z2. Click **Add secret**.

Do Z3 before Z4: once the secrets exist, the job checks the live zone, and it stays red until Z3's
apply has run.

### Z5 — check by eye what no token can read (Cloudflare dashboard, 5 minutes)

Four rows of the do-not-enable table, and pay-per-crawl, cannot be read with the zone token: the
check declares them `checks: []` and names the gate that covers each (spec 040 §14 A5). Look at
them yourself after Z3, and again whenever you change anything in the dashboard by hand. In the
dashboard, click **flowersoverseas.com**, then:

| # | Where to click | What you must see |
|---|---|---|
| 1 | **Rules** → **Overview** | No Redirect, URL Rewrite, Configuration, Origin, Transform or Compression rule that uses the country (IP geolocation, `ip.src.country`, `cf-ipcountry`). Cache rules are TASK-101's and are fine. |
| 2 | **Zero Trust** → **Access** → **Applications** | No application on `flowersoverseas.com` or `www.flowersoverseas.com`: production is never behind Access. |
| 3 | Same page | Staging and PR environments: either an Access application on their host names, or none. With none, the basic-auth check in `src/proxy.ts` is the wall, and the `preview` job's 401 proves it. |
| 4 | **Workers Routes**, and **Rules** → **Snippets** | No Worker route and no Snippet on the zone. (Snippets are not offered on the free plan.) |
| 5 | **AI Crawl Control** | No crawler set to **Block** and no **Charge** (pay-per-crawl) on any crawler; **Bot Preference Sync** / managed `robots.txt` off on the overview. |

Record the result as one dated bullet in `docs/tasks/TASK-100.md` (or tell the orchestrator): for
each of the five, what you saw. Anything other than the right-hand column: switch it off (or delete
the rule), then record what you changed.

## Founder steps in the Cloudflare and Railway dashboards

**Why.** `config/cloudflare/edge.json` declares the DNS records and the rules the site needs at
the Cloudflare edge (spec 040 §5.4; TASK-101). The token from Z1 can read DNS but holds no scope
for rules (spec 040 §14 A5 keeps it to five), so you make these changes by hand, once.
`pnpm cloudflare:check` then compares the zone with the file. Every line it prints names the step
below that fixes it (`founder step E2`, for example). Every value to type comes from the
repository or from the Railway screen; nothing here is to be made up.

**Now, for staging (about 30 minutes, most of it waiting for Railway):**

E1. Railway → project `flowers-overseas` → environment **staging** → service `web` →
**Settings** → **Public Networking** → **+ Custom Domain**. Type `staging.flowersoverseas.com`
and add it. Railway shows two records: a **CNAME** whose value ends in `.up.railway.app`, and a
**TXT**. Keep this page open.

E2. Cloudflare → **flowersoverseas.com** → **DNS** → **Records** → **Add record**. Type
`CNAME`, Name `staging`, Target: the CNAME value from E1, Proxy status **off** (grey cloud,
"DNS only"), TTL Auto. Save. Add a second record: Type `TXT`, Name and Content exactly as
Railway shows them (use Railway's copy buttons). Save. Wait until Railway shows a green check next
to `staging.flowersoverseas.com` (Railway says it issues the certificate within an hour). Then
edit the `staging` CNAME, switch Proxy status **on** (orange cloud), and save. Grey first,
because Railway can only issue its certificate while the record points straight at it, and the
zone checks that certificate (SSL Full (strict), Z3).

E3. Check it: open `https://staging.flowersoverseas.com/api/health` in a browser. You should see
`"status":"ok"` and `"appEnv":"staging"`. If you see a Cloudflare error page numbered 526 or
525 instead, switch the CNAME back to grey and tell the orchestrator (TASK-101 escalation E-3).

E4. Cloudflare → **flowersoverseas.com** → **Caching** → **Cache Rules** → **Create rule**.
Rule name `fo: bypass dynamic paths`. Under _If incoming requests match_, choose **Custom filter
expression**, click **Edit expression**, and paste this one line exactly:

```text
(starts_with(http.request.uri.path, "/api/") or starts_with(http.request.uri.path, "/checkout") or starts_with(http.request.uri.path, "/account") or starts_with(http.request.uri.path, "/admin") or starts_with(http.request.uri.path, "/vendor") or starts_with(http.request.uri.path, "/track") or starts_with(http.request.uri.path, "/en/api/") or starts_with(http.request.uri.path, "/en/checkout") or starts_with(http.request.uri.path, "/en/account") or starts_with(http.request.uri.path, "/en/admin") or starts_with(http.request.uri.path, "/en/vendor") or starts_with(http.request.uri.path, "/en/track") or starts_with(http.request.uri.path, "/en-gb/api/") or starts_with(http.request.uri.path, "/en-gb/checkout") or starts_with(http.request.uri.path, "/en-gb/account") or starts_with(http.request.uri.path, "/en-gb/admin") or starts_with(http.request.uri.path, "/en-gb/vendor") or starts_with(http.request.uri.path, "/en-gb/track") or starts_with(http.request.uri.path, "/de/api/") or starts_with(http.request.uri.path, "/de/checkout") or starts_with(http.request.uri.path, "/de/account") or starts_with(http.request.uri.path, "/de/admin") or starts_with(http.request.uri.path, "/de/vendor") or starts_with(http.request.uri.path, "/de/track") or starts_with(http.request.uri.path, "/pl/api/") or starts_with(http.request.uri.path, "/pl/checkout") or starts_with(http.request.uri.path, "/pl/account") or starts_with(http.request.uri.path, "/pl/admin") or starts_with(http.request.uri.path, "/pl/vendor") or starts_with(http.request.uri.path, "/pl/track") or starts_with(http.request.uri.path, "/en-XA/api/") or starts_with(http.request.uri.path, "/en-XA/checkout") or starts_with(http.request.uri.path, "/en-XA/account") or starts_with(http.request.uri.path, "/en-XA/admin") or starts_with(http.request.uri.path, "/en-XA/vendor") or starts_with(http.request.uri.path, "/en-XA/track") or starts_with(http.request.uri.path, "/ar-XB/api/") or starts_with(http.request.uri.path, "/ar-XB/checkout") or starts_with(http.request.uri.path, "/ar-XB/account") or starts_with(http.request.uri.path, "/ar-XB/admin") or starts_with(http.request.uri.path, "/ar-XB/vendor") or starts_with(http.request.uri.path, "/ar-XB/track"))
```

Under _Then_, **Cache eligibility**: **Bypass cache**. Click **Deploy**. If a rule for
`media.flowersoverseas.com` is already in the list, leave it; this rule must be the **last** one
in the list.

E5. Cloudflare → **flowersoverseas.com** → **Security** → **WAF** → **Rate limiting rules** →
**Create rule**. Rule name `fo: api rate limit`. Click **Edit expression** and paste:

```text
(starts_with(http.request.uri.path, "/api/"))
```

_With the same characteristics_: **IP**. _When rate exceeds_: **10** requests per **10 seconds**.
_Then take action_: **Block**, for **10 seconds**. Click **Deploy**. The Free plan offers only the
10-second period and the path field, so this is spec 040's "60 a minute on `/api/`" in the
plan's terms (TASK-101 escalation E-2). Pages are never counted.

E6. Look, and write down what you see in `docs/tasks/TASK-101.md` (or tell the orchestrator):
**Caching** → **Cache Rules** lists `fo: bypass dynamic paths` last and no rule called "Cache
everything"; **Rules** → **Redirect Rules** has no rule yet (C2 adds one at the cutover);
**Security** → **WAF** → **Rate limiting rules** shows only `fo: api rate limit`; **Rules** →
**Transform Rules** → **Modify Response Header** is empty. Nothing in any rule mentions a country.
This is how the rules are checked until the token can read them: today `pnpm cloudflare:check`
prints them as `unverified`.

E7. From your shell, with the token exported as in Z3, run `pnpm cloudflare:check; echo "exit $?"`.
Expected: the zone line `… declared values match …`, two lines starting `pending cutover (TASK-104)`
for the apex and `www`, four lines starting `unverified`, then
`cloudflare:check: the edge matches config/cloudflare/edge.json (6 notes above)` and `exit 0`.
Then the edge tests. They only read staging, and the last one makes this computer's address wait
10 seconds on `/api/`:

```bash
read -rs STAGING_BASIC_AUTH && export STAGING_BASIC_AUTH   # paste user:password from your password manager, then Enter
STAGING_URL=https://staging.flowersoverseas.com \
STAGING_ORIGIN_URL=https://<staging web service's Railway domain: Railway → staging → web → Settings → Public Networking> \
  pnpm exec playwright test --project=e2e-desktop tests/e2e/cloudflare-edge.spec.ts
unset STAGING_BASIC_AUTH
```

Paste the summary (passed, skipped, failed) into `docs/tasks/TASK-101.md`.

**At the cutover only (TASK-104, never before: the apex then stops showing the GoDaddy page):**

C1. Cache Rules → **Create rule**. Rule name `fo: cache documents`. **Edit expression**:

```text
(http.host eq "flowersoverseas.com")
```

**Cache eligibility**: **Eligible for cache**. **Edge TTL**: _Use cache-control header if present,
use default Cloudflare caching behavior if not_. **Browser TTL**: _Respect origin TTL_. Change
nothing else (no cache key option). **Deploy**, then drag `fo: bypass dynamic paths` back to
the bottom of the list.

C2. **Rules** → **Redirect Rules** → **Create rule**. Rule name `fo: www to apex`. **Edit
expression**: `(http.host eq "www.flowersoverseas.com")`. Then **URL redirect**, type **Dynamic**, expression
`concat("https://flowersoverseas.com", http.request.uri.path)`, status code **301**, **Preserve query string** on. **Deploy**.

C3. In Railway, environment **production**, service `web`, add the custom domains
`flowersoverseas.com` and `www.flowersoverseas.com` as in E1. In Cloudflare **DNS**, delete
every A, AAAA and CNAME record named `flowersoverseas.com` or `www` (the GoDaddy ones), then
add the CNAME and TXT records Railway shows, grey first and orange after the green check, as in
E2. Keep the `_dmarc` TXT record. TASK-104 then sets `cutover.state` to `done` in
`config/cloudflare/edge.json`, and from then on `pnpm cloudflare:check` fails on any
GoDaddy record left at either name.

## Production (the `web` service on `release`)

**Why.** Production is the same image as staging with a different variable set, and it deploys only
from the `release` branch, so a merge to `main` never reaches the public site.

Production `web` exists and serves the apex ("What is live today"). If it ever has to be made
again, do step 1 with three differences, then steps 2 and 4:

1. Environment **production**, not staging. **Source** branch `release` from the start, never
   `main` (F1). Config as code `config/railway.json`, as on staging.
2. Variables: the step 2 block with these values changed, and nothing else:

   ```dotenv
   APP_ENV=production
   NEXT_PUBLIC_APP_ENV=production
   NEXT_PUBLIC_SITE_URL=https://flowersoverseas.com
   DATABASE_URL=<Neon → branch `production` → pooled connection string, a login that is a member of `app_web` only>
   DATABASE_URL_UNPOOLED=<Neon → branch `production` → direct connection string, the owner login>
   NEON_BRANCH=production
   ```

   plus `R2_PRIVATE_BUCKET` ("R2 buckets" below). **No `STAGING_BASIC_AUTH`**: the public site has
   no wall, and `railway:check --env production` reports the key as unexpected (AC-25).
3. **The runtime login is `app_web` only.** The `DATABASE_URL` login must not be a member of
   `app_owner`. Migration `0001` grants the migration login both roles; a runtime login holding
   both could `SET ROLE app_owner`, so one SQL injection would become an owner session. In Neon,
   make a separate login for `DATABASE_URL`, grant it `app_web` alone, and keep the owner login for
   `DATABASE_URL_UNPOOLED`, which only the pre-deploy migration uses. Founder confirms which login
   production's `DATABASE_URL` uses today.

**How a release reaches production.** Only through `/launch production` (`.claude/agents/launch.md`):
the launch agent gates one named commit on staging and reports `RELEASE: READY <sha> (release at
<old-sha>)`; the orchestrator then runs

```bash
pnpm release:promote --sha <sha> --expect <old-sha>
```

which fast-forwards `release` to exactly that commit, with a lease, and Railway builds production
from it. `pnpm release:status` prints `invariant: ok` when production's `/api/health` `commit`
equals `release`. The shell guard refuses `release:promote`, `release:rollback` and any `git push`
to `release` inside an agent's subagent (spec 040 AC-40).

## R2 buckets (ADR-0015, spec 006 §2.6)

Three buckets in Cloudflare R2, all in the **EU jurisdiction**, one scoped token
(`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`) that reaches all three:

| Variable | Bucket | Access | Holds |
|---|---|---|---|
| `R2_BUCKET` | `flowersoverseas-media` | public, through `R2_PUBLIC_BASE_URL` | product and editorial imagery |
| `R2_BACKUPS_BUCKET` | `flowersoverseas-backups` | private, 30-day lifecycle rule | nightly `pg_dump` artefacts |
| `R2_PRIVATE_BUCKET` | `flowersoverseas-private` | private: no public access, no custom domain, no lifecycle rule | uploaded originals, delivery photographs, florist files and invoices (`src/lib/storage-r2.ts`) |

`R2_PRIVATE_BUCKET` is not in the step 2 paste block because `.env.example` lists it as optional:
absent or blank, every private write is refused, never sent to the public bucket. **Set it before
PR 730 (TASK-567) merges**, which makes it required at server start on `staging` and `production`:
without it, the next deploy never passes its healthcheck.

Founder steps, about 10 minutes:

1. Cloudflare → **R2** → **Overview**. If `flowersoverseas-private` is not in the list: **Create
   bucket**, name `flowersoverseas-private`, location **Specify jurisdiction** → **European
   Union**. Leave public access off; add no custom domain and no lifecycle rule.
2. R2 → **Manage API tokens** → the token whose id is `R2_ACCESS_KEY_ID`: its bucket list must
   include `flowersoverseas-private` (or the token covers all buckets of the account). Edit it if
   not; the secret does not change.
3. Railway → **staging** → `web` → **Variables** → add `R2_PRIVATE_BUCKET=flowersoverseas-private`.
   Then the same on **production**. Each redeploys the service once.
4. Tell the orchestrator "bucket is set", which releases PR 730.

## Health endpoint and uptime monitor (spec 040 AC-31, §11)

`GET /api/health` is open on every environment (the one path outside the staging wall), makes no
database call, and answers 200 with `status`, `commit`, `appEnv` and `region`, plus the build's
version, FX date and CSP mode. It carries no personal data and no secret value. It is the Railway
healthcheck (`config/railway.json`), the CI preview probe, the `release:status` read and the
uptime monitor's target.

The uptime monitor is the founder's to create; nothing in this repository proves it exists:

1. A free monitor (UptimeRobot or Better Stack, spec 040 §11), 1-minute interval, **EU** probe
   location.
2. Two HTTP checks: `https://flowersoverseas.com/api/health` (expect 200 and the keyword
   `"status":"ok"`) and `https://flowersoverseas.com/en` (expect 200).
3. Alerts to the founder's email and WhatsApp (`plan/08` §7).
4. Record the provider and the two check URLs as one dated line in `docs/tasks/TASK-104.md`.

## Cutover checklist (spec 040 §12 step 6)

The cutover points `flowersoverseas.com` and `www` at Railway **production**, through Cloudflare.
The DNS part has happened ("What is live today"). Each line below is what is still owed, in the
order the spec puts it; tick it in `docs/tasks/TASK-104.md` as it is done. Nothing here lifts
`noindex`.

1. **DPAs (founder).** File both, as `docs/compliance/dpa-railway.md` and
   `docs/compliance/dpa-cloudflare.md` say: Railway's by DocuSign once the lawyer has said who
   the customer is (Grovant's workspace), Cloudflare's in its dashboard or by its DPA page. Save
   the executed copies as `dpa-railway.pdf` and `dpa-cloudflare.pdf` and flip both Status lines.
   Spec 040 §8 wanted this before the DNS change; it is overdue.
2. **Production `web` triggers on `release` (founder, a shell).** With the token from F5:
   `pnpm railway:check; echo "exit $?"`. The check passes when `pnpm railway:check` exits 0. While
   staging has no `worker` (TASK-103), the run exits 1 with the TASK-103 `EXPECTED RED` line only;
   any `production ·` line is a real failure. Paste the output into `docs/tasks/TASK-104.md`
   `## Result` (spec 040 T-44, AC-43).
3. **Runtime login (founder, Neon).** Production's `DATABASE_URL` login is a member of `app_web`
   only ("Production" step 3).
4. **`R2_PRIVATE_BUCKET` (founder, Railway).** Set on staging and production ("R2 buckets").
5. **DNS.** Apex and `www` point at Railway production, proxied: founder steps C1, C2 and C3
   above. Routing is seen working. Two things only the founder can confirm: the `fo: cache
   documents` rule (C1) exists, and no GoDaddy A, AAAA or CNAME record is left at either name.
   Then run `pnpm cloudflare:check; echo "exit $?"` with the token from Z1 and send the output to
   the orchestrator, who sets `cutover.state` to `done` in `config/cloudflare/edge.json` (a new
   task row: from then on the check fails on any leftover GoDaddy record).
6. **Verify (anyone, no credential):**

   ```bash
   curl -s https://flowersoverseas.com/api/health                  # "appEnv":"production", region europe-west4…
   curl -sI https://www.flowersoverseas.com/en | grep -i -E '^HTTP|^location'   # 301, location https://flowersoverseas.com/en
   curl -sI https://flowersoverseas.com/en | grep -i x-robots-tag   # noindex
   curl -s https://flowersoverseas.com/robots.txt                   # User-Agent: * / Disallow: /
   pnpm release:status                                              # invariant: ok
   ```

7. **`noindex` stays. Lifting it is TASK-096, on a different day**, on the founder's word, after
   `/seo-audit` passes against `NEXT_PUBLIC_SITE_URL=https://flowersoverseas.com` (spec 007 §12).
   It is never bundled with a DNS or hosting change: both touch the same records, and a mistake in
   one must not be read as the other.
8. **Rollback rehearsal (founder, T-43).** Once, on a quiet day: "Rollback" R1 on a known-good
   previous deployment, then R2 from your own terminal; `release:status` clean; production
   `commit` equals `release`. Record the time to the first 200 and the date in `TASKS.md`, and
   fill `Last tested` in `docs/runbooks/rollback.md`.

## Exit signal and the Vercel unlink (spec 040 §12 step 7, §13 Q5)

Vercel stays linked as a cold fallback until **all** of these hold. Record each as a dated line
in `docs/tasks/TASK-104.md`.

| # | Condition | Who | Today |
|---|---|---|---|
| X1 | staging and one PR environment green on the full suite through Cloudflare | CI, `ci:full` | open: staging deploys stuck since PR 596 |
| X2 | `cloudflare:check` and `railway:check` clean on three consecutive nightly runs | the `cloudflare-check` CI job nightly; `railway:check` from the founder's shell on three nights, as no CI job holds a Railway token | open |
| X3 | TTFB on a cache HIT under 150 ms from four of the five `plan/01` §7 PoPs | founder, the weekly synthetic curl set | open: needs C1 confirmed |
| X4 | both DPAs filed and RoPA row 2 updated | founder; row 2 is updated (TASK-104) | DPAs open |
| X5 | one rollback rehearsal recorded in `TASKS.md` | founder (checklist item 8) | open |

Then, the unlink:

1. Vercel → the `flowers-overseas` project → **Settings** → **Git** → **Disconnect**. The `Vercel`
   check stops appearing on pull requests. A permanently red deployment check is not left in
   place for anyone to learn to ignore.
2. Vercel → **Settings** → **Domains**: remove `flowersoverseas.com` and `www` if listed.
3. A new task row (code, not dashboard): delete `VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA` and their two
   `NEXT_PUBLIC_` mirrors from the Railway contract (`src/lib/railway.ts`, `.env.example`), so the
   declared key set equals the required one; drop Vercel from RoPA row 2, the cookie and privacy
   notices and `tests/unit/legal-pages.test.tsx`'s processor list in the same pull request; retire
   `vercel.json` and this file's pointer in `docs/runbooks/vercel-setup.md`.

## Rollback

Pick the route by what is wrong. Each is exact; none needs a code change.

| What is wrong | Route | Time |
|---|---|---|
| a deploy broke production | R1, then R2 | under five minutes for R1 |
| Cloudflare is breaking pages (526/525 errors, a rule gone wrong) | R3 | a few minutes |
| Railway itself is down for hours | R4, last resort | under an hour |
| a migration broke the database | "Rolling a migration back" in step 4 above | depends on the migration |

Deleting the `staging` service or environment has no user impact (§12's per-step rollback).

### R1. A bad deploy: redeploy the previous image

1. Railway → project `flowers-overseas` → environment switcher → **production** → `web` →
   **Deployments**.
2. The previous deployment that was **Active** is the one below the bad one; the release note of
   the bad promotion (`docs/releases/`, `## Rollback plan`) names its id and commit.
3. Its **⋮** menu → **Rollback** → confirm. Railway restores that image and its variables, with no
   build.
4. Wait for **Active**, then `curl -s https://flowersoverseas.com/api/health`: `commit` is the
   previous release.
5. Until R2 has run, change no production variable and redeploy nothing on production: either
   would rebuild from `release`, which still names the bad commit.

`docs/runbooks/rollback.md` is the long form, with how to find the deployment from the release
note.

### R2. Move `release` back

From your own terminal (an agent's subagent is refused by the shell guard):

```bash
cd ~/dev/flowers-overseas && git fetch origin
pnpm release:rollback --to <previous-release-sha> --expect <bad-sha>
pnpm release:status        # invariant: ok
```

It refuses and pushes nothing when `release` is not `<bad-sha>` or `--to` is not a previous
release. Then write a new note under `docs/releases/` recording the rollback, and open a fix task.

### R3. Cloudflare in the way: take the proxy out

1. Cloudflare → **flowersoverseas.com** → **DNS** → **Records**.
2. The `flowersoverseas.com` record → **Edit** → Proxy status **off** (grey cloud, "DNS only") →
   **Save**. The same for `www`.
3. Within about five minutes, visitors reach Railway directly with Railway's own certificate.
   While grey, the edge rules do not run: no cache, no rate limit, and `www` is served by Railway
   instead of redirected. `noindex` is the app's, so it stays.
4. If a browser shows a certificate error, switch both records back to orange at once and tell
   the orchestrator: Railway's certificate for the name is not valid.
5. Fix the cause (switch the feature off, delete the rule; `pnpm cloudflare:check` names what
   differs from the repository), then switch both records back to **orange** and run
   `pnpm cloudflare:check`.

### R4. Back to Vercel (spec 040 §12 step 6's rollback; last resort)

Only while Vercel is still linked (until the exit signal), and only when Railway cannot serve at
all. Know first what it gives you: the Vercel project has an empty variable store (its
`/api/health` answered 500 when last checked, `docs/runbooks/vercel-setup.md`), so pages that read
the database or a secret fail there. Tell the orchestrator before you start.

1. Vercel → the `flowers-overseas` project → **Settings** → **Domains** → add
   `flowersoverseas.com` and `www.flowersoverseas.com`. Vercel shows the record each needs.
2. Cloudflare → **DNS** → **Records**: edit the `flowersoverseas.com` and `www` records to the
   values Vercel shows, Proxy status **off** (grey). Save.
3. Wait for Vercel's Domains screen to show both as valid, then `curl -sI https://flowersoverseas.com`.

To come back: Railway → **production** → `web` → **Settings** → **Public Networking** shows the
CNAME targets for both names. Put them back in Cloudflare DNS, grey, wait for Railway's green
check, then orange, as in E2 and C3.
