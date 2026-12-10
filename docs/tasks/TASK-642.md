# TASK-642 — German and Polish layout: consent buttons on one line, card preview without a shift

Row: `TASKS.md` → TASK-642. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-642`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### DE-1: German and Polish now shown: two layout faults left by TASK-636 part 2 (PR 858)
- German consent sheet at 1440: "Alle akzeptieren" wraps to two lines inside its button. The three buttons keep one size, so reject and accept still look equal, but a two-line button is not the board. Fix by width or layout (the buttons may share a wider row), never by changing the approved copy; check Polish too.
- Product page on `/de` and `/pl`: the card-message preview re-wraps when its handwriting font loads, moving the buy form's lower controls (layout shift about 0.0002). Reserve the preview's size or use a metric-matched fallback so nothing moves; then put the buy form back into `tests/e2e/header.spec.ts`'s shift measurement.
- Found by: TASK-636 part 2 (brief carry-forwards).

No copy change. Baselines through visual-baselines.yml, looked at one by one.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the consent sheet component, the card-message preview, tests/e2e/header.spec.ts, the affected baselines, `docs/tasks/TASK-642.md`, the TASK-642 row.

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

- 2026-12-11: re-proved on main from the committed files: German "Alle akzeptieren" is 111.5 px in Alegreya Sans 700 at 17 px against a 108.7 px track in the 34 rem sheet (Polish "Zaakceptuj wszystkie" 145.6 px, "Odrzuć wszystkie" 117.3 px); the de/pl samples take four Caveat lines at the 200 px card. Consent fix committed (dcffa41a2), draft PR 866.
- 2026-12-11: card preview fix committed (4ad8f4d8d); buy form back in `header.spec.ts`. Next: cheap gates, rebase, ready, `ci:full`, baselines for what moved.
- 2026-12-11: `gates:cheap` PASS on 4ad8f4d8d. CI run 48635856533 on 5b33d8e42: e2e (3 shards, header and card preview cases included), a11y, integration and the new consent-active line counts are green. The only reds were the two de desktop baselines this change moves, commitlint on one subject (reworded), and the known `admin-scans`. Both baselines are committed (9ab8d03a6) and the label is re-fired.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 866. **Consent sheet** (`ConsentBannerView.tsx`):
- From `sm` the sheet is shrink-to-fit with a 34 rem floor. Every panel child except the answers' row is `contain-inline-size`, so three equal tracks of the widest label set its width.
- The row has three columns from `md`; between 640 and 767 px the answers stack, as on the phone.
- English stays 544 px. German is 560 px in CI's Chromium, and Polish grows to fit "Zaakceptuj wszystkie".
- No copy changed.

**Card preview** (`PrintedCardPreview.tsx`):
- The sample is a fixed four-line box (`line-clamp-4 h-[110px]`), so Caveat swapping in repaints and moves nothing.
- Every shown locale's sample takes exactly four Caveat lines at the 200 px card, and the English card is pixel-identical.
- The buy form is back in `tests/e2e/header.spec.ts`'s shift measurement.

**Tests:**
- Unit `consent-islands.test.tsx`: 9 cases. They lay out each shown locale's labels with the Alegreya Sans 700 metrics at 768, 1440, 767 and 320 px.
- Unit `product-card-preview.test.tsx`: 2 cases. They set each sample in the Caveat files at 164 px.
- consent-active: 4 browser cases counting line boxes at 1440, 768, 640 and 390.
- e2e `product-card-preview.spec.ts`: 4 cases. Once Caveat is loaded, no shift has a source in the buy form, and the sample is 110 px and unclipped.

All of these were red before the fix, apart from the browser cases, which CI proves on the head.

**Baselines moved:** `consent-shown-de-desktop` and `consent-settings-de-desktop` only. I looked at both: each answer is on one line and the three are equal. No local build or browser run.

**Files outside "Only touch":** `tests/visual/__screenshots__/visual-baselines-manifest.json`, one hash for the moved baseline.

**Left for others:** `admin-scans` is still red on main (held for the founder).
