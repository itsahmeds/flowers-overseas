# TASK-624 — Support mailbox set; imprint, terms and privacy published

Row: `TASKS.md` → TASK-624. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-624`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### DEC-2: set the support mailbox and publish imprint, terms and privacy
- Severity: P1 (launch: trader identity incomplete without it)
- Founder, 2026-12-10: "adam@flowersoverseas.com - is current... but in future we will change to support@flowersoverseas.com".
- Where: `src/config/company.ts` `supportEmail` (optional, `isTraderIdentityComplete()` gates the three pages, spec 041 §2 AC-2). Set it to `adam@flowersoverseas.com` in that one place; everything that prints the support address must read it from there (grep for any second copy and remove it), so the later switch to support@ is one line.
- Proof: unit tests that the three pages exist and print the address once the field is set (red before); pages:check, sitemap and the legal tests updated where they pinned "unpublished" (cite this finding). Legal text itself unchanged (lawyer-held).
- Found by: founder answer on CRAWL-2.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/config/company.ts`, any second copy of a support address under `src/`, the legal/pages/sitemap tests that pinned the pages as unpublished, `pages:index` generated output if it changes, `docs/tasks/TASK-624.md`, the TASK-624 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Carry-forwards from TASK-624 (2026-12-10)

- **Visual baselines.** The footer now draws Imprint, Terms and Privacy on every page, so `tests/visual/footer.spec.ts` and the full-page baselines (`shell`, `home`, `info-pages` and others) will differ. They need re-baselining from the `visual` job's linux artifact (darwin locally). Not done here because the work order allowed no Playwright.
- **Consent banner never links privacy.** `src/modules/ui/consent/ConsentBanner.tsx:42` calls `consentView(narrowed)` without `privacyHref`, so the banner keeps the controller sentence after the privacy page exists (spec 041 §2 "The consent banner before the privacy notice exists"). Outside this task's "Only touch" list; needs its own row.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: re-proved on main (`isTraderIdentityComplete()` false, the DEC-2 case red). Set `supportEmail` in `company.ts`, updated the unpublished pins, regenerated the SEO fixtures, updated the e2e pins. Cheap gates green. PR #831.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR https://github.com/itsahmeds/flowers-overseas/pull/831. The finding was real: on main `COMPANY.supportEmail` was unset, so the imprint, terms and privacy were 404 everywhere. `src/config/company.ts` now sets `supportEmail` to the founder's current mailbox. It is the only copy of a support address under `src/`, `content/` and `messages/`, so the later move to `support@` is one line. The help page, the florist portal and the three legal pages all read that field. The imprint, terms and privacy are now published in en, en-gb, de and pl. They stay `noindex,follow` (`lawyerReviewed: false`) and out of every sitemap. The legal text is unchanged. Unit: one new red-then-green case (`tests/unit/legal-pages.test.tsx` "DEC-2 (TASK-624)"), plus the mailbox value pinned in `company-config.test.ts`. The unpublished pins in `legal-pages`, `info-pages`, `info-pages-drafts`, `site-footer` and `info-page-render` were flipped, and each keeps its "absent" branch on a no-mailbox fixture. 7 touched files, 281 green, and 35 other gate-reading files green unchanged. Contract: SEO schema and hreflang fixtures regenerated (15/15/14/14 documents, 28 clusters). E2E: pins updated in `info-pages`, `info-pages-crawl` and `links` but not run locally (no Playwright). Gates: typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check and pages:check all exit 0. No build was run. Carry-forwards: visual re-baseline, and the consent banner's privacy link (above).
