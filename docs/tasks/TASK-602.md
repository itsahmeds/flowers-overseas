# TASK-602 — Keyboard order: header, cancel dialog, account nudge

Row: `TASKS.md` → TASK-602. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-602`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-3: a11y reds: header tab order, post-purchase cancel dialog focus, account nudge
- Severity: P2
- Persona: buyer (keyboard)
- Where: `src/modules/ui/layout/SiteHeader.tsx`; `src/app/[locale]/(checkout)/_views/PostPurchaseBlock.tsx`
- Owning spec: 004, 018
- Proof: `tests/a11y/header.spec.ts:71`, `tests/a11y/spec-018.spec.ts:130,149`.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/ui/layout/SiteHeader.tsx`, `src/app/[locale]/(checkout)/_views/**`, `tests/a11y/header.spec.ts`, `tests/a11y/spec-018.spec.ts`, `docs/tasks/TASK-602.md`, the TASK-602 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **Open, 2026-12-10 (TASK-602, not fixed here):** the phone's focus order is logo, field, basket,
  Menu; `chrome-mobile.dc.html` (2026-11-08, "Focus order") draws logo, basket, Menu, field.
  Desktop wants the field before the basket, the phone after it, so one field element cannot
  satisfy both boards; the fix is a design call (a second field, or a board change). Spec 004/045
  owner.
- **Open, 2026-12-10:** the desktop board's focus order lists no "For florists" link, which the
  header still draws in the end cluster (spec 011 AC-9). The a11y and unit lists include it.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: all three re-proved on run 48437008365's a11y log; header source order fixed and the a11y list moved to the 2026-11-08 board order; spec 018 fixture passes the whole query again; nudge test split JS on / JS off. Next: gates, PR, `qa:sweep` run.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #775. All three findings were real on run 48437008365's a11y log, and none was the component
the finding suspected alone. (1) Header, `tests/a11y/header.spec.ts:71`: the test was stale (5th
stop `INPUT#header-search-q`, the field TASK-520 added on 2026-11-08) **and** the app was wrong
against that same board (`chrome-desktop.dc.html`, 2026-11-08 "Focus order": logo, field, Search
button, selector, account, basket, then the six items): the mega menu row sat before the
selector and basket in the source. Fix: `MegaMenuNav` moved after the Basket in
`SiteHeader.tsx` (the grid places it by class, so nothing moves on screen); the a11y list now
asserts ten stops in the board's order, with selector and mega summaries named. (2) Cancel
dialog, `spec-018.spec.ts:130`: "element(s) not found"; the dialog never rendered because the
spec 018 fixture page parsed its query with the `erase` zod object (TASK-434), which strips
`cancel`, `line` and `account`, so `?cancel=review&line=1` and `?account=sent` drew the plain
page and their axe runs passed on nothing. `PostPurchaseBlock.tsx` was right (the same
autofocused "Keep" as the privacy dialog, whose test passes). Fix: the fixture hands the whole
query to the done page's own parsers. (3) Nudge, `spec-018.spec.ts:149`: the button was reached;
with JavaScript on, Next.js omits the unused form-data argument (`omitUnusedArgs`), so the post
has no multipart field at all, and with it off React's `$ACTION_1:0` carries `"bound":"$@1"`, so
the old `not.toContain("@")` could not pass either way. The app matches AC-52. Fix: two tests,
JS on (the `next-action` header names the action; no non-`$ACTION` field; no `@` outside React's
`$@n` marker) and JS off (the original three assertions, with only the `$@n` marker excused).
Unit: `tests/unit/ui-site-header.test.tsx` "the banner's focus order" (red with the old source,
green now). Outside the Only-touch list, declared in the PR: the dev fixture page and the
existing unit file. Carry-forwards above: the phone order, and For florists missing from the
board's list. The `qa:sweep` a11y result is in the PR.
