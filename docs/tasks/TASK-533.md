# TASK-533 — Mobile layout

Row: `TASKS.md` → TASK-533. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-533`; keep it current by editing this file, not the row.

## Binding

Fix the defects named in the row, each exactly as `docs/audits/qa-2026-12-08.md` records it (evidence, URL, viewport, owning file). Specs: `specs/004-design-system-layout.md`, `specs/008` hubs; bug in merged work. Visible to buyers on every phone; match the boards in `docs/design/`. Each fixed QA id gets a test that fails on main and passes after the fix. Founder request 2026-12-08: "each and every bug is gone". Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-08, QA-24 against spec 004's number (decided in-task, for the orchestrator):** spec 004 item 3 and AC-92 say `PICKER_CHIPS = 6`; with Spain live there are seven shop countries, so the brief's binding clause ("fix each defect exactly as the audit records it") and the spec disagree. Raised to 8 in `src/config/commerce.ts`, with the hub picker card widened from the board's 640 px to 760 px so seven buttons keep one row from `md`. Reverting is one constant. Answer: `open` (orchestrator to confirm or send back).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08 05:30: tests (`tests/e2e/mobile-layout-qa.spec.ts`, three unit files) and the four fixes committed and pushed (draft PR 635). Next: red run on a build of `main`'s `src`, green run on the fix, clean-env build.
- 2026-12-08 05:44: red on a build of `main`'s `src` (5 of 8 cases fail: QA-07 596 px, QA-16 59 px pill, QA-24 six buttons at 390 and 1440, QA-30 two fields), green on the fix (8 of 8). Added the panel's top hairline and the 760 px hub card after looking at the screenshots. Next: cheap gates, clean-env build, PR ready.

## Result

PR #635. QA-07: the hub head grid gets one `minmax(0,1fr)` column (measured cause on `main`: the implicit `auto` track grew to the picker's 576 px phone chip row; page 596 px at 390); the chip row now scrolls inside its card as `category-hub-mobile` draws it, no `overflow-x: hidden`. QA-16: the docked bar's submits use `text-sm` and 14 px padding (two lines at most in the 52 px pill; `pl` was 59 px); only `StickyActionBar`'s layout classes, not FIX531's buy box. QA-24: `PICKER_CHIPS` 6 to 8 and the hub picker card 640 to 760 px (deviation from spec 004's number, see Escalations). QA-30: the Menu panel drops from the 64 px row over the phone search row (`top-[64px]`, top hairline), and the covered field is `visibility: hidden` while the Menu is open. Tests: e2e `tests/e2e/mobile-layout-qa.spec.ts` (8 cases: four QA ids at 390 and 1440; red on a build of `main`'s `src` 5 failed / 3 passed, green on the fix 8 passed, local build slot with a seeded scratch Postgres); unit `ui-phone-chrome` (panel classes and the CSS rule, mutation `visibility: visible` turns it red), `catalog-home` (picker buttons equal today's seven shop countries), `catalog-shop` (`PICKER_CHIPS` 8). The build slot was taken for two `next build` runs (red and green) and the clean-env build, because the defects are layout and only a browser can measure them. Carry-forward: the linux visual baselines for home, hubs, `header-mobile-menu` and the product page's dock change and need the `visual:baselines` refresh; no new copy keys.
