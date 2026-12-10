# TASK-633 — Tests follow the published legal pages; photo-morph timing holds on CI

Row: `TASKS.md` → TASK-633. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-633`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### UNIT-4: reds on main after the legal pages went live (PR 831), and the photo-morph flake
- `tests/unit/sitemap-fixtures.test.ts` noindex cases ×2 red on main; `tests/e2e/links.spec.ts:277` still expects no "Imprint" in the footer. Update both to the published legal pages (noindex, out of the sitemap; spec 041 §2), regenerating fixtures with the repo's script.
- `tests/e2e/photo-morph.spec.ts` (L248, L463: LCP medians within 50 ms) failed on three unrelated PRs: make the timing check robust on CI (more samples or a bound CI can hold) without dropping what it proves.
- Found by: TASK-626 fixer (PR 834); photo-morph also in TASK-605 and TASK-621 runs.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `tests/unit/sitemap-fixtures.test.ts`, `tests/fixtures/seo/sitemap/`, `tests/e2e/links.spec.ts`, `tests/e2e/photo-morph.spec.ts`, `docs/tasks/TASK-633.md`, the TASK-633 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-10, photo-morph is a product race, not a timing bound (to the orchestrator; `open`).**
  The CI logs show the 50 ms bound never failed. In all five failing runs (48546705755 on PR 834;
  48518892615 and 48513244716 on PR 825; 48487642600 and 48478444544 on PR 802), first try and
  retry alike, the red is `photo-morph.spec.ts:490`, `expect(morphed).toBe(true)` on an "on" arm
  (run 1 to 5, never the same one), and in 48518892615 and 48487642600 also T-8 `:444`
  (`revealed` false on the home card). The one run that reached the
  medians printed `on 192 ms, off 160 ms, delta 32 ms`, inside the bound. The retry trace of
  48546705755 carries the cause: `InvalidStateError: Transition was aborted because of invalid
  state. ViewTransition opt-in disabled` on the arriving product page. Chromium
  (`view_transition_supplement.cc`, `ResolveCrossDocumentViewTransition`) skips an inbound
  transition with `kOptInDisabled` when the new document's `@view-transition` opt-in is off at its
  first rendering step (`pagereveal`). The product page's only opt-in is `<style data-fo-morph>`
  (`Gallery`), and `armMorph()` (`src/modules/ui/motion/morph.ts`, called from `MotionIsland`'s
  effect) sets that style's `media` to `not all` as soon as it runs ("turns the product page's own
  rule off as well"). On a busy runner the cached chunks hydrate before the first frame, the rule
  goes off before `pagereveal`, and the buyer's morph is lost. A real buyer on a slow device can
  hit the same race, so the test is right to be red; widening the bound, adding samples or
  retrying until a morph happens would hide it. The fix is in `morph.ts`, outside this brief's
  "Only touch". Proposed (one line plus a guard): on load, defer the first `arm(null)` until after
  the reveal, e.g. `requestAnimationFrame(() => { if (from === null) arm(null); })` (rAF callbacks
  run after `pagereveal` in the same rendering step), or leave a document's own server rule alone
  and rely on `pageswap`'s existing `skipTransition()` for every non-card navigation. Both keep
  AC-8 (Back/Forward between product pages never morph: `pageswap` skips `traverse`). Needs a new
  row on spec 042 (AC-8, AC-9) with `src/modules/ui/motion/morph.ts` and
  `tests/unit/` for the morph module in its "Only touch"; `photo-morph.spec.ts` stays as it is.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: re-proved UNIT-4 on main. `sitemap-fixtures.test.ts` red ×2 (fixture compare, count 36 vs 48); `links.spec.ts:277` red in CI run 48546705755 ("footer: Imprint"). Regenerated `noindex.json` (+12 legal URLs), count 48, new unit case for the twelve; footer test reads Imprint as the live link. Pushed 0bf950ca7.
- 2026-12-10: photo-morph read from CI logs and the retry trace: the failing assertion is "the morph happened", not the 50 ms bound; cause is `armMorph()` switching the arriving page's opt-in off before `pagereveal`. Escalated (below); spec file not changed.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #845 ships the legal half of UNIT-4, both reds re-proved on main first. Unit
(`tests/unit/sitemap-fixtures.test.ts`): `noindex.json` regenerated with
`UPDATE_SEO_FIXTURES=1` (+12 URLs: imprint, terms and privacy in en, en-gb, de and pl), the
info-page count 36 to 48, and one new case holding those twelve URLs in the generator's noindex
set, in the committed `noindex.json` and out of every `<loc>`. It was red on the old fixture (2
failed / 18 passed) and is green now (20/20). With `src/modules/content/legal.ts` mutated so terms
skips the lawyer gate (reverted afterwards) it goes red, along with the fixture comparisons. E2e
(`tests/e2e/links.spec.ts`): "Imprint" comes off the dead-words list. In its place the header
must still not contain it, and the footer's one "Imprint" link must point to
`localePath(locale, "imprint")`. Red before: CI run 48546705755 ("footer: Imprint", /en and
/en-gb, both projects). Green after: CI on #845, since no Playwright runs locally (work order).
The photo-morph half is **not shipped**. The 50 ms bound never failed. The failing assertion is
whether the morph happened, and the cause is a race in `morph.ts`, which sits outside "Only
touch". It is escalated above with a proposed fix for a new spec 042 row.
`tests/e2e/photo-morph.spec.ts` is unchanged, so nothing it proves is weakened. No local build,
Playwright or Lighthouse was run.
