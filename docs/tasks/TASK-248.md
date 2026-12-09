# TASK-248 — Text fits between 768 and 1279 px: the header pills, the occasion page note, and a gate

Row: `TASKS.md` → TASK-248. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Keep it current by editing this
file, not the row.

## Binding

**2026-12-09:** the open question that blocked this task is settled by the delegated ruling A-orchestrator-2026-12-09a (PR 698). Read that amendment first; where it and anything below disagree, the amendment wins.

**Blocked: no approved clause covers this band.** Spec 004 §13 Q18 ("Does text fit between 768
and 1279 px?") is open: "No AC checks this band". Its default is "a gate in the AC-41 page set at
768 and 1024 that fails when any text node's box overflows its container or the page scrolls
sideways". Unblock by: the founder rules on Q18, a spec writer records the ruling as a spec 004
§14 amendment with AC and T ids, and the orchestrator then fills this brief's Binding with them.
Until then no agent builds it (`CLAUDE.md`: no application code without a spec).

What the fix must cover once unblocked (QA 2026-10-18, QA-1 and QA-2 on `c8d3b334`, screenshots in
`.claude/state/qa-2026-10-18/`):

- **Q18-05 (P2), every page, 768 and 820.** The second header row of nav pills runs off the right
  edge: "Destinat" is cut mid-word with no scroll hint (fits at 1024). `QA-1-N03.png`, `QA-1-N13.png`.
  AC-49's `scrollWidth` clause holds today; the row clips inside its own box.
- **Q18-04 (P1), country occasion pages, 768** (for example `/en-gb/poland/occasions/mothers-day`).
  The "P.S. Ordering opens soon. Every price here is the price you will pay..." note is a 58 px
  column, 12 lines tall, beside the date card. `QA-1-N13.png`.
- **Q18-02 and N-02 (P1), every shop and category listing, 768 and 820** (about 1,000 of 1,100
  listing URLs). "84 bouquets · page 1 of 7" is a 50 to 63 px column, one word per line, beside "Our
  order is the order we chose ourselves...". `QA-1-N01.png`, `QA-2-shop-820.png`. **TASK-241 rebuilds
  this toolbar row** and carries a 768 and 820 case; this task's gate must hold it as well.
- **Q18-03 (P1), category hubs, 1024.** "We can make 40 of them there." is a 9 px column beside
  "See them with prices for France". `QA-1-N12.png`. **TASK-188 R4 rebuilds these rows** and carries
  the case; this task's gate must hold it as well.
- **The gate.** Whatever Q18's ruling says, the gate runs over the AC-41 page set at 768, 820 and
  1024 in `en`, `en-gb`, `de`, `pl`, and fails on a text node whose box is narrower than one word
  per line (a column under 12 characters wide that holds more than one word) or that overflows its
  container.
- **Copy.** None. No new public copy; `en-gb` sits at 4.98% of the 5% line. A fix that needs a
  new string stops for the founder's batch.
- **Review class.** Presentation (CSS and its tests) is review-only; the PR keeps the breaker if the
  gate lands as a `scripts/` gate or a CI workflow change (`CLAUDE.md` DoD §4). The reviewer
  confirms the class against the diff.
- **Tests.** One regression test per bug id above, each red on `c8d3b334`'s CSS: assert the
  measured box, not the set of boxes.

## Read

- `specs/004-design-system-layout.md` — `## 0. Index`, §13 Q18, AC-41, AC-45, AC-49
- `docs/codebase-map.md` — the header, `ListingToolbar`, `OccasionHub` and country occasion page
- `.claude/state/qa-2026-10-18/QA-1.md` and `QA-2.md` (Q18-02 to Q18-05, N-02)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/plan-tasks` (2026-10-18):** dispatch only after TASK-241 and TASK-188 merge, so the
  toolbar and the hub rows are not built twice; sibling of the same listing components, so one
  agent.

## Escalations

- 2026-10-18: Q18 is a founder ruling (spec 004 §13). Asked via the PR body of the planning PR.
  Answer: `open`.
- 2026-12-09 (implementer): **AC-118 (b) read literally fails the boards' own layouts.** "12
  advances of '0' in its own computed font" scales with the font: for a 40 px display H2 it is
  about 290 px, so every split section head of the guide (`h2#corridor-*`, 250 to 280 px at 768
  to 1024) fails, as do the destinations H1 and the FAQ H2. Two readings are open: (1) the rule
  holds display type too, and the guide, hub and home split heads stack below `lg`; (2) the
  threshold is body text's (a 12-character column of the body face, about 100 px), so display
  heads pass. The gate is built to the literal text; the orchestrator rules which. A second
  reading is already applied and recorded: (b) fails a box only when its text wrapped onto a
  second line, so a two-word label set whole on one line ("By price", the footer links) is not a
  "squeezed column" (the brief's "a column under 12 characters wide that holds more than one
  word"). Without it 136 of 144 pages failed on nav and footer labels.
- 2026-12-09 (implementer): **the country.** AC-118 says "the first shop country in `sortWeight`
  order, Poland with today's data". With today's data every country has `sortWeight` 0 and
  `shopCountries()` ties on the name, so the first is France (`SHOP_COUNTRIES_TODAY[0]`). The
  gate follows the rule (never a typed country) and runs France.
- **Answered 2026-12-09** by the orchestrator under the founder's delegation (recorded as
  delegated, not the founder's words): (1) the twelve-advance minimum is measured in each
  element's own font, display type included; fix the layouts, stacking a split layout below a
  named breakpoint is allowed; (2) the one-line reading is accepted: a box fails only when its
  text wraps; (3) the country comes from data (France today), never a typed Poland.

## Progress

- 2026-12-09: the measure (`tests/support/text-fit.ts`), its fixture cases and the 144-load gate with the four named cases pushed red-first (PR 701, draft).
- 2026-12-09: ran once on a local clean-env build (slot held, server stopped by PID): fixture
  cases 8/8 green; T-125's named cases green (Q18-02, Q18-03, Q18-05 hold, Q18-04's date card and
  note are gone); header row, page width and clipping (rules a and c) green on all 144 loads.
  **AC-118 red on 59 of 144 loads, all rule (b)**, by component (failure count over all loads):
  category tiles' H3 (96), occasion dates table links (72), product card titles at 768 in the
  four-column grid (44, 143 px against 149), hub date cards (21), guide calendar cells (18),
  guide first dates (14), the guide's split H2s (about 70 over ten heads), destinations H1 (8),
  FAQ H2 (7), home hero H1 at 768 (4). No fix is in the PR: most need the ruling above, and the
  rest (grid to three columns at `md`, tiles, tables) change the boards' tablet layout.
