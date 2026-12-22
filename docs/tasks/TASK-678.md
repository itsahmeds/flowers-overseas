# TASK-678 — Legal page for the link building service

Row: `TASKS.md` → TASK-678. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-678`; keep it current by editing this file, not the row.

## Binding

`specs/041-trust-help-legal-pages.md` §14 A-founder-2026-12-22, clauses 1 to 4, and AC-52 (T-56).
The founder approves the exact text before merge. The pattern to copy is the referral terms page
(TASK-487): one registry row, one content file per locale, a `never` indexability policy.

Only touch: `src/config/info-pages.ts`, `src/modules/seo/indexability.ts`,
`content/legal/{en,en-gb,de,pl}/{link-building,imprint}.md`, the generated corpus and review
index, the tests that pin the page list, `docs/codebase-map/`, this brief and the TASK-678 row.

## Read

- `specs/041-trust-help-legal-pages.md` §14 A-founder-2026-12-22
- `src/config/info-pages.ts`, `src/modules/content/legal.ts`, `content/legal/en/referral.md`
- `tests/unit/referrals-terms.test.tsx`

## Carry-forwards

One dated bullet per `/review`, newest last.

_None recorded._

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-22, to the founder: approve the exact text, the related-company sentence above all, before the branch is pushed. Answer: "Yes, publish it"
  (2026-12-22, after reading the text, the related-company sentence included).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-22: page, imprint link, policy, tests and fixtures built and committed; the founder approved the text the same day; pushed, PR and CI next.
- 2026-12-22: PR 902 merged before its CI finished, on the founder's words "bro skips these checks".
  Its browser jobs then failed on one stale list, the imprint's in-body links in
  `tests/e2e/info-pages-crawl.spec.ts`; the follow-up PR adds the link and crawls the new page.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

AC-52 is built. Registry row `src/config/info-pages.ts` (`link-building`), policy `never` in
`src/modules/seo/indexability.ts`, text in `content/legal/{en,en-gb,de,pl}/link-building.md`, one
link added to each locale's imprint. `src/modules/content/legal.ts` gains `STATEMENTS_OF_FACT`
(outside the first "Only touch" list): the page uses the imprint's layout, because the legal
header's "Applies to buyers in the European Union" and the draft line are untrue for its readers.
New test file `tests/unit/link-building-page.test.tsx` (13 cases); eight mutations each turned it
red. Page-count pins and generated fixtures moved by exactly one page per locale. Seen in a
browser at 1211 px and 375 px, no sideways scroll. The word "partner" stays banned (AC-30).

`tests/unit/no-literal-disable.test.ts` "real tree" exceeds its 5 s limit on this Mac on `main`
as well (load 4.7); it passes with a longer limit and `pnpm check:no-literal-disable` exits 0.
