# Runbook — local setup, clean clone to running app

Owner: founder / any contributor. Spec: `specs/001-repo-dev-os-bootstrap.md` §2 "Documentation and
ledger", AC-30 / T-31 (`plan/12` §9: under 15 minutes). The short version lives in `README.md`
"Local setup"; this runbook is the long one, with the output each step should print and what to do
when it prints something else.

Target: **under 15 minutes** on a machine that already has git and a Node version manager, most of
it `pnpm install`. Nothing here needs a database, a Cloudflare account, a Vercel account or any
real credential: the `.env.example` placeholders are syntactically valid on purpose (spec 001 §13
Q10), so a clean clone builds and runs offline apart from the package registry. Real Neon and R2
credentials are needed only once you run migrations, the seed or the storage seam — §3.1 below.

## 1. Prerequisites

| Tool | Version | Install |
|---|---|---|
| Node | 24 (the major in `.node-version` / `.nvmrc`; `engines` accepts `>=24`) | `fnm use` / `nvm use`, or `brew install node@24` |
| pnpm | 12.3.4 (pinned by `packageManager`) | `corepack enable` on Node 24, else `brew install pnpm` |
| git | any current | — |
| `gh` | any current | `brew install gh`, then `gh auth login` — needed for PRs and `pnpm branch-protection` |
| `python3` | 3.9+ | preinstalled on macOS; the PreToolUse guard parses its payload with it |
| Claude Code | v2.1.246 or later | `claude update` — older versions stop an agent at its `maxTurns` without marking its output *partial* (spec 001 §14 A19 AC-45) |
| gitleaks | 8.x (optional locally) | `brew install gitleaks` — without it `pnpm test` skips 5 secret-scanning tests |

```bash
node -v    # v24.x (v26 also works: engines is >=24)
pnpm -v    # 12.3.4
```

## 2. Clone and install

```bash
git clone https://github.com/itsahmeds/flowers-overseas.git
cd flowers-overseas
pnpm install --frozen-lockfile
```

Expected tail:

```
Done in 30s using pnpm v12.3.4
```

`pnpm install` also runs `prepare` → `husky`, which installs the pre-commit hook (lint-staged +
`tsc --noEmit`) and the commit-msg hook (commitlint). If you skipped it with `--ignore-scripts`,
run `pnpm exec husky` before your first commit or the hooks are silently absent.

## 3. Environment

```bash
cp .env.example .env.local
```

That is enough to build and run. Every key is documented in `.env.example` itself (purpose · where
the real value lives · secret or not), and `src/lib/env.ts` validates the set at build time. Check
the file and the schema still agree in both directions at any time:

```bash
pnpm env:check
# env:check: .env.example and the zod schema agree on 29 keys
pnpm env:check --file .env.local
```

The placeholders are accepted in `development` and `test` **only**. In `preview` and `production`
the schema refuses them, names the offending keys and prints no value — since spec 002 (TASK-013)
there is no opt-out, because Neon and R2 now exist to point at (spec 002 AC-2).

### 3.1 Real credentials: Neon (Frankfurt) and Cloudflare R2 (EU)

Needed for `db:migrate`, `db:seed`, `db:check` and anything that touches object storage; **not**
needed for `pnpm dev`, `pnpm test` or `pnpm build`.

| Key | Where it comes from |
|---|---|
| `DATABASE_URL` | Neon → project `old-moon-05172629`, branch `production` (Frankfurt, `aws-eu-central-1`) → Connection string → **Pooled** |
| `DATABASE_URL_UNPOOLED` | the same dialog → **Direct** connection. Migrations, `db:check`, pg-boss and the backup job use this one; a transaction-mode pooler cannot run them |
| `R2_ACCOUNT_ID` / `R2_S3_ENDPOINT` | Cloudflare → R2 → account details. The endpoint is `https://<account-id>.eu.r2.cloudflarestorage.com`, so the id is its 32-hex prefix |
| `R2_BUCKET` / `R2_BACKUPS_BUCKET` | `flowersoverseas-media` (public media) and `flowersoverseas-backups` (private, 30-day lifecycle). Both are **EU-jurisdiction** buckets — that is chosen at creation and cannot be changed afterwards |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | Cloudflare → R2 → API tokens → the scoped `flowersoverseas-app` token (object read/write on both buckets). The secret is shown **once**; if it is lost, roll the token rather than guessing |
| `R2_PUBLIC_BASE_URL` | R2 → media bucket → Public access; the `https://pub-….r2.dev` development URL until a CDN hostname exists |
| `NEON_API_KEY` / `NEON_PROJECT_ID` / `NEON_BRANCH` | optional: the daily usage probe degrades to one `info` line without them |
| `INTERNAL_CRON_SECRET` | generate your own: `openssl rand -hex 32` |

Rules that are not negotiable: the database is **Frankfurt** and the buckets are **EU
jurisdiction** (both are recorded processors in `docs/compliance/ropa.md`); the backups bucket is
never public; and no value from `.env.local` is ever pasted into a chat, a log, an issue or a
commit — `.env*.local` is git-ignored and gitleaks scans every push.

