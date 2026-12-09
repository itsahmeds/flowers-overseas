# Flowers Overseas

## What this is

International flower **relay** for Europe (`flowersoverseas.com`). A buyer in one country orders
for a recipient in another; a vetted local florist makes and delivers; we own the brand, the
payment, the customer and the quality promise. We ship nothing — the product is trust plus
routing.

- The plan: `plan/00-summary.md` (executive summary) through `plan/13-open-questions.md`.
- The rules every contributor and agent follows: `CLAUDE.md`.
- The decisions and why: `docs/adr/`, indexed in `docs/decisions-log.md`.
- The system as wired today: `docs/architecture.md`.

Phase 0 status: the repository and dev-OS bootstrap (`specs/001-repo-dev-os-bootstrap.md`) plus
the i18n foundation (`specs/003-i18n-foundation.md`). Four locale URLs render — `/en`, `/en-gb`,
`/de`, `/pl` — and `/` answers one permanent 308 to `/en` for everyone, with typed message catalogues,
`Intl`-only formatters, address formats and a translation-review gate. Nothing is indexable yet
(`noindex` everywhere until spec 007) and `de`/`pl` are unreviewed English echoes by design, which
is exactly what `pnpm i18n:check` reports. Spec 002 (database) is approved but parked: there is no
Postgres, and nothing in spec 003 needs one (`pnpm check:no-db`). Design system and real copy are
spec 004. What exists besides the pages is the gate set: strict TypeScript, custom lint rules that
encode the non-negotiables, four test layers, SEO validators, CI and the task guard.

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node | the major in `.node-version` (24; `engines` accepts `>=24`) | `fnm use` / `nvm use`, or `brew install node@24` |
| pnpm | 12.3.4, pinned by `packageManager` | Corepack: `corepack enable` on Node 24; else `brew install pnpm` |
| git | any current | — |
| `gh` | any current | `brew install gh && gh auth login` — for PRs and `pnpm branch-protection` |
| `python3` | 3.9+ | preinstalled on macOS; the PreToolUse task guard parses its payload with it |
| gitleaks | 8.x, **optional locally** | `brew install gitleaks`; without it `pnpm test` skips the secret-scanning tests, and CI runs them anyway |

No database, Cloudflare account, Vercel account or real credential is needed: the `.env.example`
placeholders are valid on purpose, so a clean clone builds and runs offline apart from the package
registry. Real credentials — **Neon** Postgres in Frankfurt (pooled `DATABASE_URL` + direct
`DATABASE_URL_UNPOOLED`) and two **EU-jurisdiction Cloudflare R2** buckets (public media, private
backups) — are needed only to run migrations, the seed or the storage seam;
[`docs/runbooks/local-setup.md`](docs/runbooks/local-setup.md) §3.1 says where each value comes
from. They are refused in `preview` and `production` as placeholders: the build fails and names the
key, never the value, and there is no opt-out (spec 002 AC-2).

## Local setup

Target: under 15 minutes on a machine that already has Node and git (spec 001 AC-30, `plan/12`
§9). The long form, with the expected output of every step, is
[`docs/runbooks/local-setup.md`](docs/runbooks/local-setup.md).

1. `git clone https://github.com/itsahmeds/flowers-overseas.git && cd flowers-overseas`
2. `corepack enable` — or `brew install pnpm` if Corepack is absent (see Troubleshooting)
3. `pnpm install --frozen-lockfile`
4. `cp .env.example .env.local` — `pnpm env:check` verifies the file and the zod schema agree in both directions
5. `pnpm dev` — serves `http://localhost:3000`
6. `curl -s http://localhost:3000/api/health` — expect `{"status":"ok",…}` with `cache-control: no-store` and an `x-request-id`
   · `open http://localhost:3000/dev/components` — the design-system gallery (every token ramp and every component state). It exists because `.env.example` ships `ENABLE_DEV_UI=true`; unset it and the URL answers 404, and the env schema refuses it outright in production (spec 004 AC-28)
7. `pnpm lint && pnpm typecheck && pnpm test` — the local gate before any commit

Optional, and only when the Playwright layers are relevant:
`pnpm exec playwright install chromium`, then `pnpm build && pnpm start` in one shell and
`pnpm test:e2e` in another. There is deliberately no `webServer` in `playwright.config.ts` — the
target is a deployment, not a dev server — so **the server is yours to start by hand**: without a
production server on `PLAYWRIGHT_BASE_URL` (default `http://localhost:3000`) every e2e spec fails
on connection refused, and against `pnpm dev` several fail for real reasons (dev serves
unminified chunks, injects HMR scripts and skips the `headers()` cache rules the header specs
assert). Point `PLAYWRIGHT_BASE_URL` at a preview URL to run the same specs against one.

## Scripts

Every script in `package.json`, once.

**Run**

| Command | Does |
|---|---|
| `pnpm dev` | Next.js dev server on `:3000` |
| `pnpm build` | production build; fails if `lib/env.ts` cannot validate the environment |
| `pnpm start` | serves the production build |
| `pnpm prepare` | installs the husky hooks (runs automatically after `pnpm install`) |

**Quality gates**

