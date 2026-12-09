# QA sweep

`.github/workflows/qa-sweep.yml` (TASK-578, spec 001 §14 A15) runs every browser suite and the
persona journeys against a fresh build, with no unit gate in front of them. It is a report, not a
gate: a red suite never stops the others, and the `summary` job lists every failed test.

## Start it

- **On a pull request:** add the `qa:sweep` label. To run it again, remove the label and add it
  back. The workflow file must be on the pull request's branch.
- **By dispatch:** `gh workflow run qa-sweep.yml --ref <branch>`. GitHub only dispatches a
  workflow that exists on `main`, so before this file merges the label is the only way.

Never `gh workflow run ci.yml`; this workflow does not touch `ci.yml`.

## What runs

| Job | What | Origin |
|---|---|---|
| `build` | `pnpm build` from `.env.example`, packaged as `preview-build` (ci.yml's `preview`) | none |
| `e2e (n of 3)` | `pnpm test:e2e`, three shards, desktop and mobile | 3000 no database; 3100 checkout; 3200 express test mode (ci.yml's `e2e-shard`) |
| `a11y`, `visual` | `pnpm test:a11y`, `pnpm test:visual` | 3000 |
| `journeys` | `tests/e2e/qa/` on one worker, desktop | 3100 with its own database `fo_qa` |
| `summary` | every failed test with its file, project and first error line | none |

The `journeys` database is migrated and seeded insert-only, `checkout.open` is on for PL and a
`DE` row is added off for the owner journey. Four people are added: `qa.owner@example.com`
(`admin`), `qa.staff@example.com` (`ops`), and two florists in the seeded demo shops `demo-pl-1`
and `demo-pl-2`. The origin runs with `MAILER=capture` and random per-run keys; sign-in links are
read from `GET /api/internal/mail-capture`. No request leaves the runner: payments stay in demo
mode, and the florist's delivery photo (R2) is skipped with its reason.

## The journeys (`tests/e2e/qa/`)

| File | Persona |
|---|---|
| `buyer.spec.ts` | Buyer in `en` and `de`: home, Poland shop, a product, a date, a card message, the demo order, its confirmation, the tracking lookup and page |
| `buyer-edges.spec.ts` | A past date, a 200 and 201 grapheme card message in Arabic, Hebrew and emoji, a currency cookie mid-checkout, the back button after placing, a double submit |
| `staff.spec.ts` | `ops` signs in by mailed link, finds the buyer's order on the desk, is offered no action on a demo order, and gets 403 on flags and users |
| `florist.spec.ts` | A florist sends a test order, accepts it and marks it out for delivery; another shop's florist gets 404 |
| `owner.spec.ts` | The owner opens Germany's demo checkout on `/admin/flags` and the product page follows without a deploy, then closes it |
| `anonymous.spec.ts` | Every admin and florist page redirects to sign-in; every admin, florist and internal mutation route refuses a POST with no session |

Each journey skips outside the `journeys` job (`QA_E2E_BASE_URL` unset), so `ci.yml`'s e2e run
reports them as skipped.

## Read the result

1. The run's page: the `summary` job's summary has the counts per suite and the failed-test
   table.
2. The `failures` artifact holds the same table as `qa-failures.md`.
3. Each suite's artifact (`qa-e2e-1` to `qa-e2e-3`, `qa-a11y`, `qa-visual`, `qa-journeys`) holds
   the Playwright HTML report (`playwright-report/index.html`), traces and screenshots;
   `qa-journeys` also holds the QA origin's server log.

`gh run download <run-id> -n failures` fetches the table alone.
