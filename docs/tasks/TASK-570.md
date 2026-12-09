# TASK-570 — Main unit reds from the first full CI run (48226293873, ebbad2730): sitemap-fixtures, pay-step, pages-check, order-reference, no-country-in-code, merchant-feed, listing-artboard-parity, i18n-messages-schema, i18n-drafts, i18n-draft, header-slot (missing `search.suggest.*`/`nav` messages), consent-bootstrap, body-dash-scan

Row: `TASKS.md` → TASK-570. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-570`; keep it current by editing this file, not the row.

## Binding

Make the 13 unit test files in the row pass on main. Read each failure with `gh run view 48226293873 --log-failed` (save it in your scratchpad, grep it; never print it whole). For each: find the merge that caused it (`git log -S`), decide whether the code or the expectation is wrong against the spec, fix it, and show the test red before and green after. Never weaken an assertion to pass; never touch catalog-barrel, admin-scans, codebase-map size or legal markdown. A copy key that is missing in en is restored from the merge that removed or renamed it, never invented. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From the implementer (2026-12-09), four files left red, each waiting on a ruling, not on code:**
  - `pages-check` (4 cases): banned words in `content/legal/{de,pl}/*.md` (`Anbieter`, `dostawc`,
    `sieci`, `pośrednic`). Legal markdown is out of scope (the lawyer, the founder).
  - `merchant-feed` term 6: spec 024 AC-11 puts the peak surcharge in `Offer.price` (the feed emits
    264.00 PLN), spec 046 T-10 / §13 Q8 wants `no_offer`. TASK-544's escalation, still open.
  - `consent-bootstrap`: `PayStep.tsx`'s wallet-slot pre-paint probe is a second inline script.
    TASK-539's escalation (spec 004 §5.2 A2 amendment), still open.
  - `body-dash-scan` en-gb `occasion:apology`: the reviewed en-gb override keeps its pre-TASK-269
    hash (`7004b9…`, en is `6068e8…`). TASK-269's carry-forward: the orchestrator re-records it with
    `record-approval-428.py` after reading the text (an implementer never writes an attestation).
- **For the orchestrator's copy record:** the three `en` keys TASK-559 added are unreviewed and now
  in `AWAITING_FOUNDER_REVIEW`: `infoPages.company.register` ("Register: {registryName}"),
  `infoPages.legal.representativeEu` ("Our representative in the European Union"),
  `infoPages.legal.representativeUk` ("Our representative in the United Kingdom").

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None new; the four held files above point at the escalations already open in TASK-539, TASK-544
and TASK-269, and the legal-text hold._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: red reproduced locally (13 files, 34 failed). Fixed sitemap-fixtures, pay-step,
  order-reference, no-country-in-code, header-slot, i18n-draft, i18n-drafts, i18n-messages-schema,
  listing-artboard-parity (each its own commit); rebased on TASK-571's merge; 7 left, all held.

## Result

PR #738. Nine of the thirteen files are green; the other four (7 cases) wait on rulings listed in
Carry-forwards. Causes and fixes: **sitemap-fixtures**, TASK-324 (#709) approved
`media.provenance.aiIllustration` on 2026-12-09, which moves en/en-gb lastmod; fixtures regenerated
(expectation). **pay-step**, TASK-559 (#710) set `COMPANY.legalName`, which the seller row has
printed when set since TASK-262 (expectation). **order-reference**, TASK-265 (#689) and TASK-343
(#690) wrote `FO-` literals in the dev gallery; the fixture order ids now produce the same references
through `orderReference()` (code). **no-country-in-code**, TASK-559 wrote the 27 EU codes in
`company.ts`; now `EEA_COUNTRIES` minus IS, LI, NO (code). **header-slot**, TASK-566 (#731) gave
the business page and the three plan paths routes of their own with no `@header` page; six slot pages
added, drawing what `[segment]` and `[segment]/[child]` drew (code). **i18n-draft / i18n-drafts /
i18n-messages-schema**, TASK-559 added three keys out of sort order with de/pl machine drafts of
excluded `infoPages.legal.*` keys; catalogues re-sorted by the draft CLI, the two representative
headings keep English in de/pl, the three unreviewed en keys join the pinned queue (code + queue).
**listing-artboard-parity**, TASK-406 (#705) prints `shop.toolbar.disclosureWithMargin` while the
flag is on, its default; the boards already draw it (expectation). No new copy, no migration, no
dependency. The `MISSING_MESSAGE` lines in the CI log are stderr from tests that render with partial
catalogues; every key exists in `messages/en.json`.
