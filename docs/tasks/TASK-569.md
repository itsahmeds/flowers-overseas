# TASK-569 — Linux visual baselines refreshed on main: `lint` fails `visual:baselines --check` because PR 718 (TASK-095) committed `pseudo-rtl/ar-XB-corridor-facts.png` and `ar-XB-corridor-hero.png` for darwin only, so every other CI job skips; tonight's layout PRs also moved pages

Row: `TASKS.md` → TASK-569. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-569`; keep it current by editing this file, not the row.

## Binding

Follow `docs/runbooks/visual-baselines.md` §2 steps 3 to 7 with run 48222679681 (or a later run on main's head if that one failed). Look at every new or changed image and its diff; any image that looks wrong is a finding for the owning task, not a baseline to accept: stop and list it. Commit PNGs and the manifest in one commit naming the run id; `pnpm visual:baselines --verify` and `--check` exit 0. Say in the PR body how many images you looked at and why the changed ones moved. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From the implementer (2026-12-09), held back from run 48222679681, owners to fix the capture, then re-run `visual-baselines` and commit:**
  - `visual/country-shop-mobile.png`: the Garden Letter and Garden Letter + Plush cards are blurred placeholders (image not loaded at capture). The old Linux file stays, so `--verify` reports this one file as `sha256 differs`.
  - 30 `visual/payment-{en-gb,pl,ar-XB}-{being-made,closed,delivered,on-its-way,paid}-{desktop,mobile}.png`: the "Your order" card's product thumbnail is empty. `tests/visual/payment-states.spec.ts` (TASK-265) takes the shot without `settleImages`.
  - `visual/laptop-{home,country-category,occasion-hub,category-hub}.png`: `tests/visual/laptop-band.spec.ts` failed `settleImages` (14 and 1 `media.flowersoverseas.com/.../384.avif` still loading after 20 s), so these four were not re-rendered and stay stale.
  - Pre-existing, already pinned in earlier baselines, accepted again: empty dates tables in the CI build ("Poland's own dates", "When it falls, where we deliver", "The ones with a date"); the sticky mobile header painted over `footer-*-mobile`; sticky action bars over content on `info-legal-mobile` and the florist order pages; a broken gallery image on `/dev/components`; `consent-settings-de-*` identical to `en`. Also seen: on 390 px the hero country search shows "Search all cou" (placeholder cut).

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: run 48222679681 finished (success; 141 passed, 4 laptop-band failed on remote images). Looked at every new and changed image and the changed ones' diffs; committed 275 PNGs and the manifest in 6159e9b4f; 31 held back (Carry-forwards).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 735 commits the Linux baselines and manifest from `visual-baselines` run 48222679681 (main
`a43f82ff0`), which fixes main's `lint` job: `pnpm visual:baselines --check` exits 0 (linux 276,
darwin 93, no darwin-only file). The artifact held 306 PNGs: 111 new, 107 changed, 88
byte-identical. I looked at all 218 new and changed images, and at a diff (old, new, changed
pixels) for each of the 107 changed ones (the run writes no `-diff.png` on `update=all`, so the
diffs were made locally from the two files). 275 were committed (81 new, 106 changed, the
unchanged rest). 31 were held back as findings (Carry-forwards). `--verify` exits 1 on exactly
one file, `visual/country-shop-mobile.png`, the held-back changed image whose old bytes stay;
every other committed Linux PNG matches the run's manifest. No tests added (baselines only); no
build or browser run locally. `typecheck`, `format:check`, `codebase:map --check` exit 0.
