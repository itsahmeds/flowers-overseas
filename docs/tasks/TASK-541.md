# TASK-541 — Product page sideways scroll before photos load

Row: `TASKS.md` → TASK-541. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-541`; keep it current by editing this file, not the row.

## Binding

The product page at 390 px scrolls sideways until the gallery photos load: the photos' alt text widens the gallery (found by TASK-539). Specs: `specs/004-design-system-layout.md`, spec 042 gallery; bug in merged work. Visible to every phone buyer before images load; fix the cause, never overflow-x hidden on a wrapper. See `docs/tasks/TASK-539.md` Result. Work order `.claude/state/wo-1208.md`.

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

- 2026-12-08: e2e `tests/e2e/product-gallery-unloaded.spec.ts` written; red on main in the slot (752 px at 390, every locale, images blocked), green with images allowed.
- 2026-12-08: fix in `Gallery.tsx` (`max-lg:contain-inline-size` on the photos root); probe on main's build: 752 -> 390 in all eight pages. 

## Result

PR [#653](https://github.com/itsahmeds/flowers-overseas/pull/653). Cause: below `md` the product
page grid has one implicit `auto` column, and a grid item's automatic minimum is its min-content.
An unloaded `<img>` lays out its alt text, the phone strip's items cannot wrap, so the strip's
min-content (the photographs side by side, 752 px) grew that column. Fix in
`src/modules/ui/product/Gallery.tsx`: the photos root carries `max-lg:contain-inline-size`, so the
gallery has no intrinsic width and takes its column's; from `lg` it stays the subgrid it was. The
shared component fixes the plan page's gallery slot too (same implicit column, below `lg`). Alt
text, the soft-loading backdrop and the LCP hero are untouched; no `overflow-x` anywhere.

New e2e `tests/e2e/product-gallery-unloaded.spec.ts` (desktop project, viewport 390 x 844), eight
product pages (amber-hour and small-kindness in en, en-gb, de, pl), each asserted to hold more
than one photograph: (1) every image request aborted, no photograph loaded,
`document.documentElement.scrollWidth <= 390`; (2) images allowed and settled, same bound. In the
build slot against `next start`: main's build red at 752 on (1), green on (2); this branch green
on both, and `product-gallery-containment.spec.ts` (768 to 1600) and `product-v3.spec.ts` (desktop
and mobile projects, 31 passed, 31 skipped by project) green.

Gates one by one: typecheck 0, lint 0, format:check 0, i18n:check 0, check:no-db 0,
codebase:map --check 0, `tests/unit/product-page.test.tsx` 73/73. Clean-env staging `pnpm build` 0
in the slot. Builds in the slot: one staging build of main (its runtime needs secrets, so it could
not be served), one plain build of main for the red run, one of the fix for the green run, the
clean-env staging build last.

Carry-forwards: none.
