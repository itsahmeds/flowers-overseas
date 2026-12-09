# TASK-576 — Pre-launch audit C2 and H3: English is 37 strings unreviewed (4.5%) and en-gb 38 (4.6%) against the 5% noindex limit, and help/FAQ, how it works, guarantee, about, delivery and for-florists have no approval record so they stay noindex; record the orchestrator's delegated approvals after it reads every text, and add a check that warns at 4%

Row: `TASKS.md` → TASK-576. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-576`; keep it current by editing this file, not the row.

## Binding

Stage 1: write `.claude/state/review-576.md` (main checkout, uncommitted) listing every unreviewed en and en-gb key or page that counts toward the 5% limit or keeps the six info pages noindex: key or page, exact text, where it shows. No edits. Stage 2, only after the orchestrator's message naming what it approved (delegated, founder blanket approval of 2026-10-31; the orchestrator reads every text): write `.claude/state/record-approval-576.py` in the shape of `record-approval-572.py` (ledger order, refuse changed text), run it, `pnpm review:index`; anything not approved stays unreviewed and is listed. Add a check (unit or i18n:check) that warns at 4% unreviewed per locale and fails at the noindex limit, so the audit's C2 is caught before it bites. Prove the six pages are indexable with a unit test against their robots output. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **Held by the orchestrator, M4 launch rewrite or lawyer (2026-12-10):** four texts stay
  unreviewed and are not in the record. `consent.cookies.staffSession.purpose` (sheet entry 15)
  waits for the founder's lawyer on whether staff cookies belong on the public cookie page.
  `content/pages/en/help.md` (39), `about.md` (42) and `delivery.md` (43) wait for the launch
  rewrite of their "not open yet" lines (audit M4: `help.md:10`, `about.md:15`, `delivery.md:16`);
  until then `/en|en-gb/help`, `/about` and `/delivery` stay `noindex`. Record each with a new
  approval script once its text is final.
- **Pre-existing, not this task (2026-12-10):** `pnpm pages:check` fails on `main` with nine
  banned-word hits in the `de`/`pl` legal drafts (`Anbieter`, `dostawc`, `sieci`, `pośrednic`),
  so `tests/unit/pages-check.test.ts` is red on `main` too.
- **Not run locally (2026-12-10):** the integration tests that replay `seed/data/attestations.json`
  into a database (`attestations-import`, `seed-insert-only`): no Postgres binary on this machine.
  The ledger order was checked by script (`readImportedLedger`'s key, 1762 rows, sorted) and
  `review:index --check` exits 0; CI's integration job is the gate of record.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: stage 1 sheet `.claude/state/review-576.md` (44 entries) handed to the orchestrator.
- 2026-12-10: stage 2 record: `record-approval-576.py` inserted 40 ledger rows; `review:index`.
- 2026-12-10: check 16 in `i18n:check` (warn at 4 %, fail above 5 %) with tests.
- 2026-12-10: robots tests for the three recorded pages; fixtures regenerated; rebased on main.

## Result

PR [#752](https://github.com/itsahmeds/flowers-overseas/pull/752). The orchestrator's delegated
approvals of 2026-12-10 (founder blanket approval of 2026-10-31; the founder did not read these
texts) were recorded by `.claude/state/record-approval-576.py`. It wrote 40 rows into
`seed/data/attestations.json` in `readImportedLedger` order and refuses any text that differs from
the sheet. The rows are 36 `en` message keys, the `en-gb` `checkout.address.postcode` "Postcode"
(with its `en` sourceHash), and `info_page_file` rows for `how-it-works.md`, `guarantee.md` and
`for-florists.md`. `i18n:check --summary` now reads `en` 1 of 822 unreviewed (0.1 %) and `en-gb` 1
of 822 (0.1 %), down from 37 and 38; the one left in each is the held staff-session row.
`/en|en-gb/how-it-works`, `/guarantee` and `/for-florists` now serve `index,follow` and join
`static.xml` and the hreflang fixture. `i18n:check` gains check 16
(`scripts/i18n-check.ts`, `sourceHeadroom`): a launch, shown `en`-language locale above 5 %
fails the run, and one at or above 4 % (`SOURCE_SHARE_WARNING`) prints a warning naming how many
more keys would cross. The check runs on the committed tree, or on a fixture that brings its own
`--attestations`. Tests (unit and contract, no new files): `i18n-check.test.ts` adds four check-16
cases (silent at 3.8 %, warns at exactly 4 %, warns at exactly 5 % and fails at 10 %, ignores
hidden and non-English locales). `info-page-head.test.tsx` adds 12 robots cases (the three
recorded pages `index,follow`, the three held `noindex,follow`, in `en` and `en-gb`). Eight test
files that pinned the old review queue or noindex list were updated to the new truth, and the
sitemap and hreflang fixtures were regenerated. No build was run (none needed: no page or bundle
changed).
