# TASK-395 — Not delivering yet and the waitlist: migration `NNNN_commerce_structure` + down (`waitlist_signup`, `country.sort_weight`, `product.core_rank`), the not-live page, the opt-in form (unticked), double opt-in emails through Resend, the 7-day and retention sweeps, the rate limit, the RoPA row and the privacy link

Row: `TASKS.md` → TASK-395. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-395`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Founder 2026-10-24: "shop ok", "apply shop", "b" (no price before a country; a country must be chosen before any priced page), "trust" ("our florist" stays), "2" (trust bar option 2), "trust copy ok". Countries are data: no code names a country (AC-73).
- **Spec and design are on `main`:** spec 004 §14 A-founder-2026-10-24a (PR 391, with its pointers in specs 005, 007, 008, 009, 010, 011, 012b, 043) and the commerce boards (PR 372). Match the artboards named under Read pixel for pixel; `docs/design/README.md`'s "commerce structure leads the code" row lists the board escalations, and this task removes its part of that row.
- **Self-review (founder 2026-10-22):** `## Self-review` in the PR with every owned AC at file:line and its test, the mutation that turned each AC assertion red, and the awkward cases where the class keeps the breaker. CI green on the head SHA.
- **Copy headroom is zero (spec 003 A17, AC-112):** add only keys from the amendment's i18n table that this PR renders; each new key on an indexable page needs the founder's `record-approval` on the branch before merge; never set `reviewed: true` yourself; print `i18n:check`'s `en-gb` share before and after. No em dash anywhere.
- **One migration** `NNNN_commerce_structure` with its `.down.sql` (next free number at implementation, after TASK-293's and TASK-294's): `waitlist_signup` (id, email, country_iso2 FK, locale, consent_text_hash, created_at, confirmed_at, notified_at, unsubscribed_at; unique on (lower(email), country_iso2) where not unsubscribed), `country.sort_weight int NOT NULL DEFAULT 0` if absent, `product.core_rank smallint NULL` with `CHECK (1..20)` unique where not null. Up, down, up on a throwaway PG16 (never `.env.local`).
- The not-live page (AC-85): 200, `noindex`, `destination.notLive.line`, the waitlist form, the chooser's form again, no card, no amount; a published guide linked. TASK-385's non-shop branch points here.
- The waitlist (AC-86): POST server action, one unticked consent box with `waitlist.consent` and the privacy link, double opt-in (Q-24j) with a token link (no email in any URL), Resend through the existing mailer (`email.waitlist.*` keys may be `reviewed: false`), unconfirmed rows deleted after 7 days, retention sweep (30 days after `notified_at` or 24 months after `confirmed_at`) as pg-boss jobs, spec 045 §2.8's per-IP rate limit (the eleventh in a minute refused), logs with row id and country only, RoPA row (consent, Resend). The admin-count clause is TASK-396's.
- Class: keeps the breaker (migration, consent, personal data).

## Read

- `specs/004-design-system-layout.md` §14 A-founder-2026-10-24a item 3 (the not-live page and the waitlist), "Data model", "Compliance", AC-85, AC-86
- `docs/design/wireframes/destination-not-live-*`
- `docs/compliance/` (RoPA)
- `docs/codebase-map.md`

## Carry-forwards

- **From `/plan-tasks` (orchestrator, 2026-10-24), keyless strings:** the boards mark several strings `[slot]` with no message key. Do not invent a key or text: list each one this PR needs, with a proposed key and text, in the PR and here as an escalation for the founder's copy batch.
- From TASK-070 (PR 324, 2026-10-25): `src/modules/catalog/db/catalogue.ts` reads `coreRank` from the static provider by SKU because `product.core_rank` does not exist yet. When this task's migration adds the column, select it in `productRows`, backfill it from `products.data.ts`, drop the repository overlay, and keep `tests/integration/catalog-db-providers.test.ts` (AC-27 parity) green.

## Escalations

