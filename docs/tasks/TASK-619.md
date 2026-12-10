# TASK-619 — Sitemap static entries and the consent-active GA4 build red on main

Row: `TASKS.md` → TASK-619. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-619`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### INT-1: integration sitemap counts and the consent-active build fail on main (ci run 48499660737 on PR 818, same as main)
- Severity: P1 until proven a stale test (sitemap content and analytics loading are ranking and compliance surfaces)
- Where:
  - `tests/integration/sitemap.test.ts:234`: the crawl of the indexing tree finds 102 entries, the test expects 96 (18 + listings). `:358`: `staticSitemapEntries(locale, INDEXING)` holds 5 entries, the test expects 2 (the hub and how-orders-work). Find which three static pages entered the sitemap and why (pages newly approved tonight, for example `guarantee` by TASK-576, or legal pages that must not be announced while CRAWL-2 holds them unpublished). Announced pages must be published, indexable and approved; fix the generator if any is not, else update the pins with the reason.
  - `pnpm test:consent-active` (`tests/consent-active/consent-banner.spec.ts:195`): the served HTML of the consent-active build no longer carries `https://www.googletagmanager.com/gtag/js?id=G-FIXTURE00`; only the consent-mode default script is there. `:471`: Settings no longer lists every cookie register entry with its purpose and lifetime (element not found). Decide whether GA4 still loads at all after consent (real fault: analytics silently off; check TASK-591's CSP and TASK-537's cookie register) or the tests are stale against an approved change, and fix the right side.
- Found by: orchestrator, reading TASK-618's CI run.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the sitemap generator under `src/` and `tests/integration/sitemap.test.ts`; the consent and analytics loader files and `tests/consent-active/`; the cookie register if the fault is there, `docs/tasks/TASK-619.md`, the TASK-619 row.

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

- 2026-12-10: re-proved both on main (CI run 48499660737). Sitemap: the three extra static rows
  per locale are `how-it-works`, `guarantee`, `for-florists` (TASK-576 approvals); no legal page.
  Consent: both cases red since at least 2026-12-09 00:43 (run 48198612795), before PR 804.
- 2026-12-10: sitemap pin rewritten to the exact URL list plus an absence check; consent-active
  fixture case rewritten to spec 023, a new AC-2 case added, the `_ga` lifetime read as 365 days.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#823](https://github.com/itsahmeds/flowers-overseas/pull/823). **Both faults were stale tests.
No application code changed.** **Sitemap:** the generator is right. The three extra static rows
per locale are `/how-it-works`, `/guarantee` and `/for-florists`. TASK-576 (PR 752) recorded
their `info_page_file` approvals on 2026-12-10 (delegated), and that made them `index,follow`.
`help`, `about` and `delivery` are still held, and so is every legal page (`imprint`, `terms`,
`privacy`, `cookies`, `cancellation`). None of them is in `static.xml` (CRAWL-2 holds).
`tests/integration/sitemap.test.ts` now pins the crawl at `24 + listings` (was 18). It pins
`staticSitemapEntries` to the exact five URLs through `infoPagePath()` (was a count of 2), and it
asserts the eight held pages are absent from the whole crawl. Two local mutations of the
generator were run in a throwaway unit probe of those same assertions: dropping `guarantee` and
ignoring the approval. Both went red, and the restored generator went green. **Consent-active
:195:** stale since TASK-492 (PR 531). Spec 023 AC-1 and AC-4 (§5, "`AnalyticsScripts` renders
the bootstrap only") remove the `<script src=…gtag/js>` element from every build. The loader
injects it only after a grant. The case now asserts that the served HTML carries
`data-fo-ga4="G-FIXTURE00"`, has no Google script element, and makes no Google request before
consent. A **new case** (AC-2, AC-31) clicks Accept all and asserts: exactly one
`gtag/js?id=G-FIXTURE00` request, aborted and never answered; one `config` command for that id;
and no CSP violation, enforced or report-only, against a Google URL. **Consent-active :471:**
every register row was listed; only the literal "730 days" was missing. TASK-491 (PR 527, spec
023 §8 and AC-32) moved `_ga` and `_ga_*` to 365 days. The case now reads both rows from the
register and asserts that each `dd` says "365 days". PR 804's CSP is not involved: `/en` uses the
static policy, whose consent-active `script-src` lists `https://*.googletagmanager.com`.
TASK-537's register is not involved either. Whether GA4 loads after consent is proved by the new
case in CI on the PR head. That verdict is in the PR description. Tests: integration 1 file (2
cases changed), consent-active 1 file (2 cases changed, 1 added). No local build or Playwright
run (CI only).

**Carry-forwards (comments only, outside this task's files):** the `consent-active` job comment
in `.github/workflows/ci.yml` (:2184, "their first case asserts the tag element is in the served
HTML") and the header of `tests/support/consent-active.ts` ("its documents load the real tag
URL") still describe the pre-TASK-492 model. The rest of spec 023 T-01/T-02 (six pages × three
consent states, the exact §5.2 `config` options, the reload timing) is still not a browser test.
TASK-492's browser e2e carry-forward stands for those.
