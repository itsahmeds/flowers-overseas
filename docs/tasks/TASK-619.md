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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
