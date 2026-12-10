# TASK-613 — Unit reds: source scans and pinned lists after the overnight merges

Row: `TASKS.md` → TASK-613. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-613`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### UNIT-2: source scans and pinned lists fail on main after tonight's merges (probe PR 807, run 48466880964)
- Severity: P2
- Where (each a unit test that is red on main; read the failure in `/private/tmp/claude-501/s/715755155712/scratchpad/p807.txt` if it still exists, else re-run the file):
  - `tests/unit/catalogue-cms-permissions.test.ts` T-26: `countries/[iso2]/edit/actions.ts` now exports `correctCountryFiscalAction` (TASK-594) with no row in ACTIONS.
  - `tests/unit/zod-boundaries.test.ts` T-57: `countries/[iso2]/actions.ts:83` formData passed to `postedFiscalInput()`; `vendor/days/actions.ts:39` shopId passed to `chosenShop()`. Parse with zod at the boundary or add a justified exemption the test accepts.
  - `tests/unit/order-reference.test.ts` AC-45: `src/modules/admin/orders.ts` and `src/modules/orders/queries.ts` build `FO-` references outside `reference.ts` (TASK-597 find by reference). Use the reference module.
  - `tests/unit/deferred-set.test.tsx`: `src/app/admin/(signed-in)/reviews/[id]/reply-form.tsx` is a new client module not in the set or NOT_DEFERRED.
  - `tests/unit/commerce-crawl-gates.test.tsx` AC-91: `src/app/[locale]/waitlist/[act]/page.tsx` (TASK-590) reads cookies/headers/searchParams under `[locale]`. It is a noindex action page; make it not prebuilt in the way the test recognises, or move the read so the rule holds.
  - `tests/unit/checkout-ui-islands.test.ts` AC-38 "add no inline script": `payment/WalletProbe.tsx` (TASK-573) is the approved nonced probe; the test needs its named exemption, same as the consent bootstrap.
  - `tests/unit/design-docs.test.ts`: `src/app/vendor/days/page.tsx` (TASK-585) has a string literal the prose scan reads as containing "partner"; restructure so no prose literal carries the banned word.
  - `tests/unit/checkout-config.test.ts`: checkout keys are 222, the pin says 221 (TASK-608 added `checkout.error.dateGone`); update the pin and its comment.
  - `tests/unit/audit-secrets.test.ts` (2 tests): gitleaks flags token-shaped literals in `tests/unit/proxy.test.ts:225`, `tests/unit/tracking/track-hrefs.test.ts:13`, `tests/unit/url-tokens.test.ts:156`. Use values gitleaks does not flag (or the repo's existing allow mechanism with a reason), keeping each test's one value.
- Not in scope: `tests/unit/admin-scans.test.ts` 2 reds on `src/config/cookies.ts` (lawyer-held, known).
- Found by: orchestrator probe PR 807 on main c5c672895.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the files each listed test names (sources and the tests themselves), `docs/tasks/TASK-613.md`, the TASK-613 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: re-proved on main c63056241: 8 files red locally (`613-red.txt`), `audit-secrets` red with the pinned gitleaks 8.28.0 (fetched with `gh release download`, checksum matched) and a fourth finding, `tests/unit/plan-token-hrefs.test.ts:14` (TASK-612, merged after the probe).
- 2026-12-10: all nine fixed in PR #810, one commit per finding; 15 touched test files green (1307 tests), six cheap gates exit 0.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#810](https://github.com/itsahmeds/flowers-overseas/pull/810). All findings were real. Source
fixes: the go-live fiscal save parses its post (`z.instanceof(FormData)`) before any read; the
florist days save parses its bound shop id as a uuid, so a post with no shop id saves nothing
instead of the first shop (new unit cases in `vendor-days-shop.test.ts`, red before the fix);
`referenceOfDigits` in `orders/service/reference.ts` is now the one `FO-` writer and admin's
"Find an order" calls it (new unit cases in `order-reference.test.ts`); the days page reads occasion
names through a small `catalogTranslator` helper, so no `=>` opens a fake text node over
`shop.partnerId`. List and pin fixes: T-26 row for `correctCountryFiscalAction` (`country.status`);
`reply-form.tsx` in `NOT_DEFERRED`; `waitlist` named among AC-91's per-request routes beside
`invite`, plus a new case pinning `force-dynamic` on both (mutation: removing it is red);
`WalletProbe.tsx` named as the checkout's one inline-script writer, as an exact list (mutation: a
planted second writer is red); checkout key pin 222 and `checkout.error.dateGone` counted as
recorded by `record-approval-608.py` (the key came from TASK-581, not TASK-608); the four
bearer-link fixture values allowlisted by exact anchored value in `.gitleaks.toml` block 4, as
TASK-434 did (a one-character near miss is still flagged). Unit only; no build, no e2e.
Not touched: `admin-scans.test.ts` on `src/config/cookies.ts` (lawyer-held).
