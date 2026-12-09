# TASK-559 — The Wyoming company identity on every public surface (spec 041 A-founder-2026-10-23): `CompanySchema` and `company.ts` for Flowers Overseas LLC (no VAT id, `region` for a US address, GDPR representative slots), the footer colophon and about block, the `Organization` JSON-LD, no person's name, and the RoPA controller block

Row: `TASKS.md` → TASK-559. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-559`; keep it current by editing this file, not the row.

## Binding

Build spec 041 A-founder-2026-10-23 as written (AC-35, AC-36, AC-37, AC-39, AC-40; T-37 to T-41; amended AC-2, AC-11, AC-19, AC-29): the `CompanySchema` rules, the committed Flowers Overseas LLC identity in `src/config/company.ts` exactly as the spec gives it, the colophon and about block, the `Organization` JSON-LD, the no-name and no-EIN scans, and the RoPA controller block. `supportEmail`, the GDPR representatives and the lawyer's texts stay absent: never invent them; `isTraderIdentityComplete()` stays false until the founder adds `supportEmail`. Also fix `infoPages.company.notRegistered` if TASK-437 left the Estonia wording. Match `docs/design/`. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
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

- 2026-12-09: `company.ts` is the LLC (schema per AC-35), `formatAddressLine()` feeds the colophon,
  about, legal slots and buyer emails; `Organization` gains `legalName` and `address`;
  `COMPANY_US_EIN` env key. PR 710 draft.
- 2026-12-09: Art. 27 slots in the privacy view, RoPA controller block, T-37 to T-41 unit tests,
  e2e footer and schema assertions, buyer email snapshots. Next: CI, then the footer's Linux visual
  baselines via the `visual:baselines` label (runbook `visual-baselines.md` §2).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
