# TASK-625 — Machine translation fills every remaining English line in German and Polish

Row: `TASKS.md` → TASK-625. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-625`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### DEC-1: machine-translate every remaining English line in German and Polish
- Severity: P1 (launch: both languages hidden until done)
- Founder, 2026-12-10: "have an auto translator -- no need to write everything by hand". Orchestrator decision 1 in `.claude/state/decisions-1210.md` (delegated): machine translation is the policy, no human translator.
- Where: the ~45 English lines the crawl found (`.claude/state/sweep-1210/crawl/untranslated-de-pl.txt`; cookie banner, cookie page purposes, "Sympathy" in the German menu, the help page's business link, Polish "Each price includes VAT and delivery to its address.", "A funeral home", "Of which VAT 8%", and the rest), plus any key `pnpm i18n:check` or the draft CLI reports as missing in de/pl. Use the repo's own draft pipeline and meta files (machine drafts, `reviewed: false` as the pipeline marks them). Natural wording, the site's voice rules (`src/config/voice.ts`, no banned words), formal address as the existing de/pl copy uses. Also smooth the stiff Polish lines the crawl listed (DESIGN-2).
- Not in scope: legal pages (lawyer-held), turning the languages on (a later step after a crawl).
- Proof: a unit test that walks the de and pl catalogues and seed copy and finds no value equal to its English source except an allowlist of true cognates/brand names with reasons (red before, green after); i18n:check green.
- Found by: founder answer on SITE-1 / CRAWL-3 / CRAWL-4 / DESIGN-2.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `messages/de*.json`, `messages/pl*.json`, `messages/admin/` de/pl files if present, de/pl seed copy under `seed/data/`, de/pl non-legal content under `content/`, one new unit test, `docs/tasks/TASK-625.md`, the TASK-625 row.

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

- 2026-12-10: re-proved DEC-1 on main (49 English values per locale, the help page's hospital and funeral answer, 18 sympathy, funeral and All Saints' seed rows). Red test `tests/unit/i18n-no-english-de-pl.test.ts` committed first (16 of 27 cases red on the base data).
- 2026-12-10: translated every English message (73 de, 81 pl values incl. 10 smoothed Polish lines), the 18 seed rows and the help answer; policy narrowed per spec 003 A-orchestrator-2026-12-10c (`excluded` empty, `excludedSeedRows` empty); T-35 cases moved to T-53. Next: visual baselines for the de/pl screens whose copy changed, then ready + `ci:full`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