For a contributor whose Vercel project is linked (`vercel link` — founder only, see
`docs/runbooks/vercel-setup.md`), the real values come from the env store instead:

```bash
vercel env pull .env.local          # development environment by default
vercel env pull .env.local --environment=preview
```

`vercel env pull` is **optional** while no code path reaches the database, Stripe, Resend or
Sentry, because the placeholders behave identically. Once you need the real Neon and R2 values it
is the normal path, and `.env*.local` is git-ignored either way.

## 4. Run it

```bash
pnpm dev
```

Expected:

```
▲ Next.js 16.3.4
- Local:   http://localhost:3000
✓ Ready in 1.2s
```

Then, in a second shell:

```bash
curl -s http://localhost:3000/api/health
# {"status":"ok","version":"dev","env":"development"}

curl -sI http://localhost:3000/api/health | grep -iE 'cache-control|x-robots-tag|x-request-id'
# cache-control: no-store
# x-robots-tag: noindex
# x-request-id: 6f9…  (UUID v4, echoed when you send your own)
```

`/` renders an intentionally empty, `noindex` shell — no header, no copy, no fonts (spec 001 §5.3);
spec 003 and 004 fill it. `pnpm build && pnpm start` runs the production build if you need to check
the production-only response headers; it needs the secrets of §4.1 first.

### 4.1 The production server on a laptop (`pnpm start`)

`pnpm dev` signs with named development keys wherever a secret is blank. `pnpm start` runs with
`NODE_ENV=production`, and every resolver refuses the development key there, even with `APP_ENV`
blank: admin sign-in throws `EnvValidationError` naming `AUTH_SECRET`, the checkout refuses with
`quote_signing_unavailable`, and so on. Before `pnpm start`, put your own random values for these
keys in the worktree's `.env.local` (never the main checkout's, which holds the real environment):

| Key | Value | Without it |
|---|---|---|
| `AUTH_SECRET` | `openssl rand -hex 32` | admin and florist sign-in fail |
| `QUOTE_SIGNING_SECRET` | `openssl rand -hex 32` | the checkout refuses every quote |
| `SIGNED_LINK_SECRET` | `openssl rand -hex 32` | tracking, invoice and privacy links fail |
| `REVIEW_TOKEN_SECRET` | `openssl rand -hex 32` | review links fail |
| `CONTACT_HMAC_SECRET` | `openssl rand -hex 32` | basket reminders are skipped |
| `FINGERPRINT_HMAC_KEY` | `openssl rand -hex 32` | referral card checks are skipped |
| `RISK_HASH_KEY` | `openssl rand -base64 32` (**base64**, exactly 32 bytes; a hex key fails boot) | fraud pre-checks are skipped |
| `OPS_ALERT_EMAIL` | an address you read (the script below asks for it) | ops messages throw |
| `MAILER` | `capture` | sign-in mail goes to Resend, which has no key here |

```bash
for k in AUTH_SECRET QUOTE_SIGNING_SECRET SIGNED_LINK_SECRET REVIEW_TOKEN_SECRET \
         CONTACT_HMAC_SECRET FINGERPRINT_HMAC_KEY; do
  echo "$k=$(openssl rand -hex 32)" >> .env.local
done
echo "RISK_HASH_KEY=$(openssl rand -base64 32)" >> .env.local
printf 'Ops alert address: '; read -r ops_alert_email
printf 'OPS_ALERT_EMAIL=%s\nMAILER=capture\n' "$ops_alert_email" >> .env.local
```

`.env.example` lists these keys blank; appending after `cp .env.example .env.local` works because
the last line for a key wins when the file is read. Captured mail is read from
`GET /api/internal/mail-capture`. Run `pnpm start` inside the build slot and stop it by its PID.

## 5. Verify the gates and the task guard

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm format:check && pnpm check-layout \
  && pnpm codebase:map --check && pnpm specs:index --check && pnpm tasks:check
