# TASK-523 — Spec 021 privacy-page paragraph

Row: `TASKS.md` → TASK-523. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-523`; keep it current by editing this file, not the row.

## Binding

Spec 021 §8 and §12 (L324, L476): the privacy page gains the fraud-prevention paragraph (hashed identifiers, retention, automated decisions under Art. 22(2)(a) with the Art. 22(3) safeguards and how to ask for a person, Art. 13(2)(f)) and the recipient section's sentence on evidence shared with the bank in a dispute. It lives in spec 041's legal machinery, `en` first, and is lawyer-gated like the rest of the legal set. No em or en dashes; no partner or relay language.

## Read

- `specs/021-fraud-prechecks.md` §8, §12
- `specs/041-*.md` `## 0. Index` and the privacy page sections
- `docs/compliance/lia-fraud-prevention.md`
- `docs/codebase-map.md`

## Carry-forwards

- **de and pl wording.** The new section and the two recipients' sentences in `content/legal/{de,pl}/privacy.md` are machine drafts (`source: machine`, `reviewed: false`) at version 0.3.0, as `info-pages-drafts.test.tsx` requires; they go to the founder's translation batch.
- **Lawyer.** The whole privacy notice stays `lawyerReviewed: false`; the lawyer confirms the Art. 22(2)(a) reading, the Art. 22(3) safeguards and the dispute sentence with the legal set (`plan/13` B4, spec 021 §13 Q12).
- **"Who handles your data"** does not list Stripe yet; the "when orders open" section already promises to name every company before the first order (outside this task's scope).
- **Main red, not this task's:** `tests/contract/info-pages-seo-fixtures.test.ts` fails on main with `en/florist-apply: no JSON-LD` (and `nav.forFlorists` missing in its catalogue); the privacy notice is not in that fixture (it exists only under a complete identity).

## Escalations

_None recorded._

## Progress

- 2026-11-28: privacy notice 0.3.0 in en, en-gb (UK GDPR), de and pl drafts; corpus regenerated; tests in `legal-pages.test.tsx`; `record-approval-523.py --check` passes.

## Copy approval

- founder (delegated), 2026-11-28: recorded by the orchestrator with record-approval-523.py under the founder's blanket approval of 2026-10-31, after reading the exact text it printed; spec 021 §8 and §12 on spec 041's privacy notice (TASK-523); the founder did not read this text; the lawyer gate of the legal set still applies: the 18 English texts of the privacy notice's `#fraud-prevention` section, the two `#recipients` sentences and the 0.3.0 change-log line, exactly as printed (en-gb with UK GDPR).

## Result

PR https://github.com/itsahmeds/flowers-overseas/pull/554. Spec 021 §8 and §12's requirement on spec 041:
`content/legal/en/privacy.md` L78 `## How we check payments for fraud {#fraud-prevention}` (keyed hashes, retention 12 months and 90 days, the check's logic, the two solely automated paths under Art. 22(2)(a), the Art. 22(3) safeguards and the help line `{phone}`), L109 and L111 in `#recipients` (address hash; the evidence shared with Stripe, the card company and the issuing bank in a dispute); en-gb the same with UK GDPR; version 0.3.0 with its change-log line; `lawyerReviewed: false` unchanged. Tests: `tests/unit/legal-pages.test.tsx` L859 (6 cases). Copy: 18 English texts, `.claude/state/record-approval-523.py --check` passes (records a line in this brief, never flips `reviewed` on the legal file). No migration. The clean-env build ran in the build slot (wo-1108 BUILD CHECK).