| Command | Does |
|---|---|
| `pnpm lint` | `lint:js`, then `lint:css`, then `check:no-literal-disable` (spec 001 AC-50, AC-51) |
| `pnpm lint:js` | ESLint, including the custom `fo/*` rules in `eslint/fo/` |
| `pnpm lint:css` | Stylelint on `src/**/*.css` (the CSS half of the logical-properties ban) |
| `pnpm lint:fixtures` | runs both over `tests/fixtures/lint/`, which violates the rules on purpose: **exit 1 with a list of files and rules is the pass condition** |
| `pnpm gates:cheap` | every cheap gate of `CLAUDE.md` DoD §2 (`typecheck`, `lint`, `format:check`, `i18n:check`, `check:no-db`, `codebase:map --check`) one after another, then the unit/contract tests related to the diff against `--base <ref>` (default `origin/main`): those `vitest --changed` finds plus those `PATH_TESTS` maps from text-only paths. Reads every exit code and ends with one block to paste into a report, including what `format:check` covers (spec 001 AC-43) |
| `pnpm typecheck` | `tsc --noEmit` on the app (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) |
| `pnpm typecheck:fixtures` | the same over `tests/fixtures/ts/`, which must fail to typecheck |
| `pnpm format` | Prettier, write |
| `pnpm format:check` | Prettier, check only (the CI form) |
| `pnpm check-layout` | the `plan/01` §5 tree and the twelve module barrels exist and nothing extra does |
| `pnpm codebase:map` | regenerates `docs/codebase-map.md`, the index (one line per area with a link, the test-layer counts and the hand-maintained table), and one `docs/codebase-map/<area>.md` per area — one line per module barrel, `src/config/` module, `src/app/**` route file and `scripts/*.ts` with its purpose (first doc-comment line or `@purpose` tag), owning spec and the test files that import it. The hand-maintained "Where does X live?" table at the end of the index is copied through verbatim. `--check` fails when any committed file is stale, over 20 KB or not an area, or a file has no purpose (spec 001 §14 A15, AC-33; split TASK-577). Read the index, then the area file |
| `pnpm specs:index` | inserts or refreshes the `## 0. Index` block under each spec's header table: every `AC-n` and `T-n` with the section and line it is defined at (`§9 L244`). `--check` fails on a stale or missing block (AC-35) |
| `pnpm tasks:check` | the `TASKS.md` ledger gate: the `plan/13` §A open decisions, the Phase 0 progress row, nine cells per task row with escaped pipes, known statuses, the 400-character cap on the "Blockers / notes" cell and a brief file for every `todo`/`in_progress`/`in_review` row (AC-31, AC-34) |
| `pnpm decisions:log` | collects the decision files in `docs/decisions/` (one table row each, `docs/decisions/README.md`) into the table at the end of `docs/decisions-log.md`, date then name; CI on `main` runs it (`.github/workflows/decisions-log.yml`), never a PR. `--lint` (every PR's `lint` job) fails on a malformed file, a changed hand-written row or a collected row with no file; `--check` also fails when the log is behind the files (TASK-399) |
| `pnpm visual:baselines` | the visual-baseline ledger: `--check` fails when a screenshot baseline exists for `darwin` but not for `linux`, which is the only platform the `visual` job compares against (it runs in the `lint` job); `--manifest` writes the sha256 of every `linux` baseline, and `--verify <manifest>` proves the committed PNGs are byte-for-byte what a `visual-baselines` run produced (spec 001 §2, AC-17; `docs/runbooks/visual-baselines.md`) |
| `pnpm tasks:brief` | invoked as `pnpm tasks:brief TASK-NNN`: scaffolds `docs/tasks/TASK-NNN.md` from `docs/tasks/_template.md` with the five fixed headings (`Binding`, `Read`, `Carry-forwards`, `Escalations`, `Result`) |
| `pnpm tasks:migrate` | idempotent: moves any row whose notes cell is still long-form prose into its brief and leaves the cell as `Brief: \`docs/tasks/TASK-NNN.md\`. <first sentence>`. Lossless — a row whose brief does not reproduce its notes is reported and left alone. Re-run it after a merge conflict in `TASKS.md` |
| `pnpm check:no-literal-disable` | no comment can switch a lint rule off: reads comments only, over every file `eslint .` lints plus `src/**/*.css`, and fails on an ESLint disable/enable that names no rule, any directive naming an `fo/` rule, and any `stylelint-disable` in CSS (spec 001 AC-51; ESLint's `noInlineConfig` and Stylelint's `ignoreDisables` already make such comments powerless) |
| `pnpm check:no-vercel-env` | no file under `src/`, `scripts/` or `tests/` reads `VERCEL_ENV`, `NEXT_PUBLIC_VERCEL_ENV` or `VERCEL_GIT_COMMIT_SHA` outside `src/lib/env.schema.ts` and `src/lib/sentry.ts` — the abstraction `appEnvironment()` / `hostPlatform()` / `commitSha()` is the only way the app learns where it runs (spec 040 AC-2) |
| `pnpm check:no-db` | no file in the scanned set imports a database client, an ORM or a Postgres driver, or reads `DATABASE_URL`. The set is `SCANNED_PATHS` in the script and is explicit on purpose: `src/config/`, `src/modules/i18n/`, `src/modules/catalog/`, `src/modules/ui/`, `src/modules/analytics/`, the spec-004 route tree (`src/app/(dev)/`, `src/app/[locale]/`, the three document files, `robots.ts`, `api/consent`, `api/csp-report`), the §5.2 server seams (`src/lib/csp.ts`, `consent.ts`, `consent-bootstrap.ts`, `robots-headers.ts`, `media-headers.ts`) and the offline half of `seed/`. `src/app/api/` is **not** listed as a whole: spec 013's checkout and spec 012's admin will import the client there on purpose (spec 004 AC-2) |
| `pnpm seed:project` | regenerates the projected half of `seed/data/**` — `taxonomy.json`, `categories.json`, `occasions.json`, `products.json`, `product-tiers.json`, `addons.json` — from the authored catalogue dataset in `src/config/catalogue/` (ADR-0017). Offline, byte-deterministic and Prettier-formatted with the repository configuration, so the committed files are exactly what a fresh projection and the Prettier gate produce. `--check` prints the stale files and exits non-zero without writing. **Never hand-edit a projected file**: edit `src/config/catalogue/*.data.ts` and re-run this |
| `pnpm seed:check` | the seed-dataset gate (spec 006 AC-10, AC-30): the nine rule families of spec 006 §2.3 over `seed/data/**` — every file parsing under its own schema with its `version`/`source`/`origin` header and no projected file hand-edited; the counts and the 40/14/8/10/12 product split; referential integrity (facet values, category and occasion edges, a price row per seeded destination, a media asset's product and its prompt hash); slugs (ASCII, lowercase, hyphenated, no trailing slash, the ASCII fold of the name, unique per locale **across** products, categories and occasions); prices, through the same band, ending, tier-step and single-open-ended-row checks the catalogue gate above uses, run over the rows in the files; copy (60–90 words, the closing local-florist sentence, banned superlatives, no duplicate description, no delivery-timing claim); media (one primary per product, no `delivery` asset, and — once a variants manifest or `alt/` exists — variants present with matching bytes and alt text per launch locale); **no PII and no third-party mark** anywhere, reported with the file and the JSON path; and the imagery byte budgets: the per-slot caps read from `seed/data/media-variants.json` (TASK-138: most derived bytes live in the media bucket, so the gate reads the committed manifest), and the 6 MB cap on what is still committed under `public/media/` — the site-origin `hero` slot alone, whose copies must match their rows and be the only committed files. One line per problem naming the file, the entity key and the rule. `--report` prints the standing catalogue-health report of spec 006 §11 (product counts, the per-(country, category) and per-(country, occasion) six-product coverage table, price extremes, the word-count distribution, copy review shares per locale, the manifest's image-byte total, per-slot maxima, products still on a placeholder, `seoTitle` near-duplicate pairs) and appends it to the GitHub step summary |
| `pnpm seed:diff` | the per-table diff between `seed/data/**` and a `SeedTarget` (spec 006 AC-11): inserts / updates / unchanged / skipped-real / orphans / conflicts per spec 002 §5.1 table, computed over **projected** rows through the same `to*Row()` functions the importer uses (ADR-0017), keyed on the natural key the importer upserts on. The Phase-0 target is the committed snapshot under `seed/snapshot/` (one file per table); TASK-083 adds `dbTarget` and the database seed prints the same report against the database. An update names the row and every changed column as `column: old -> new`, with a minor amount always beside its currency; a target row whose `source` is `real` is a **conflict and never an update** (`plan/10` §4); the report carries §11's `actor = system:seed` and `request_id` header, `n/a` until there is a request. Offline, no clock, byte-stable across runs. `--write` regenerates the snapshot after a dataset edit (and `tests/unit/seed-diff.test.ts` fails a forgotten one with the table named), `--dry-run` writes nothing, `--all` lists every changed row, `--report` appends to the GitHub step summary |
| `pnpm media:variants` | the deterministic imagery ladder (spec 006 §2.4, AC-12/13/14): for every asset in `seed/data/media.json` whose original is present under the git-ignored `.local/imagery/originals/`, it strips EXIF and GPS (keeping the ICC profile, and XMP when it carries a C2PA claim), crops to the slot's declared aspect ratio, encodes AVIF (q50/effort 4) + WebP (q72) at 384/640/828/1080/1200/1600/1920 plus one 1200 px JPEG for OG and email, writes `.local/media/{assetId}/{width}.{fmt}` and rewrites `seed/data/media-variants.json`. The pinned `sharp`/libvips versions and every encoder option are recorded in that file's header, and the encoder is held to one thread because libaom's AVIF output depends on its thread count — so two runs are byte-identical and changing one option is a whole-manifest re-derivation. A missing original is reported, never fatal. `--only <assetId>` derives one asset; **`--check` verifies the manifest and the committed copies always, and the derived files where they exist** — since TASK-138 the derived bytes are git-ignored under `.local/media/` and live in the media bucket, except the `hero` slot's, which `media:variants` also writes to the committed `public/media/` because the home hero is served from the site's own origin (founder, 2026-10-03). On a clean clone and in CI it checks the pinned pipeline, the canonical object keys, the declared boxes and every committed copy's bytes and SHA-256, and says that the derived checksum half did not run. Generation never runs in CI |
| `pnpm media:upload` | puts the derived variants into the `flowersoverseas-media` bucket (spec 006 §2.6, AC-27; TASK-138), **idempotently by checksum**: every object carries its SHA-256 as metadata, so a run `HEAD`s each key and uploads only what differs — a re-run after one new photograph transfers one photograph. No database and no queue: the manifest `seed/data/media-variants.json` is the source of truth in Phase 0. It refuses to upload unless `media:variants --check` is clean, every file is inside its slot's byte cap and no file carries the demo watermark, and unless `R2_PUBLIC_BASE_URL` equals `MEDIA_ORIGIN` (`src/lib/media-origin.ts`), the constant the site builds image URLs and its CSP `img-src` from. Each object is stored with its content type and `Cache-Control: public, max-age=31536000, immutable`. `--dry-run` plans without writing, `--only <assetId>` scopes it, `--force` re-uploads regardless, and `--verify` audits the other direction — a public `HEAD` per manifest row, comparing the published `content-length` and `content-type` to the row, with **no credential and no derived tree** (it is the only check that reads the bucket; see `docs/runbooks/imagery.md` §6). Credentials come from `.env.local` through `@next/env`; no value is ever printed. **`--originals`** (TASK-082) is the Phase 1 half: approved originals into the private bucket `R2_PRIVATE_BUCKET`, idempotent by checksum, one `media.derive_variants` job per changed asset with a `media_asset` row (`--backfill` also enqueues unchanged ones); see `docs/runbooks/imagery.md` §7 |
| `pnpm media:lqip` | writes `seed/data/media-lqip.json`, the soft-loading placeholders (spec 042 §5.1, §5.2, AC-17; TASK-310): for every approved asset, from its smallest **published** WebP variant (the committed copy under `public/`, else the media origin, checked against the manifest SHA-256), a WebP of at most 20 px on its long side and 300 decoded bytes, and the mean colour. A by-hand generator that fetches over the network, never a CI step; the seed check holds the committed file to its rows and its cap |
| `pnpm cookies:check` | the cookie register (`src/config/cookies.ts`) against the generated table in `docs/compliance/cookie-register.md`; `--write` rewrites the block. The machine register is the source of truth and the prose file derives from it, so a lifetime cannot be disclosed as one number and set as another (spec 004 AC-22) |
| `pnpm env:check` | `.env.example` keys and the zod schema in `src/lib/env.schema.ts` are the same set |
| `pnpm railway:check` | the hosting drift gate, with `--env <name>` for the variable half (spec 040 AC-9 / AC-11): the `web` service's live region, replica count, healthcheck path and restart policy against `config/railway.json`, and — with `--env` — the environment's variable **key set** against the 28-key contract. Key names only, never a value. Needs `RAILWAY_API_TOKEN`, `RAILWAY_PROJECT_ID` and `RAILWAY_ENVIRONMENT_ID`, or `--fixture-environment <path>` for a recorded response (`docs/runbooks/railway-cloudflare-setup.md`) |
| `pnpm cloudflare:apply` | writes `config/cloudflare/zone-settings.json` to the Cloudflare zone (spec 040 §5.4, AC-23): each differing setting it can write, then `cloudflare:apply: N changes`; a second run prints `0 changes`. A difference it will not write (a bot setting, Under Attack mode, a read-only setting) is printed as `manual:` and exits 1. Needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ZONE_ID` (both absent: `skipped: no token`, exit 0), or `--fixture <path>` for a recorded zone (`docs/runbooks/railway-cloudflare-setup.md`, "Cloudflare zone settings") |
| `pnpm cloudflare:check` | the Cloudflare drift gate (spec 040 AC-15, AC-17, AC-29): reads every setting `config/cloudflare/zone-settings.json` declares, the nine protocol/TLS settings and the do-not-enable list, and prints one `setting · declared · live · feature` line per difference; exit 1 on drift, 3 on a refused call (a 403 names the missing token scope). Performs no write. `--require-token`, as the `cloudflare-check` CI job runs it, fails instead of skipping when the credentials are absent |
| `pnpm release:status` | read-only: `release`, `main` and production's `commit` side by side, and `invariant: ok` or `BROKEN` (spec 040 AC-35) |
| `pnpm release:promote` | the orchestrator's: `--sha <sha> --expect <old-sha>` fast-forwards `release` with a lease after `/launch production` reports `READY`; `--create --sha <sha>` makes it the first time (spec 040 AC-36) |
| `pnpm release:rollback` | step 2 of `docs/runbooks/rollback.md`: `--to <previous-release-sha> --expect <bad-sha>` moves `release` back, only to a commit production ran from `release` or the note's previous release (spec 040 AC-39) |
| `pnpm admin:grant` | create or update an admin over `DATABASE_URL_UNPOOLED` (spec 012 §2.2): `pnpm admin:grant --email <address> --name <2 to 80 characters> --role <admin\|ops\|finance\|content>` upserts the user by address, their `admin_profile` (clearing a deactivation) and the role, in one transaction with `app.role = admin`; prints the user id, never the address. How the founder creates their own account before anyone can sign in. `--locale <l>` and `--revoke-locale <l>` (repeatable, alone with `--email` or with a grant) add or remove a `reviewer_locale` row, the locales whose copy the person may approve (spec 012b AC-11); no session ends |
| `pnpm jobs:replay-webhooks` | replay missed Stripe webhooks through the inbox (spec 013 §5.2, AC-26): `pnpm jobs:replay-webhooks (--since <ISO> \| --inbox-id <uuid>) [--dry-run] [--base-url <url>]` posts to the deployment's `/api/internal/payments/replay-webhooks` with `INTERNAL_CRON_SECRET` and prints the counts (seen, inserted, enqueued); an event already stored changes nothing. Runbook: `docs/runbooks/payment-webhook-down.md` |
| `pnpm payments:backfill-balance` | ask Stripe for the fees of every payment since an instant (spec 030b §5.2, §12): `pnpm payments:backfill-balance --since <ISO> [--dry-run] [--base-url <url>]` posts to the deployment's `/api/internal/payments/backfill-balance` with `INTERNAL_CRON_SECRET` and prints the counts (found, enqueued); run once after the deploy that ships spec 030b. Runbook: `docs/runbooks/finance.md` |
| `pnpm orders:rotate-tracking` | revoke an order's tracking link over `DATABASE_URL_UNPOOLED` (spec 018 §5.2): `pnpm orders:rotate-tracking --order <order uuid>` bumps `tracking_token_version`, so every link sent before stops working, and writes one `audit_log` row (`order.tracking_token_rotated`, channel `cli`) in the same transaction; prints the versions, never a token. The buyer's next email carries the new link |
| `pnpm florists:demo-member` | link or unlink an email to a seeded `demo` florist over `DATABASE_URL_UNPOOLED` (spec 011 §2 "The demo"): `pnpm florists:demo-member add --email <address> --partner <demo partner code> --language pl` (or `remove`; the language is `en`, `pl` or `de`, default `en`). `add` creates the `users` row if missing and one `partner_member` row (a partner of any other status is refused); `remove` deletes the membership, the person's florist sessions and the `users` row when nothing else holds it. Refuses in `production`; prints ids, never the address |
| `pnpm db:backup` | the database half of the nightly backup workflow (spec 002 AC-25, `.github/workflows/db-backup.yml`): `manifest --prefix backups` prints the next dump's object key and the row counts of `country`, `product`, `country_price`, `fulfillment_partner` and `order_transition` over `DATABASE_URL_UNPOOLED`; `newest --prefix backups` reads a bucket listing on stdin and prints the newest dump key; `verify --manifest <file> [--no-record]` counts the same tables in the restored copy over `SCRATCH_DATABASE_URL`, fails on any difference or an empty table, and records a pass as one `audit_log` row (`db.backup_verified`). Loads no `.env` file. See `docs/runbooks/database.md` |
| `pnpm db:check` | the migration gate (spec 002 §2, AC-26). Offline: every `db/migrations/NNNN_name.sql` has its hand-written `NNNN_name.down.sql`, versions are unique and contiguous from `0001`, every migration except `0001` opens with `SET LOCAL ROLE app_owner;` (so `app_owner` owns every object), and the tables in `db/schema/` and the tables any migration creates are the same set. Connected, when `DATABASE_URL_UNPOOLED` names a **migrated** database (CI's service container, or a throwaway local Postgres 16, never production): column drift against `db/schema/`, RLS enabled and a policy on every table, the `*_minor`/currency pair, no float money, no `bytea`, no recipient email, and the catalogue snapshot `scripts/db-check.snapshot.json` (CHECK expressions, indexes, triggers, functions, policies, views, defaults). One line per problem; on success it prints the applied-migration count and the RLS coverage. `--write-snapshot` regenerates the snapshot from the connected database after a reviewed migration |
| `pnpm db:migrate` | apply every pending migration over `DATABASE_URL_UNPOOLED` (the direct URL — spec 002 §13 Q6), each in one transaction, recorded in `public.schema_migrations`. `--dry-run` prints the plan and touches nothing |
| `pnpm db:rollback` | `--to NNNN`: roll back, newest first, down to but not including version `NNNN`, running each migration's `.down.sql` in one transaction. `--to 0000` empties the database (spec 002 AC-4) |
| `pnpm db:seed` | the idempotent seed (spec 002 §2 "Seed", AC-28, AC-29, AC-32) over `DATABASE_URL_UNPOOLED`: locales, currencies, the demo countries, holidays, occasions and their rules, the catalogue, prices and three demo florists per country, upserted by natural key. A rerun reports `0 inserted, 0 updated`; a row an admin set to `source = 'real'`, and every row under a `real` product, country or florist, is never touched (spec 012b AC-1). `--only=reference,geo,catalog,partners` runs those groups; `--dry-run` reports the counts and writes nothing; `--insert-only` adds missing rows and updates none, and is the only mode `APP_ENV=production` allows (spec 012b AC-1) |
| `pnpm db:generate` | Drizzle Kit writes forward SQL into `db/migrations/` from `db/schema/`. The rollback file is written by hand, in the same commit |
| `pnpm db:studio` | Drizzle Studio against the direct URL |
| `pnpm i18n:check` | the catalogue gate (spec 003 AC-13, AC-22): keys missing after fallback resolution, unused `en` keys (`retained: true` in `messages/en.meta.json` is the only escape), ICU syntax errors, argument-set mismatches between a key and its translations, redundant `en-gb` overrides, missing or orphan review records, stale `sourceHash` values, and the `pathSegments` shape plus per-locale uniqueness. `--summary` prints the per-locale table (keys, missing, unreviewed count and share, stale, indexable) and appends it to the GitHub step summary; `--messages-dir`, `--src` and `--registry` point the checks at a fixture tree |
| `pnpm check:relay-language` | the buyer-voice scan of spec 018 AC-38 (also check 14 of `i18n:check`): no value and no key name in spec 018's buyer namespaces (`tracking`, `trackLookup`, `invoice`, `emails.account`, `confirmation.postPurchase`, `account`, `auth.account`, `privacy`) in `en`, `en-gb`, `de` and `pl` gives a `relayMatches` match from `src/config/honesty.ts`, none of them is exempt, and no locale's pattern list is emptied. `--messages-dir` points it at a fixture tree |
| `pnpm catalogue:check` | the catalogue and price gate (spec 005 AC-5): every product has a tier and exactly one default tier, every tier of every product has exactly one active `country_price` row in every `live`/`demo` destination, no second open-ended row for one (product, country, tier, surcharge) and no overlapping closed windows, **every** tier inside its `plan/10` §2.3 band with the tiers increasing (spec 005 §14 A1: the bands hold exactly, the "~+30% / +60%" steps are approximate), each destination's authored bands equal to a transcription of `plan/10` §2.3's own table (so a band widened to make a ladder fit is caught, not accommodated), each destination's Sunday and peak-day surcharge at `plan/10` §2.3's +€4 / +€6 equivalent and taxed at the same VAT rate as the retail rows it is added to, every amount an integer minor unit on the currency's psychological ending, every add-on priced per destination and carrying the destination's *standard* VAT rate rather than its flower rate, every facet value in the `plan/10` §1.1 taxonomy, every `labelKey` present and spellable in `messages/en.json`, the euro-base FX snapshot dated and integer, and every projection's key set equal to spec 002 §5.1's columns. `--summary` appends the per-destination coverage table to the GitHub step summary |
| `pnpm catalogue:parity` | read-only parity of the static and the database providers against `--target=<postgres url>` (spec 012b AC-2, T-02): today the country half, each `country` row overlaid on `src/config/countries.ts` and compared on status, guide flag, corridor flag and operations; exit 1 prints every differing URL (corridor page and shop root per locale) and field with both values. One `READ ONLY` transaction, the target never printed. CI's `build` job runs it as `app_build` on the freshly seeded service database |
| `pnpm attestations:import` | carries the recorded approvals of `seed/data/copy/*/products.json` and `seed/data/media.json` into the review ledger over `DATABASE_URL_UNPOOLED` (spec 012b AC-13): `--only=catalogue,media` (the default), `--root=<dir>`, `--out=<file>`, `--dry-run`. Each approval with a name and a date becomes one `channel = 'import'` row through `attest()`, verbatim; one missing either is listed by subject and imported unreviewed; a rerun creates nothing. Writes `seed/data/attestations.json`, which the seed replays as its last step. Prints counts and subjects, never a name |
| `pnpm review:index` | writes `src/modules/i18n/file-review.generated.json`, the review ledger's newest row for every UI string, guide file and info or legal page file, which the render path reads (spec 012b §2.9, AC-30, AC-32): from `seed/data/attestations.json` by default, or `--target=<postgres url>`; `--check` exits 1 when the committed file is not what the ledger file gives |
| `pnpm i18n:requests` | prints every open change request a reviewer made in `/admin/translations` on a UI string, guide or page file: locale, key or file, note and suggested text (spec 012b AC-33). Over `--target`, else `DATABASE_URL_UNPOOLED`, read-only; never prints the target URL or an attester's name |
| `pnpm cache:warm` | requests each given path once through `--base=<origin>` (default `NEXT_PUBLIC_SITE_URL`) so the edge holds its HTML (spec 012b §2.3, TASK-296): paths as arguments, or every URL of `--manifest=.next/existence-manifest.json`. The publish job does the same for every added URL after a run is verified. Prints one `cache.warm` line with the counts, never a URL; exit 1 when any path did not answer 2xx |
| `pnpm corridor:check` | the corridor content gate (spec 007 AC-2): eighteen rules over `content/corridors/{locale}/{iso2}-{state}.md` — does the file parse under `CountryLocaleContentSchema`, is it `source: human` (corridor copy is never machine-drafted, `plan/02` §12), is the guide body ≥600 words and the intro 120–200, is it at least 0.80 5-gram shingle-distinct from every other corridor file in its locale (`1 − |S∩S'| / |S∪S'|` over the sets of contiguous five-token shingles — spec 007 §14 A4 re-cut AC-2's "70% token-distinct" as this, because a token multiset measures shared English vocabulary rather than shared writing), are there 8–12 FAQ items with at least half of the questions naming the country, one of its cities, its language, its currency or one of its occasions, is `seoTitle` ≤60 and `seoDescription` ≤155, does the country's own URL slug or another destination's name, adjective or slug appear in the body, does any of the nine banned words of `docs/design/README.md` §Voice appear, does a `guide`-state file claim a delivery time, a cutoff, a florist count, a rating, a review or a delivery photo, is there a digit-bearing claim of scale or a price literal, does a `live` file exist for a country with no complete `operations` block, does an `en-gb` file that `extends: en` override title, description and ≥2 FAQ answers, and are the two-or-three `relatedIso2` targets reciprocal wherever the target still has a free slot (spec 007 §14 A3: seven pages naming three others each is an odd number of edge-ends, so one edge per locale cannot be reciprocated). One line per problem naming the file, the field and the rule. `--summary` appends the published-set summary of spec 007 §11 (files, reviewed files and countries per locale) to the GitHub step summary |
| `pnpm corridor:index` | regenerate `src/modules/geo/content/corpus.generated.ts` — the typed index of `content/corridors/**` the application reads, so a corridor page pulls no `node:fs` into its bundle (spec 007 §2: "the files are imported through a generated typed index"). `--check` exits 1 when the committed index is stale; `tests/unit/corridor-corpus-index.test.ts` runs that check, so a guide edited without regenerating fails the unit suite rather than serving the previous text |
| `pnpm pages:check` | the info-page content gate (spec 041 AC-5): thirteen rules over `content/pages/{locale}/{pageId}.md` and `content/legal/{locale}/{docId}.md` — does the file parse (`InfoPageContentSchema` or `LegalDocumentSchema`), is `seoTitle` ≤60 and `seoDescription` ≤155, is a `reviewed: true` file attributed, is an `en`/`en-gb` file `source: human`, does the help page carry 10–14 questions, does any prose use one of the nine banned words, relay language (`RELAY_PATTERNS`; no `honestyAllow` entry exempts it), a claim of scale, a price literal or a number of days of freshness, does a trust page claim delivery timing, a cutoff, a delivery date, a florist count, a rating, a review or a delivery photo outside its `honestyAllow`, and does every `honestyAllow` entry still match. One line per problem naming the file, the field and the rule. `--summary` writes spec 041 §11's page × locale × reviewed table to the step summary. Editing, approving and publishing a page: `docs/runbooks/info-and-legal-pages.md` |
| `pnpm pages:index` | regenerate `src/modules/content/corpus.generated.ts` — the typed index of `content/pages/**` and `content/legal/**` the application reads, so an info page pulls no `node:fs` into its bundle. `--check` exits 1 when the committed index is stale; `tests/unit/info-pages.test.ts` pins it |
| `pnpm i18n:draft` | invoked as `pnpm i18n:draft --locale <code>`: fills `messages/<code>.json` and `messages/<code>.meta.json` from `messages/en.json` with the deterministic, offline echo provider (spec 003 §13 Q7): every written key gets `source: "machine"`, `reviewed: false` and a `sourceHash`, human and reviewed copy is kept and reported stale instead, and a re-run writes nothing. `--dry-run` reports without writing. For `de` and `pl` the same run also drafts the **catalogue copy** in `seed/data/copy/<code>/` from `seed/data/copy/en/` with the same review triple (spec 006 §7); `pnpm i18n:draft --sync-copy` re-flows the closing local-florist sentence of every description in every locale from `catalog.floristSentence`, so rewording it is one edit |
| `pnpm i18n:pseudo` | regenerates the two git-ignored pseudo-locale catalogues, `messages/en-XA.json` (accented, expanded ≥ 40 %, bracketed) and `messages/ar-XB.json` (right-to-left mirror), deterministically from `messages/en.json` (spec 003 §2, AC-29). The routes derive the same values in memory, so the files are for reading diffs and for the catalogue gate's determinism clause (check 9); `--check` exits non-zero when they are stale or missing. The `/en-XA` and `/ar-XB` URLs exist only where `ENABLE_PSEUDO_LOCALES=true` (locally and on previews; the env schema refuses it in production) |
| `pnpm fonts:build` | regenerates the committed WOFF2 subsets under `src/modules/ui/fonts/` — Fraunces 400 and 300 italic, Alegreya Sans 400 and 700, Caveat 500, each as a Latin and a Latin-Ext `unicode-range` file — and rewrites `subset.json` with the byte table (spec 004 §14 A21 clause 3). **Needs the network (or `--sources <dir>`) and is run by hand, never by the build** — the output is committed, so a clean clone and every CI job stay offline. Re-run it only to change the character repertoire, an axis pin or an upstream version, and commit the diff; the unit suite fails if the recorded bytes and the files disagree or a budget is broken (≤90 KB on an `en`/`en-gb`/`de` page, ≤120 KB on `pl`, ≤30 KB of Caveat, ≤50 KB preloaded in at most two files) |
| `pnpm fonts:wordmark` | outlines the wordmark — the trading name in Newsreader 500, `opsz` 32, tracked 0.04em, exactly as the logo shipped — to `src/modules/ui/icons/wordmark-paths.ts` and `public/brand/wordmark.svg`, so no Newsreader file is loaded (spec 004 §14 A21 clause 3). Needs the network (or `--sources <dir>`); run by hand, output committed |
| `pnpm audit` | `pnpm audit --prod --audit-level=high` plus `audit:secrets` (invoke it as `pnpm run audit`: pnpm's built-in `audit` shadows the script name) |
| `pnpm audit:secrets` | gitleaks over the working tree and history; skips with a notice when gitleaks is absent |

**Tests** — four layers, and `tests/fixtures/README.md` says which fixtures live where.

| Command | Layer |
|---|---|
| `pnpm test` | unit (Vitest `unit` project) over `tests/unit/**`, MSW active with `onUnhandledRequest: "error"` — a unit test that reaches the network fails |
| `pnpm test:coverage` | the unit suite with V8 coverage; thresholds from `vitest.coverage.json` (empty in 001, raised per module by 005/007) |
| `pnpm test:integration` | integration against `DATABASE_URL`; reported as **skipped** until spec 002 |
| `pnpm test:contract` | adapter-versus-recorded-fixture tests; no tests yet (`--passWithNoTests`) |
| `pnpm test:e2e` | Playwright `e2e-desktop` + `e2e-mobile` against `PLAYWRIGHT_BASE_URL` |
| `pnpm test:visual` | Playwright `visual` + `pseudo-rtl` against the baselines in `tests/visual/__screenshots__/<project>/<platform>/` (`--update-snapshots` to regenerate). Baselines are **per platform** since spec 003 gave `/` real text: your macOS run compares against `darwin/`, CI against `linux/`. Regenerate the `linux/` baseline from the `visual` job — it uploads the screenshots it wrote when it fails — and commit both. |
| `pnpm test:a11y` | Playwright `a11y` with `@axe-core/playwright`: zero serious/critical violations, **no exception list**, on the eight surfaces of spec 004 AC-26 — `/`, the four locale homes, `/dev/components`, a 404, `/ar-XB` and the 500 boundary (both documents, through `/dev/boom` and `/{locale}/boom`). The target needs `ENABLE_DEV_UI=true` and `ENABLE_PSEUDO_LOCALES=true` |
| `pnpm test:consent-active` | Playwright `consent-active` (spec 004 §14 A-founder-2026-10-19d clause 8): the banner-shown consent cases, against a build made with `NEXT_PUBLIC_GA4_MEASUREMENT_ID=G-FIXTURE00` only (CI's `consent-active` job); every request to Google is aborted in the suites. Against the committed build it fails its first case on purpose |
| `pnpm dev-os:check` | the shell checks in `tests/dev-os/` against the real hooks and `.claude/bin/task.sh`, in throwaway project roots |

**SEO and repository policy**

| Command | Does |
|---|---|
| `pnpm seo:validate` | the three validators below over `tests/fixtures/seo/`; `no fixtures` and exit 0 per empty directory |
| `pnpm lighthouse` | Lighthouse CI with the `plan/01` §7 budgets from `lighthouserc.json` over `tests/fixtures/seo/lighthouse-urls.json` (`/`, `/en`, `/en-gb`, `/de`, `/pl`). **Required in CI since TASK-056**: performance / accessibility / best-practices ≥ 0.95, LCP < 2 000 ms, CLS < 0.05, script transfer ≤ 131 072 B, image transfer ≤ 204 800 B. Point it at a Brotli origin — `LHCI_BASE_URL=http://127.0.0.1:3001` with the proxy of the row below running — or the script number is gzip and not comparable to the budget (see the row below and `lighthouserc.json`'s note) |
| `pnpm lighthouse:origin` | a Brotli-encoding reverse proxy on `127.0.0.1:3001` in front of `next start`, so Lighthouse measures the encoding the budget is written in and the bytes this repository produces. Local sequence: `pnpm build && pnpm start`, then this in a second shell, then the row above with `LHCI_BASE_URL=http://127.0.0.1:3001`. `next start` negotiates gzip (~24 KB more on a locale document) and a Vercel preview adds `vercel.live`, which is why neither is the measurement target any more |
| `pnpm budget:client-js` | reads the prerendered documents of the last production build and prints the spec 004 §11 bundle table — per URL, the Brotli (and gzipped) size of the scripts a browser actually fetches, chunk by chunk, the delta against the committed baseline, the font transfer, plus the `localeDocument` namespace subset per locale (an upper bound since TASK-085: no message payload is sent to any client), the Client Components each document mounts by name, and whether any route ships `zod`, `@sentry/` or a `home.*`/`finder.*`/`catalog.*`/`media.*` catalogue value. Budgets: **128 KB Brotli** of JS (`plan/01` §7 as restated by spec 004 §13 Q13 and corrected by §14 A1 — transfer size, which is what Vercel serves and Lighthouse measures; `lighthouserc.json` asserts the same number), 4 KB gz of messages (spec 003 §6, AC-27), ≤45 KB of fonts (AC-4), **no more than 5 KB of growth** on any route against `tests/fixtures/seo/bundle-baseline.json`, and **zero application JavaScript on `/`** — asserted from the chunk contents, because a framework floor plus a small island looks like a framework floor. **Required in CI since TASK-056.** Exits non-zero on a breach; build first, and re-run with `--update-baseline` (deliberately, naming the import in the PR) when a number legitimately moves. `<script noModule>` (Next's legacy polyfill bundle) is listed but not counted — no module-supporting browser fetches it |
| `pnpm pr-policy` | the PR-title/branch-name/commit rules, runnable locally on a title string |
| `pnpm branch-protection` | verifies `main`'s protection and merge settings against AC-21; `--print-commands` prints what applies them |

`scripts/seo/validate-sitemap.ts` (well-formed XML, absolute `https://` `<loc>`, nothing that a
`noindex` fixture lists), `validate-hreflang.ts` (reciprocity, `x-default`, BCP-47-ish values) and
`validate-schema.ts` (JSON-LD parses, `@type` inside the `plan/02` §9 allow-list, `Offer.price`
equal to the fixture's `visiblePrice`) also run standalone with `--dir`. Money is compared as
strings normalised to two fraction digits, never parsed into a `number` (`fo/no-float-money`).

## Locale and URLs

One domain, locale in the path, and no request header ever decides what a URL returns
(ADR-0001, ADR-0006, `plan/02` §3, `plan/03`).

| Rule | In practice |
|---|---|
| **The locale is in the URL, always.** | `/{locale}/…` for every page: `/en`, `/en-gb`, `/de`, `/pl`. `en-gb` is a separate locale, not a variant — GBP and UK consumer law make it a genuinely different page. `src/config/locales.ts` is the registry; adding a locale is a data change (spec 003 AC-31). |
| **`/` never redirects.** | It is a server-rendered, zero-JS, `noindex,follow` list of locale links — the crawl entry point that puts every locale root at depth 1. No IP redirect, no `Accept-Language` redirect, no language guess, ever. |
| **No response varies by header.** | The locale comes from the path segment and from nothing else, so `/en` is byte-identical for every client and no response carries `Vary` or `Set-Cookie`. `pnpm lint` fails on a geo redirect (`fo/no-geo-redirect`) and on importing `next-intl/middleware`. |
| **The visitor's language is a suggestion, never an action.** | `/` redirects to `/en` the same way for every request. On a first visit a language popup opens after hydration; `navigator.languages` only highlights an option, and the visitor's choice, or closing the popup, is what writes `fo_locale` (365 days, `SameSite=Lax`, one of four values). `docs/compliance/cookie-register.md` is the register. |
| **Every URL segment is authored, per locale.** | Never a translated slug at request time: `localePath()` builds every URL from the `pathSegments` in the registry (`/de/blumen-versenden-nach/…`, `/pl/kwiaty-do/…`), and `pnpm i18n:check` fails an uppercase, non-ASCII, trailing-slash or duplicated segment. |
| **Unknown locales 404.** | `/fr`, `/xx`, `/EN`, `/nope` return 404 with an x-default document — never a 3xx and never a fabricated locale page. |
| **A locale is indexable only when it is reviewed.** | `isLocaleIndexable()` reads the review manifests: above 5% unreviewed the locale is kept out of `hreflang` and tagged `beta`. `de` and `pl` are 0% reviewed today, so they are honestly excluded. Nothing is indexable at all until spec 007. |
| **Currency is not in the URL.** | It rides in a cookie and never forks a URL (`plan/02` §4); destination country does appear in shop URLs, because the page is genuinely different per corridor. |

Copy never appears as a literal in a component (`fo/no-literal-strings`); it comes from
`messages/*.json` through the typed catalogue, and numbers, money, dates and lists are formatted
only by `src/modules/i18n/format.ts` (`fo/no-adhoc-intl`). `docs/runbooks/i18n-translations.md`
is the day-to-day procedure.

## How work happens here

Spec-driven and agent-enforced; the long version is `CLAUDE.md`, which every session reads first.

1. `/spec <feature>` → `specs/NNN-<slug>.md`, approved before any code exists.
2. `/plan-tasks <spec>` → `TASK-NNN` rows in `TASKS.md`, the single source of truth for work.
3. `/implement <TASK-ID>` → one task, one branch `task/TASK-NNN-<slug>`, one PR titled
   `type(scope): summary (TASK-NNN)`.
4. `/review <PR>` → a recorded PASS is the merge gate; only then does the row become `done`.

Two hooks make that mechanical rather than remembered: a PreToolUse guard denies edits under
`src/ app/ db/ emails/ seed/ tests/` unless `.claude/state/active-task` names a task
(`.claude/bin/task.sh set TASK-NNN`), and a Stop hook reminds you when application code changed
but `TASKS.md` did not. Decisions become `docs/adr/ADR-NNNN-*.md`, immutable and superseded rather
than edited.

## Quality gates

`ci.yml` runs on every pull request and every push to `main`, in `plan/12` §5 order: `lint` (with
`env:check` as a step) → `typecheck` → `test-unit` → `test-integration` (Postgres service
container) → `test-contract` → `build` → `db-check` → wait for the Vercel preview → `e2e` +
`visual` + `a11y` against it → `lighthouse` → `seo-validate` + `dev-os-check` (both on
`typecheck`, since neither needs a deployment) → `audit`. `pr-policy.yml` checks the PR title,
the branch name and every commit message with commitlint. Each job writes a step summary.

Everything CI runs is runnable locally with the commands above, and the non-negotiables of
`CLAUDE.md` are lint errors rather than review comments: `fo/no-physical-css` (no `ml-`/`left-`;
logical properties only), `fo/no-literal-strings` (copy comes from the message catalogue),
`fo/no-direct-order-status-write` (status changes only through `orderService.transition`,
ADR-0009), `fo/no-geo-redirect` (no IP redirect, ever — ADR-0006), `fo/no-adhoc-intl` (no second
way to render a price, a date or a list: `Intl.*` formatters, `toLocale*`, `toFixed` and
hand-built `${x} zł` / `${x}%` strings live only in `src/modules/i18n/format.ts` and
`collate.ts`), `fo/no-float-money` and
`import/no-restricted-paths` (`app/` imports `modules/`, never the reverse; modules meet only at
their public `index.ts`).

Three gates are informational for now, by decision rather than by neglect.

- `test-integration`, until spec 002 gives it a schema.
- `lighthouse`, and the `build` job's `budget:client-js` step with it, until TASK-056 flips them.
  Spec 003 §14 A12 asked three questions and spec 004 §13 Q13 answered two of them on 2026-09-08:
  the budget is restated as **≤ 128 KB Brotli transfer** (131 072 B, spec 004 §14 A1's
  correction of §13 Q13's 120 KB — transfer size is what Lighthouse reads and Brotli is what
  Vercel serves), and zod was taken off the client. It reached
  the browser through the one import chain a Client Component cannot avoid — Next's root error
  boundary, `src/app/global-error.tsx`, whose chunk Next attaches to every document — and
  TASK-046 broke that chain — twice, because the first attempt only moved zod behind a lazy
  chunk that every locale document still fetched (`/review 26`): the `global-error` document
  reads a zod-free locale-data module, and the language-popup island's decision path
  (`src/modules/i18n/hints.ts`) reaches no schema either.

  Measured with a browser against `pnpm build && pnpm start`, summing Brotli (quality 11) over
  every `.js` the page requests, lazily fetched chunks included:

  | URL | spec 003 tree | after TASK-046 | after TASK-085 |
  |---|---|---|---|
  | `/` | 226 575 B gz / 190 706 B br | 136 067 B gz / 116 393 B br | 136 128 B gz / **116 778 B br** — within, 14 294 B spare |
  | `/en`, `/en-gb`, `/de`, `/pl` | 240 633 B gz / 203 197 B br | 150 992 B gz / 129 638 B br | 142 573 B gz / **122 360 B br** — within, 8 712 B spare |

  (The middle column is TASK-046's browser measurement; the framework floor has moved with two
  Next releases since. Immediately before TASK-085, the same script measured `/` at 135 357 B br
  and every locale document at 136 363 B.)

  What is left is the framework, and only the framework: `/` fetches nothing but the runtime
  (react-dom 61.1 KB br, the App Router runtime 36.5, ~16 KB of bootstrap and route shells), and a
  locale document adds ~1.1 KB of route shell plus 4.4 KB of islands — the consent sheet, the
  language popup and the finder type-ahead — in `next/dynamic` chunks fetched after hydration.
  TASK-085 closed the gap that TASK-046 escalated instead of loosening (**spec 004 §13 Q13 option
  (b)**, §14 A1's addendum): `NextIntlClientProvider` and its message payload (10 705 B) are gone
  from every document, every client island is handed translated strings as props, and the 500
  boundaries read four constants instead of importing `messages/en.json` — which Turbopack shipped
  **whole**, all 12.5 KB of catalogue, because a JSON import is tree-shaken only below a size
  threshold. Every URL of the Lighthouse set is inside the budget for the first time.
  Everything else Lighthouse asserts already passes: performance 0.96–0.99, accessibility 1.00,
  CLS 0. The one other red assertion, LCP 2.0–2.5 s against 2.0 s, is the same finding — script
  transfer is what delays the paint on a text-only page. Lighthouse's own script number reads
  higher than the table above because a protected preview also runs the platform's `vercel.live`
  script (25 376 B on `/`, ~48 KB on a locale document), which is not in our build output;
  `lighthouserc.json`'s note reconciles the two and TASK-056 owns where the blocking measurement
  is taken. (The SEO category is collected but deliberately not asserted, because the site
  is `noindex` until spec 007; nobody may make a number green by indexing early.) Both gates
  measure and publish the numbers on every PR meanwhile; neither blocks.
- Branch protection on `main` needs a GitHub Pro account and is pending a founder decision —
  `docs/runbooks/branch-protection.md`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `corepack: command not found`, or Corepack refuses to run | Corepack is unbundled from Node 25+. `brew install pnpm` (the `packageManager` pin still applies), or `npm i -g corepack` |
| `ERR_PNPM_BAD_PM_VERSION` | a global pnpm older than the pin: `corepack use pnpm@12.3.4`, or upgrade the Homebrew pnpm |
| `pnpm build` fails with `invalid environment variables` and a key name | `.env.local` is missing or missing that key: `cp .env.example .env.local`. The error names the key and never the value, by design (AC-10) |
| Claude Code denies an `Edit`/`Write` under `src/` with `no task is active` | the PreToolUse guard: run `.claude/bin/task.sh set TASK-NNN` (the row must exist in `TASKS.md`) and clear it when the PR is open |
| `pnpm test` reports **5 skipped** | gitleaks is not installed — expected locally; `brew install gitleaks` to run them. The `audit` CI job always does |
| `pnpm test:integration` reports everything skipped | no schema until spec 002 (AC-16) |
| `pnpm lighthouse` fails on `resource-summary:script:size` | not yours to fix. Our own chunks measure 116 778 B Brotli on `/` and 122 360 B on `/en` — both inside the 131 072 B budget since TASK-085 (see Quality gates) — but Lighthouse also counts the `vercel.live` script a protected preview injects — 25 376 B on `/` and ~48 KB on a locale document — so its number is tens of KB higher on a preview and lower on production, where that script is absent. `pnpm budget:client-js` is the attributable measurement. The CI job carries `continue-on-error: true` until TASK-056 |
| `pnpm lighthouse` fails with `NO_FCP` | Lighthouse aborted before any metric existed because the page painted nothing. Expected in spec 001, **not** expected now that every measured URL renders text: the preview did not serve the document, so check the deployment and the bypass header |
| `pnpm budget:client-js` says `no prerendered document for /en` | it reads `.next/`, so run `pnpm build` first; `pnpm dev` writes no prerendered HTML |
| `pnpm lint:fixtures` "fails" | it is meant to: `tests/fixtures/lint/` violates the custom rules on purpose |
| `pnpm branch-protection` exits 1 with `UNAVAILABLE ON THIS PLAN` | a private repository on GitHub Free (403): `docs/runbooks/branch-protection.md` §0 |
| Playwright `Executable doesn't exist` | `pnpm exec playwright install chromium` |

## Where to look next

| Question | Where |
|---|---|
| What is being built, and why | `plan/00-summary.md` → `plan/13-open-questions.md` |
| How work is done, and what is forbidden | `CLAUDE.md` |
| What is in flight, blocked or next | `TASKS.md` (tasks, phase progress, open decisions) |
| The system, the module map and what spec 001 deferred | `docs/architecture.md` |
| Setting up a clean machine, step by step | `docs/runbooks/local-setup.md` |
| Adding a message key, drafting a locale, handing it to a reviewer | `docs/runbooks/i18n-translations.md` |
| Brand terms, tone, taboo words, per-locale register | `content/i18n/glossary.en.md` and the per-locale stubs beside it |
| Which cookie the site sets, and on whose action | `docs/compliance/cookie-register.md` |
| Operational procedures, one per incident | `docs/runbooks/README.md` |
| Every decision and its history | `docs/adr/`, `docs/decisions-log.md` |
| RoPA, DPAs, VAT sign-off | `docs/compliance/` (`ropa.md`, `cookie-register.md`, `vat-rates.md`) |