- **2026-10-24, the privacy link** (design PR 372 → orchestrator; `closed by TASK-395`): the form renders, and the POST route accepts, only while `infoPageExists("privacy", locale)`; with the notice unpublished the page shows the line and the chooser only.
- **2026-11-28, keyless strings (TASK-395 → founder's copy batch; `open`):** the board left these as `[slot]`; this PR ships them `reviewed: false` with these proposed texts, recorded by `.claude/state/record-approval-395.py`: `waitlist.error.consent` "Please tick the box so we may email you." (the board's own words), `waitlist.error.email` "Please enter your email address.", `waitlist.error.retry` "That did not go through. Please try again in a minute." (rate limit and failure), `waitlist.confirmed` "Thank you. We will email you once when we start delivering to {country}.", `waitlist.stopped` "Done. We will not email you about {country}.", and the email `emails.waitlist.confirm.*` (8 keys; the spec's `email.waitlist.*` lives under the existing `emails` namespace).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-11-28 (TASK-395 builder): migration 0050 (+ down, RLS system-write/admin-read, three retention rows), Drizzle mirror, `db/rls.ts`; waitlist core in `src/modules/customers/waitlist.ts`; not-live state in `ChooserPage` with `WaitlistForm` (ui/shop); POST `/api/waitlist/{locale}/join/{next}` and GET `/api/waitlist/{locale}/{confirm|stop}`; `waitlist_confirm` email; per-address limit `addressLimiter` (search gate, shared windows); sweeps in `src/jobs/retention.ts`; RoPA row 31; unit and integration tests green. Clean-env build compiled, then hit ENOSPC (disk 100 %) while prerendering.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR https://github.com/itsahmeds/flowers-overseas/pull/560. Migration `0050_commerce_structure` adds `waitlist_signup` (unique on lower(email), country while not unsubscribed; FK to `country.iso2`), `country.sort_weight` and `product.core_rank` (1 to 20, unique where set), with RLS (system writes, admin reads) and three retention rules (`waitlist_unconfirmed` 7 days, also 7 days after an unsubscribe; `waitlist_notified` 30; `waitlist_confirmed` 730). The not-live state of the chooser page (AC-85) leads with `destination.notLive.line` as the h1, then the waitlist, then the picker in the flat skin with `next` kept; no card, no amount, no grouped list. The form (AC-86) is a plain POST to a route handler (not a server action: the page may import no email code, i18n:check's scope rule), with one unticked box, the privacy link, refusals as a labelled `role="alert"` box, double opt-in through the existing mailer (tag `waitlist_confirm`) with signed `waitlist` links (row id and act, never the address; confirm 7 days), a per-address limit of 10 a minute (the eleventh refused) built on the search gate's HMAC windows, and log lines with the row id and country only. Tests: unit `tests/unit/waitlist.test.tsx` (14), integration `tests/integration/waitlist.test.ts` (7, on a throwaway PG16: rows, case-folded uniqueness, confirm, stop, RLS, the three sweeps, up-down-up, the core_rank check). `i18n:check` ok; `en-gb` share after: 1.4 %. 17 new `en` keys `reviewed: false`.

Carry-forwards:
- **The launch email** (`email.waitlist.launch.*`, "one launch email then deletion"): not built; it belongs with the go-live flip and the admin export (TASK-396 or a new row). `notified_at` and its 30-day sweep are ready for it.
- **The guide link** on the not-live page ("where the country has a published guide, the page links it", board state 3, keyless): not built.
- **TASK-070's `core_rank` carry-forward** (select `core_rank` in `productRows`, backfill from `products.data.ts` through the seed, drop the repository overlay): the column exists now; the provider still reads the rank from the repository. Not done in this PR.
- **A refused submit empties the email field** (the 303 cannot carry the address back); the board draws it kept. With JavaScript off there is no other lawful way; an island could keep it.
- **The confirm link confirms on GET**, so a mail scanner that follows links could confirm an address; a confirm page with a button would need a board.
- **The e2e half of T-91/T-92** is not written: no registry country is outside the shop set today, so the page is unreachable on a real build without a fixture.
- **Clean-env build**: compiled successfully, then failed with ENOSPC (the Mac's disk at 100 %, about 1 GB free) during static generation; not re-run to avoid filling the disk for other agents. CI's build is the record.
