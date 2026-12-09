# TASK-562 — `checkout.basket.included` in `de` and `pl` goes back to the English text: it is price text, which `draft-policy.json` and spec 003 A15 reserve for a person, so TASK-556's agent drafts may not ship; the two `i18n-drafts` cases turn green

Row: `TASKS.md` → TASK-562. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-562`; keep it current by editing this file, not the row.

## Binding

Set `checkout.basket.included` in `messages/de.json` and `messages/pl.json` back to the `en` text exactly as other price-text keys that wait for a person are handled (follow `draft-policy.json` and spec 003 A15 clause 4), so `tests/unit/i18n-drafts.test.ts` passes in full. Do not weaken the policy. TASK-556's AC-34 de/pl clause becomes a carry-forward for the founder's translator decision. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-09, TASK-560's escalation, answered:** option (a), English in de and pl until a person
  writes the price text (orchestrator, under the founder's delegation).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: de and pl `checkout.basket.included` set back to the `en` text; i18n-drafts green. PR 716.

## Result

PR 716. Ruling (orchestrator, under the founder's delegation, 2026-12-09): option (a) of
TASK-560's escalation, the English text in `de` and `pl` until a person writes the price text.
`messages/de.json` and `messages/pl.json` L498 `checkout.basket.included` now equal `en`; the
meta stays `{ source: "machine", sourceHash: sha256(en) }`, as `trust.price.name` and the other
excluded price-text keys. `content/i18n/draft-policy.json` is untouched. No test added: the two
T-35 cases in `tests/unit/i18n-drafts.test.ts` were red on main and are the proof; the file passes
45/45, `i18n-messages-schema` 27/27. Gates: typecheck 0, format:check 0, i18n:check 0,
check:no-db 0, codebase:map --check 0.

**Carry-forward:** spec 010 AC-34's de/pl basket note (TASK-556) waits for the founder's
translator decision; when a person writes the two texts they land as `source: "human"`.
