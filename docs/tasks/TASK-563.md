# TASK-563 — Admin blog editor cover picker: the visible cover field drawn in `docs/design/wireframes/admin-blog-edit-*.dc.html` (PR 717): choose an approved `context` or `brand` photo, its alt text field, and the two rule messages in their error states; PR 709 built the rules behind two hidden inputs only

Row: `TASKS.md` → TASK-563. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-563`; keep it current by editing this file, not the row.

## Binding

Build the admin blog editor's cover field exactly as `docs/design/wireframes/admin-blog-edit-desktop.dc.html` and `-mobile` draw it (PR 717's new band): pick an approved `context` or `brand` media asset with variants, edit its alt text, and show `admin.blog.rule.coverAsset` and `admin.blog.rule.coverAlt` in their error states. Reuse the rules PR 709 built (read `gh pr diff 709`); replace the two hidden inputs. Field labels are spec 044 §7's slots. Work order `.claude/state/wo-1208.md`.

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

- 2026-12-09: cover field (`cover-field.tsx`), its words (`blogCoverField` in `view.tsx`), the
  admin reads `blogCoverFacts`/`blogCoverChoices`, the picker at `/admin/media?attach=blog`
  (`cover-picker.tsx`), Remove via `coverRemove`, 21 new `admin.blog` keys; unit test green.
  Next: gates, integration run on a scratch Postgres, PR.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
