# TASK-604 — Header, phone chrome, menu and search e2e reds triaged and fixed

Row: `TASKS.md` → TASK-604. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-604`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-5: header, phone chrome, mega menu, search and country chooser suites red
- Severity: P2
- Where: `src/modules/ui/layout/*`, `src/modules/ui/shop/CountryPicker.tsx`
- Owning spec: 004
- Proof: e2e `header`, `header-in-context`, `phone-chrome`, `mega-menu`, `search-everywhere`, `text-fit`, `country-chooser`.

For each red test named above (assertions in `docs/tasks/TASK-578.md` `## Result`): decide whether the app is wrong or the test was left behind by a later approved design (cite the `docs/design/` file or spec amendment). Fix the app where the spec and design still want the tested behaviour; update the test only where an approved later change made it stale, and say which in `## Result`. Never weaken an assertion to go green. Do not build or run Playwright locally: prove green with the `qa:sweep` label on your PR (CI run), at most three runs.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/ui/layout/**`, `src/modules/ui/shop/CountryPicker.tsx`, `src/modules/ui/primitives/**`, the e2e files QA-5 names, `tests/support/text-fit.ts`, `docs/tasks/TASK-604.md`, the TASK-604 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From TASK-604 itself (2026-12-10), left for a new row (outside this brief's Only touch):**
  1. **AC-118 (b) at 768 px on the hubs (text-fit, 9 reds).** `h2#hub-about-heading`
     (`src/modules/catalog/ui/CategoryHubPage.tsx:102`, `OccasionHubPage.tsx:178`) and
     `h2#occasions-dated-heading` (`OccasionsIndexPage.tsx:181`) sit in a
     `md:grid-cols-[4fr_7fr]` section whose first column measures 212.4 px at 768 against the
     heading's 12 "0" advances, 216 px. The app is wrong; one fix that moves no baseline (no visual
     case runs at 768) is to start the two columns at `lg` instead of `md` in those three sections.
  2. **`CountryPicker.tsx:235`**: `` `fo-country-field placeholder:text-ink-3${home ? "fo-country-field-phone" : ""}` ``
     lacks the space before `fo-country-field-phone` (TASK-543), so on the home, the hubs and the
     header selector neither the placeholder colour nor the 44 px phone half applies. Fixing it
     moves the phone and home baselines (refreshed after TASK-543 with the bug in them), so it
     needs a baselines refresh in the same PR: not done here.
  3. **`HEADER_STICKY_HEIGHTS` in `src/modules/ui/layout/header-model.ts`** still says 114 from
     `md`; the boards and the build draw 113 (the e2e suites now assert 113). Changing it means
     changing `tests/unit/header-search.test.tsx:155` and `tests/unit/ui-site-header.test.tsx:733`,
     outside this brief. On a phone the board's `.sx-prow` (56 px, rule inside) draws 121 where
     spec 045 AC-42 and the build say 122: the spec number holds; the board is 1 px off.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10 08:30: re-read the sweep run 48437008365's logs per test; PR 775's diff touched only `tests/a11y/header.spec.ts` (green since) and no e2e suite of QA-5. Stale cases updated in header, phone-chrome, mega-menu, search-everywhere and country-chooser (PR 799, draft). Next: header-in-context and the last two from the run's artifacts, then CI with `qa:sweep`.
- 2026-12-10 08:40: header-in-context's 14 reds are spec 049's prebuilt 404 plan pages; test set aside by `.meta` status. PR 799 ready with `ci:full` and `qa:sweep`; sweep run on `1b0b74bed`.
- 2026-12-10 09:30: run 2 read; `:377` selector fixed, `/pl` shift diagnostics added; run 3 (last) on the head.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 799. QA-5 re-proved on the sweep run 48437008365 (its JSON report and job logs); every red
was real on `main`. PR 775 (TASK-602) touched only `tests/a11y/header.spec.ts` of these suites
and that test is green on `main`; none of the e2e reds below moved with it. No app file changed:
all but one red were tests left behind by later approved changes, and the one app defect
(text-fit) lives outside this brief's Only touch (carry-forward 1). No test was weakened: each
updated assertion names one value. Local gates: `typecheck`, `eslint` and `prettier --check` on
the touched files, `i18n:check`, `check:no-db`, `codebase:map --check`, each exit 0. Nothing was
built or run in a browser locally.

| Test (xN: test titles; each red in every project it runs in) | Verdict | What changed it, and the update |
|---|---|---|
| `header.spec.ts:144` x4, desktop (114 vs 113) | stale | Spec 045 §14 A-founder-2026-11-08a item 2's fallback ("`HEADER_STICKY_HEIGHTS` records its heights"); `chrome-desktop.dc.html` `.sx-r1` 64 + `.sx-r2` 48 with its rule inside (`box-sizing: border-box`) + `.sx-hdr`'s bottom rule = 113. Test: 113. |
| `header.spec.ts:373` | stale | Spec 045 item 2 (AC-41, TASK-520) and spec 004 AC-93 (TASK-384). Test: the chrome's forms are exactly the bar field, bar selector, Menu field, Menu selector, with their actions; no control outside them; the old band and its words absent. |
| `header.spec.ts:535` x4 | stale | Spec 045 item 2's fallback: the items left the logo's row. Test: the field keeps the board's 16 px from the logo (`.sx-r1 gap: 16px`) and the first item sits below the logo, same four cases. |
| `header.spec.ts:696` | stale | Same two changes. Test: every header button is a submit inside the search or selector form, and there is one at least. |
| `header-in-context.spec.ts:350` | stale | Spec 049 (TASK-482): a build with no database prebuilds `/{locale}/{country}/flower-subscription` as a 404 (`plan-route.tsx`); the crawl read those 14 manifest routes as pages. Test: routes whose `.meta` says 404 are set aside and must be exactly those plan pages. |
| `phone-chrome.spec.ts:89` x20 (65) | stale | Spec 045 AC-42 (65 to 122). Test: 122. |
| `phone-chrome.spec.ts:138` x2 (58 vs 59) | stale | Spec 011 AC-9 (For florists in the header in every locale; TASK-210). Test: the Menu's page links are exactly `["for-florists"]` and are counted. |
| `phone-chrome.spec.ts:247` (77) | stale | Spec 045 item 2's fallback. Test: 113. |
| `mega-menu.spec.ts:57` x5 (8 vs 6) | stale | TASK-384 put the selector, bar and Menu, in the `fo-mega` group (`SendingToSelector.tsx:86`). Test: the six items by `data-fo-mega` in row order, the other two exactly `bar` and `sheet`, all closed. |
| `mega-menu.spec.ts:220` | stale | The home's rows draw Flowers' featured image at the same variant (`fo-bq-034-hero/384.avif`), filled from memory cache. Test: the same assertions on `/en/help`, a crawl-set page with no bouquet. |
| `search-everywhere.spec.ts:58` x3 (114) | stale | As `header.spec.ts:144`. Test: 113 from `md`. |
| `search-everywhere.spec.ts:160`, `:200` | test race | The letters were typed before the after-paint island mounted, so it never saw an `input` (spec 045 item 3: until it loads the native form takes the typing). Test: waits for `role="combobox"`, which the island sets on mount, before typing. |
| `country-chooser.spec.ts:92` x6, `:117`, `:259`, `:300` | stale | The header's selector is on the chooser page too (`choose-country-desktop.dc.html` draws `.cm-seld`; AC-93; TASK-384), with its own list, chips, field and remember line. Test: read inside `<main>`. |
| `country-chooser.spec.ts:158` (the `/search` shape) | stale | Spec 004 AC-78 ("spec 045's results with `q` for search") and spec 045 §14 A-orchestrator-2026-10-24 item 1 (TASK-402). Test: `/search` lands on `/en/search?to=pl`. |
| `text-fit.spec.ts:164` x9, 768 px hubs | **app wrong**, not fixed here | AC-118 (b): the hubs' `md:grid-cols-[4fr_7fr]` sections give the heading 212.4 px against 216 px. Files outside the Only touch: carry-forward 1. |

CI, sweep run 48464939921 on `1b0b74bed` (label `qa:sweep`; the first run, 48464479014, was
cancelled by the `ci:full` label's event in the same concurrency group): every QA-5 red above
passed except text-fit (9, carry-forward 1) and two of `header.spec.ts`: `:377` (my own selector:
`inChrome("input, select, textarea, button")` distributed only the first control, so it counted
the page's own buttons; fixed to one `inChrome` per control) and `:148` `/pl` (heights now pass;
the case then reaches its last line, "nothing shifts the page", and measured CLS 0.128 on `/pl`
only, at 1280, in both attempts; it never got that far before). The `/pl` shift's message now
names the shifted sources; run 3's verdict is in PR 799's description. `links.spec.ts:255` (4
locales) is QA-7's (TASK-606), not this brief's.
