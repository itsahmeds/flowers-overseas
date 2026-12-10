# TASK-635 — Florist guide sample order in German and Polish

Row: `TASKS.md` → TASK-635. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-635`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### I18N-4: the florist guide's sample order is English on /de and /pl
- `src/config/florists.ts` sample order: delivery note "Please call when you are downstairs." and card message "Happy birthday, Mama! All my love from London." render in English on `/de/fuer-floristen/so-kommen-auftraege` and `/pl/dla-kwiaciarni/jak-przychodza-zamowienia`. Localise the sample per locale as data (machine drafts, spec 003 -10c); the crawl `tests/e2e/i18n-no-english-crawl.spec.ts` goes green.
- Found by: TASK-631 crawl (PR 843, CI run 48553494005).

Start after TASK-629 merges (it also edits `src/config/florists.ts`).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/config/florists.ts` sample order data, its message keys and meta if any, its tests, `docs/tasks/TASK-635.md`, the TASK-635 row.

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

- 2026-12-10: re-proven on main (the crawl detector flags "Please call when you are downstairs." on the de and pl walkthrough); `floristsConfig.example.byLocale` (de, pl machine drafts) resolved in `exampleFloristOrderView` on the fallback chain; unit tests red then green, five mutations red; cheap gates 0; draft PR 854. Next: rebase, ready, `ci:full`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 854 (https://github.com/itsahmeds/flowers-overseas/pull/854). The finding was real on main: the crawl's English detector flagged the delivery note on both florist guide walkthroughs (the card message was English too, though it trips no marker). `src/config/florists.ts`'s sample order gains `example.byLocale` with `de` and `pl` rows (card message and delivery note, machine drafts per spec 003 -10c item 1, unreviewed, no dash); the English words stay as `cardMessage`/`deliveryNote`, so the demo order and `en`/`en-gb` are unchanged. `exampleFloristOrderView(locale)` picks the first row on the locale's fallback chain, else English; that consumer (`src/modules/partners/ui/inbox/example.ts`) is the one file beyond "Only touch", nine lines. Tests, unit only: 5 new cases in `tests/unit/florists-pages.test.tsx` (the crawl's own `englishInDocument` over the rendered de and pl landing and walkthrough, the words in the accepted screen, en/en-gb unchanged) and 3 in `tests/unit/florists-config.test.ts` (drafts not English, schema refusals); five mutations each turned a case red. The built-site half is CI's `tests/e2e/i18n-no-english-crawl.spec.ts` under `ci:full`. No new message key, no new `en` copy, no local build or Playwright. Nothing handed on.
