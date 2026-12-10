# TASK-624 — Support mailbox set; imprint, terms and privacy published

Row: `TASKS.md` → TASK-624. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-624`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### DEC-2: set the support mailbox and publish imprint, terms and privacy
- Severity: P1 (launch: trader identity incomplete without it)
- Founder, 2026-12-10: "adam@flowersoverseas.com - is current... but in future we will change to support@flowersoverseas.com".
- Where: `src/config/company.ts` `supportEmail` (optional, `isTraderIdentityComplete()` gates the three pages, spec 041 §2 AC-2). Set it to `adam@flowersoverseas.com` in that one place; everything that prints the support address must read it from there (grep for any second copy and remove it), so the later switch to support@ is one line.
- Proof: unit tests that the three pages exist and print the address once the field is set (red before); pages:check, sitemap and the legal tests updated where they pinned "unpublished" (cite this finding). Legal text itself unchanged (lawyer-held).
- Found by: founder answer on CRAWL-2.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/config/company.ts`, any second copy of a support address under `src/`, the legal/pages/sitemap tests that pinned the pages as unpublished, `pages:index` generated output if it changes, `docs/tasks/TASK-624.md`, the TASK-624 row.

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
