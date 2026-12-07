# Runbook: the database

| Field | Value |
|---|---|
| For | Connecting, migrating, rolling back, backups and restores, Neon branches, the compute cap |
| Spec | 002 (AC-24, AC-25, AC-30, AC-31), ADR-0015 |
| Alerts | [`database-limits`](database-limits.md) (`db.usage_high`, `db.backup_failed`) |
| Last restore drill | not yet run: see [Restore drill record](#restore-drill-record) |

Postgres 16 on Neon, Frankfurt (`eu-central-1`). Two connection strings, both in the env contract
(`.env.example`, `src/lib/env.schema.ts`):

- `DATABASE_URL` is the **pooled** one (PgBouncer, transaction mode): web requests only, one short
  transaction each (`withDbContext`).
- `DATABASE_URL_UNPOOLED` is the **direct** one: migrations, `db:check`, pg-boss, the seed and the
  backup workflow (spec 002 §13 Q6).

Nothing here uses an extension, an `enum`, `citext` or a custom collation, so the whole database
moves to any stock Postgres 16 with `pg_dump` and `pg_restore` (ADR-0015; proven on every CI run by
`tests/integration/backup-restore.test.ts`).

## Connect

```sh
psql "$DATABASE_URL_UNPOOLED"
```

Never paste a connection string into a ticket, a log or a chat. Agents never use `.env.local`'s
URL: their tests run against a scratch database on a local server only.

## Generate, migrate, roll back one migration

| Do | Command |
|---|---|
| Write a migration from a schema change | `pnpm db:generate`, then add the `.down.sql` beside it (every migration has one; `db:check` fails without) |
| Apply every pending migration | `pnpm db:migrate` |
| Roll back the newest migration | `pnpm db:rollback --to <the version before it>` (for example `--to 0068` undoes `0069`) |
| See what a rollback would do | add `--dry-run` |
| Check the database against the code | `pnpm db:check` |

### Rollback order

A migration that broke production is undone in this order, and no other:

1. **Stop the worker** (Railway, `worker` service, scale to zero) so no job writes while the
   schema moves.
2. **Roll back** the migration: `pnpm db:rollback --to <previous version>` over the direct URL.
3. **Redeploy** the release before the migration ([rollback](rollback.md)).
4. **Verify**: `GET /api/internal/db-health` with the secret header answers `latest_migration`
   equal to the version you rolled back to. Then start the worker again.

## Backups

`.github/workflows/db-backup.yml` runs every night at 02:30 UTC:

1. `pnpm db:backup manifest` counts five tables (`country`, `product`, `country_price`,
   `fulfillment_partner`, `order_transition`) in the source;
2. `pg_dump -Fc` over the direct URL;
3. the dump and its manifest go to the private backups bucket under
   `backups/YYYY/MM/DD/flowers-overseas-YYYYMMDDTHHMMSSZ.dump`;
4. the bucket's 30-day expiry rule is checked, and an unsigned read of the new object must be
   refused;
5. `db.backup_verify`: the newest dump is restored into the job's own Postgres 16 and the five
   counts must equal the manifest's. A pass writes one `audit_log` row (`db.backup_verified`);
   admin's backup warning reads it.

A failure turns the run red (GitHub mails you), writes a `::warning::` line and, with `SENTRY_DSN`
set, sends one Sentry message tagged `signal=db.backup_verify`.

**A dry run**: Actions, `db-backup`, "Run workflow" with `dry_run` ticked (the default). It writes
under `backups-test/` and records nothing. Without the secrets below it still runs the whole dump,
restore and count path on a database it migrates and seeds itself.

### Founder setup (once)

1. Cloudflare R2: a **private** bucket for backups, jurisdiction **EU**, public access off, no
   custom domain. Its name goes in `R2_BACKUPS_BUCKET`.
2. On that bucket, a lifecycle rule: **delete objects 30 days after upload**, all prefixes.
3. An R2 API token with **Object Read & Write on that bucket only**.
4. GitHub, repository secrets (Settings, Secrets and variables, Actions):
   `DATABASE_URL_UNPOOLED` (production's direct URL), `R2_BACKUPS_BUCKET`, `R2_S3_ENDPOINT`
   (`https://<account id>.eu.r2.cloudflarestorage.com`), `R2_BACKUPS_ACCESS_KEY_ID`,
   `R2_BACKUPS_SECRET_ACCESS_KEY`, and optionally `SENTRY_DSN`.
5. Run the workflow once by hand with `dry_run` off and check its summary.

The dump holds personal data once real orders exist (`docs/compliance/ropa.md`): it never leaves
the private bucket and the job's own runner.

## Restore a dump

Into any Postgres 16 (a Neon branch, a Hetzner box, a laptop container):

```sh
# 1. Download the dump and its manifest from the backups bucket (Cloudflare dashboard, or
#    `aws s3 cp` with the R2 endpoint). Pick the newest key under backups/.
# 2. The roles are cluster-wide, so a dump does not carry them. Create them once per cluster:
psql "$TARGET" <<'SQL'
DO $$
DECLARE name text;
BEGIN
  FOREACH name IN ARRAY ARRAY['app_owner', 'app_web', 'app_build'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = name) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS', name);
    END IF;
  END LOOP;
END
$$;
SQL
# 3. Restore into an empty database:
pg_restore --no-owner --exit-on-error -d "$TARGET" flowers-overseas-….dump
# 4. Check it:
SCRATCH_DATABASE_URL="$TARGET" pnpm db:backup verify --manifest flowers-overseas-….manifest.json --no-record
DATABASE_URL_UNPOOLED="$TARGET" pnpm db:check
```

`--no-owner` makes the restoring user own everything. The grants to `app_web` and `app_build` are
restored, which a copy that will serve the site needs. If `pg_restore` stops on a grant to a role
only Neon has (such as `neon_superuser`), create that role on the target as `NOLOGIN` and run it
again into a fresh database. The workflow adds `--no-privileges` because its copy is only counted
and then thrown away.

### Restore drill record

The drill (AC-30, T-30): restore last night's dump into a fresh Neon branch or a local Postgres 16
by the steps above, then add a row.

| When (UTC) | Dump key | Duration | country / product / country_price / fulfillment_partner / order_transition | By |
|---|---|---|---|---|
| not yet run | | | | |

## Neon branches

- Create: Neon console, project, Branches, "Create branch" from `main` (or
  `neonctl branches create --name <name>`). Its direct URL is on the branch's Connect panel.
- Drop: the same page, "Delete", or `neonctl branches delete <name>`. A branch left running uses the
  same compute allowance as production.
- Staging runs on its own branch (`NEON_BRANCH`); per-PR branches are not used in Phase 0
  (spec 002 §13 Q5).

## Near the compute cap

The Free plan gives a project 100 CU-hours a month and 1 GB of storage (neon.com/pricing, read
2026-12-08). `neon.usage_probe` writes one `db_usage_sample` row a day and warns at 70 % and 90 %;
the ops monitor raises `db.usage_high` from the same row. Without `NEON_API_KEY` and
`NEON_PROJECT_ID` it logs one `info` line and writes nothing. At 90 %, choose (ADR-0015): delete or
idle preview branches, move to a paid plan, or move the database (a dump and a restore, above).

## Cold start

Neon suspends an idle compute after five minutes; the first query after that waits about half a
second to a second while it wakes. A Lighthouse or latency run that starts on a cold database reads
slow for that first request only: warm it with one request first, or read the second run.
`/api/health` never queries the database, so monitors never wake it.

## Mutation to cache-tag invalidation

Cached pages make no query on a hit (spec 002 §5.4). A write that changes what a page shows calls
`invalidate()` (`src/lib/cache.ts`) with that page's tags, after its transaction commits:

| Mutation | Tags |
|---|---|
| Country status, content or delivery facts | `corridor:{iso2}`, `corridor:{iso2}:{locale}`, `delivery:{iso2}`, `sitemap` |
| Product, its translation, its media or its price in a country | `catalog:{iso2}`, `catalog:{iso2}:{locale}`, the product's page tags, `sitemap` |
| Home content for a locale | `home:{locale}` |
| A hub page for a locale | `hub:{locale}`, `sitemap` |
| A review published, hidden or redacted | `reviews`, `info:reviews` |
| Referral settings | `referrals:settings` |

The builders are `corridorCacheTags`, `deliveryCacheTag`, `localeCatalogCacheTag`, `homeCacheTag`,
`hubCacheTags` and the constants beside them; use them rather than writing a tag by hand.
