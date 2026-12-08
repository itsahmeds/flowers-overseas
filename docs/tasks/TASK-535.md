# TASK-535 — German and Polish pages without English leftovers

Row: `TASKS.md` → TASK-535. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-535`; keep it current by editing this file, not the row.

## Binding

Fix the defects named in the row, each exactly as `docs/audits/qa-2026-12-08.md` records it (evidence, URL, viewport, owning file). Specs: `specs/003-i18n-foundation.md`; consent copy; bug in merged work. Machine drafts stay `reviewed: false` for the founder's translations page; cookie notice text must match what the site actually does today (sign-in exists). Each fixed QA id gets a test that fails on main and passes after the fix. Founder request 2026-12-08: "each and every bug is gone". Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

- **2026-12-08, E1: the de/pl English the sweep found is the spec's own rule, so drafting it needs a ruling first.** To the orchestrator (founder's delegation for spec text). The work order says to machine-draft the English leftovers `reviewed: false`. Every one of the 66 `de` and 66 `pl` keys still identical to English is under `excluded` in `content/i18n/draft-policy.json`: `consent.*` (36), `infoPages.legal.*` (10, the referral page's "Draft, not in force" line, version, contents, change log, "Applies to buyers in the European Union", "A lawyer has not reviewed it yet"), price display (7: `checkout.summary.vatOf` "Of which VAT 8%", `checkout.summary.vat`, `product.vat`, `trust.price.name`, `checkout.basket.included`, `payments.step.totalIncluded`, `corridor.facts.prices.fromValue`), sympathy, funeral and All Saints' (9: `nav.category.sympathy`, `catalog.descriptor.form.funeral` "{flower} funeral tribute", `occasions.*` "Funeral and sympathy", "All Saints' Day", `checkout.placeKind.funeralHome`, the facets), the operator line `company.operatedBy`, and the three consent sentences (`footer.reminders.consent`, `account.reminders.consent`, `waitlist.consent`). Spec 003 §14 A15 clause 4 says an excluded key "keeps its current value, English included, until a person writes it"; AC-35 and its test T-35 (`tests/unit/i18n-drafts.test.ts`) fail when an excluded key holds a `source: "machine"` value; A15 (c) accepted this English on `/de` and `/pl` while both are hidden and `noindex` (A-founder-2026-10-14c). QA-14 is the same rule in content: help Q8 ("hospital or funeral") was left English by TASK-184 because `glossary.de.md` §2 and `glossary.pl.md` §3 forbid machine drafts of funeral vocabulary. QA-15's body is already German and Polish (`content/legal/{de,pl}/referral.md`, rendered through `legalDocumentView`); its English is the `infoPages.legal.*` chrome above. **Question:** amend A15 clause 4 so excluded keys and help Q8 may carry agent drafts with `source: "machine"`, `reviewed: false` while the locale is hidden, still gated by runbook §10 (a person writes or attests each before the locale is shown, indexable or takes orders), with T-35 changed to match? If yes, the drafting is about an hour: 66 keys per locale plus one FAQ answer per locale. Answer: `open`.
- **2026-12-08, E2: lawyer review.** Every consent text this PR changes (`consent.essentialLocked`, `consent.cookies.{session,csrf,currency,basket}.purpose`) and any consent draft E1 allows is reviewed by the founder's lawyer before launch. Answer: `open` (procedural, before launch).
- **2026-12-08, E3: the cookie register is out of date** (left to the orchestrator, as the work order says; `src/config/cookies.ts` is the source and `docs/compliance/cookie-register.md` is generated from it). What the code sets today that the register does not say: `fo_basket` is written by the checkout's server redirects (`src/modules/checkout/cookie.ts`), so its row should read set, writer server, uncached, not "declared, browser"; `fo_checkout` (`CHECKOUT_COOKIE_NAME`, the basket itself) has no row at all; `fo_currency` is written by the account details action (`src/app/[locale]/(account)/account/details/actions.ts`), so set, writer server; buyer sign-in writes Auth.js cookies under `__Secure-fo-buyer` (`.session-token`, `.csrf-token`, `.callback-url`, `src/lib/auth/surface.ts` `cookieNames`), while the register keeps the placeholders `fo_session` and `fo_csrf`, which no code writes; the staff surfaces (`__Secure-fo-admin`, `__Secure-fo-florist`) are unregistered; `__stripe_mid`/`__stripe_sid` are "declared" though the payment step exists (confirm against the staging proof). The en copy of this PR claims nothing beyond the register: it only drops the status notes, which the cookie page already prints from the register's status column. The cookie page will read "Planned" for `fo_basket` and `fo_currency` until the register is fixed. Answer: `open`.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08 06:07: red tests pushed (menu close label on de/pl; cookie purposes; dash pending list). PR #636 draft.
- 2026-12-08 06:15: QA-12, QA-13 and the menu Close fixed and pushed; E1 to E3 written. The rest of QA-11, QA-14 and QA-15 wait on E1.

## Result

Partial, by escalation. PR #636 fixes QA-12, QA-13 and the menu's "Close" of QA-11; the 66 excluded keys per locale of QA-11 (the consent dialog.s own "Close" among them), QA-14 and QA-15 are English by spec 003 §14 A15 clause 4 and wait on E1.

- **Why English shows.** Not a missing key, a fallback bug or a wrong locale: `i18n:check` check 10 already fails any non-excluded `de`/`pl` key identical to English, and on main 0 are. The 66 leftovers per locale are the excluded keys (E1). One was a wrong key: the phone Menu borrowed `consent.close`, so non-consent chrome inherited the consent exclusion. It now reads `languagePopup.close` (drafted: "Schließen", "Zamknij"), `src/modules/ui/layout/SiteHeader.tsx`.
- **QA-12, en copy changed** (approved under the founder's delegation; de/pl kept byte-identical, A15 clause 4; meta hashes refreshed by `pnpm i18n:draft`):
  - `consent.cookies.session.purpose`: "Keeps you signed in to your account while you order."
  - `consent.cookies.csrf.purpose`: "Stops a form you send us being forged by someone else."
  - `consent.cookies.currency.purpose`: "Remembers the currency you chose to pay in."
  - `consent.cookies.basket.purpose`: "Remembers what you put in your basket."
  - `consent.essentialLocked`: "These keep the site working: your language, your basket, your sign-in and the security of your order. They cannot be switched off, and we use them whether or not you accept anything else."
  The status ("Set today"/"Planned") stays the register's column; the copy no longer repeats it, so it cannot drift again. No purpose is wider than the register. `CONSENT_POLICY_VERSION` stays 1 (no new purpose or category). `en` unreviewed share is 4.0 %, `en-gb` 4.2 % (still indexable).
- **QA-13.** The three dashed consent values are rewritten in all four catalogues; `PENDING_DASH_KEYS` (`src/modules/i18n/head-punctuation.ts`) is empty, so `i18n:check`'s body dash scan now covers them. This also closes TASK-251's consent item (N-09).
- **Tests (unit), each red on main `958945e3b`:** `tests/unit/ui-phone-chrome.test.tsx` (de/pl Menu close label), `tests/unit/consent-copy.test.ts` (no purpose states a status; the four purposes and `essentialLocked` exact), `tests/unit/body-dash-scan.test.ts` (pending list empty). Touched suites green: ui-phone-chrome, ui-site-header, consent-copy, body-dash-scan, consent-view, cookies-config, consent-islands, i18n-drafts (its two CLI cases need more than the 5 s default on this machine, green with `--testTimeout=60000`; unchanged by this PR).
- **Carry-forwards.** E1 (drafts of the excluded keys and help Q8, after a ruling); E2 (lawyer); E3 (cookie register out of date: `fo_basket`, `fo_checkout`, `fo_currency`, the `__Secure-fo-buyer` Auth.js cookies, staff sessions, Stripe). The cookie page's own change log (`content/legal/en/cookies.md`) was not bumped: the document text is unchanged, only the register purposes it prints.