- 2026-12-09: rulings in; layouts fixed (below). Second local run on a clean-env build: 193 of
  193 green (8 fixture cases, the 144-load case count, 144 loads, 40 named cases).

## Result

PR 701. **The gate:** `tests/support/text-fit.ts` (the in-page measure: rules a, b and c),
`tests/e2e/text-fit-measure.spec.ts` (8 fixture cases, T-124 unit), `tests/e2e/text-fit.spec.ts`
(144 loads of AC-118 with a case-count test, and T-125's named cases for Q18-02/N-02, Q18-03,
Q18-04 and Q18-05). **The fixes**, all tokens and logical properties, the boards' layout kept
from `xl` (1280) up: the card grid (`Grid` `2-4`, the home's `four`) and the category tiles three
across from `md`, four from `lg`; the listing split (`ListingSubsection`) and the guide sections
(`CorridorSection`) stacked below `lg`, the guide's 5fr to 7fr at `lg` and the board's 4fr to 7fr
at `xl`; the guide's first dates and the occasions index date cards one per line from `md`, two
from `lg` on the index, three from `xl`; the destinations head stacked below `lg`; the home hero
copy eight columns to `lg`; the home FAQ stacked below `xl` (new `Grid` variant `1-3-xl`). No new
copy. **Interpretation recorded:** de and pl have no authored guide (`content/corridors/` holds
`en` and `en-gb`), so the guide's URL there answers 404 and the gate measures the localised
not-found document served at it, keeping 144 loads; the header case skips those two URLs.
**Carry-forwards:** the `ar-XB` visual baselines and any tablet screenshots re-run in CI; T-124's
"red with the threshold at 0, red with `de` dropped" mutation runs were not made (work order: no
mutation proofs); `docs/design/` boards draw 1280 and up and phone, not the 768 to 1279 band, so
the tablet stacking is the implementer's choice the amendment allows, for the designer to draw.