```

The dev OS itself is testable, and worth exercising once so its failure mode is familiar:

```bash
.claude/bin/task.sh show      # prints the active task or "no active task"
.claude/bin/task.sh set TASK-999   # exits 1: "not found in TASKS.md"
pnpm dev-os:check             # runs the guard/task.sh/Stop-hook checks against temp projects
pnpm codebase:map             # rewrites docs/codebase-map.md (index) and docs/codebase-map/*.md after adding a module, route or script
pnpm tasks:brief TASK-086     # scaffolds docs/tasks/TASK-086.md from the template
```

Inside a Claude Code session, an `Edit` or `Write` under `src/ app/ supabase/ emails/ seed/ tests/`
with no active task is **denied** by `.claude/hooks/task-guard.sh` with a reason containing
`no task is active`. That is not a bug: set the task first with
`.claude/bin/task.sh set TASK-NNN` (the row must already exist in `TASKS.md`), and clear it when
the PR is open. `pnpm dev-os:check` never touches this repository's real
`.claude/state/active-task`.

Every agent file except `orchestrator.md` declares a `maxTurns` turn cap (spec 001 §13 Q11). There
is no minutes field, so a clock is built from hooks: `.claude/hooks/agent-clock.sh` runs on
`SubagentStart` (writes `.claude/state/agent-clock/<agent_id>`), `SubagentStop` (removes it) and
every `PreToolUse`. Once a subagent passes its role's ceiling (180 min for the implementers,
designer, spec writer, launch and SEO auditor; 30 for the reviewer, breaker and advisor), every
tool call outside the save set is denied with `time limit for <role> (<n> min) reached: save,
clean up and report partial`. The save set still commits and pushes (`git -C <dir>`, not `cd`),
posts a verdict (`gh pr comment`, `gh pr review`, `gh pr edit --body-file`), opens a draft PR,
releases the build slot, writes a body file with `Write` or `cat >` into `$TMPDIR` or the session
scratchpad, and writes `docs/tasks/` and `docs/advice/`. It fails open on any error. Kill switch:
remove its three entries from `.claude/settings.json`.

## 6. Common failures

| Symptom | Cause | Fix |
|---|---|---|
| `corepack: command not found`, or Corepack refuses to run | Corepack was unbundled from Node 25+ | `brew install pnpm` (or `npm i -g corepack`); the `packageManager` pin still applies |
| `ERR_PNPM_BAD_PM_VERSION` | a globally installed pnpm older than 12.3.4 | `corepack use pnpm@12.3.4`, or upgrade the Homebrew pnpm |
| `ERR_PNPM_OUTDATED_LOCKFILE` | `package.json` and the lockfile disagree | you are on a stale branch: `git pull`, then `pnpm install` |
| Build fails with `invalid environment variables` and a key name | `.env.local` missing or missing that key | `cp .env.example .env.local`. The error prints the **variable name only, never a value** — by design (AC-10) |
| `pnpm test` reports `5 skipped` | gitleaks is not installed | expected locally; `brew install gitleaks` to run them, and the `audit` CI job always does |
| Claude Code refuses to edit a file under `src/` | the PreToolUse guard, no active task | `.claude/bin/task.sh set TASK-NNN` (§5) |
| A subagent's tool call is denied with `time limit for <role> (<n> min) reached` | the agent clock (§5): the role's ceiling has passed | expected: the agent saves, cleans up and reports partial; the orchestrator resumes it or sends a finisher |
| `pnpm lighthouse` fails with `NO_FCP` | `/` paints nothing yet | expected until spec 004; the CI job is informational (`continue-on-error: true`, spec 001 §13 Q4) |
| `pnpm lint:fixtures` "fails" | it is supposed to | `tests/fixtures/lint/` violates the custom rules on purpose; exit 1 with a list of files is the pass condition |
| Playwright: `browserType.launch: Executable doesn't exist` | browsers not downloaded | `pnpm exec playwright install chromium` |
| `pnpm branch-protection` exits 1 with `UNAVAILABLE ON THIS PLAN` | private repo on GitHub Free | expected; see `docs/runbooks/branch-protection.md` §0 |
| `pnpm test:integration` reports everything skipped | no schema until spec 002 | expected (spec 001 AC-16) |

### 6.1 Reproducing the case-variant cache defect on a Mac (TASK-247)

Only a case-insensitive volume (macOS APFS) can show it; CI and Railway run case-sensitive Linux.
`tests/e2e/case-variant-cache.spec.ts` goes red on the old code only against a build whose
prerenders are past their revalidate window, so make one by hand, inside the build slot, in a
scratch worktree (`git worktree add --detach ../fo-repro-247 origin/main`), never the main
checkout. The main checkout's `.env.local` holds the founder's real environment, including the
production database URL, so it must never be overwritten or built against: the copy below only
runs where no `.env.local` exists.

```sh
cd ../fo-repro-247 && pnpm install
[ -e .env.local ] || cp .env.example .env.local
pnpm build
# stand in for a server that has been up for over an hour: age every prerender by two hours
find .next/server/app -type f \( -name '*.html' -o -name '*.meta' -o -name '*.rsc' \) -exec touch -A -020000 {} +
rm -rf .next/server/route-cache            # runtime entries from an earlier run
node node_modules/next/dist/bin/next start -p 3247 &   # note the PID; stop it by that PID
PLAYWRIGHT_BASE_URL=http://localhost:3247 pnpm exec playwright test tests/e2e/case-variant-cache.spec.ts --project=e2e-desktop
```

With the guard in `src/lib/csp-cache-handler.ts` disabled the run fails at
`/EN (round 1)`: 404 expected, 200 received (the real page under a second URL), and after a
restart `/en` itself answers 404. With the guard in place it passes. Delete `.next` afterwards: a
poisoned `route-cache` entry survives restarts.

Still stuck: `README.md` "Troubleshooting" has the same list in short form, and
`docs/architecture.md` §4 lists everything spec 001 deliberately left undone.
