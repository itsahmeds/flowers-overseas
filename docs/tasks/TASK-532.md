# TASK-532 — Legal pages in every locale

Row: `TASKS.md` → TASK-532. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-532`; keep it current by editing this file, not the row.

## Binding

Fix the defects named in the row, each exactly as `docs/audits/qa-2026-12-08.md` records it (evidence, URL, viewport, owning file). Specs: `specs/004-design-system-layout.md` (footer), `src/config/company.ts`; compliance; bug in merged work. Blocker for launch (QA-06). Wire what exists; legal text that does not exist yet is the founder's lawyer item and must not be invented: escalate the gap. Each fixed QA id gets a test that fails on main and passes after the fix. Founder request 2026-12-08: "each and every bug is gone". Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-09, to the orchestrator and the founder (open): the readiness switch cannot be flipped with the facts the founder will send.** The routes, the footer links and the gate already exist and work in all four locales (`infoPageExists()` via `isTraderIdentityComplete()`; proven by this task's unit case). But `CompanySchema` (`src/config/company.ts`) refuses `registered: true` without a `vatId`, which a Wyoming LLC does not have; its `RegisteredAddressSchema` has no `region` ("WY"); and the three pages also need `supportEmail` (spec 041 Q-23a). Spec 041 §14 A-founder-2026-10-23 AC-35/AC-36 (relax `vatId`, add `region`, the colophon without a VAT clause) fix this, but its task row ("the company identity is Flowers Overseas LLC") was never planned in `TASKS.md`. Not built here: it is that row's scope (footer colophon, about, `Organization` schema, address formats), larger than this S task. Until it lands, going live needs that row, then the data edit plus a support email.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: QA-06 traced: routes, footer links and the data gate exist in all four locales; unit case proves the switch per locale. QA-08 fixed (the `de` referral h1 "Empfehlungsprogramms" breaks/hyphenates); unit + e2e cases added. Next: gates, PR ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 702](https://github.com/itsahmeds/flowers-overseas/pull/702). **QA-06:** no code was missing. Imprint, terms and privacy have content files in `en`, `en-gb`, `de` and `pl`, are routed by the generic `[segment]`/`[child]` routes, and appear in the footer through `missingInfoPageLinkIds()`; all of it waits on one data predicate, `isTraderIdentityComplete()` (`registered` plus `supportEmail`), which is false on the committed `company.ts`, so the 404s QA saw are the intended hidden state the founder asked for. Two unit cases in `tests/unit/legal-pages.test.tsx` now prove it per locale: with a complete identity each locale's footer links the three at its own path (`/de/impressum`, `/de/rechtliches/agb`, `/pl/dane-firmy`, …) and each page renders; with the committed identity no footer links them. No legal text or company fact was written. The switch is blocked by the schema (see Escalations). **QA-08:** the `de` referral title "Bedingungen des Empfehlungsprogramms" at the phone's 42 px display size is wider than the card, and the article's auto grid track grew with it; the legal document's h1 now carries `[overflow-wrap:anywhere] hyphens-auto` (`src/modules/content/components/LegalDocument.tsx`). Unit case (red on main, green after) plus an e2e case at 390 px over the three referral pages (CI, `ci:full`). No local build: the e2e proof is CI's, and the load was 13 to 22.
